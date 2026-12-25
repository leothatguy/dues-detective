import rateLimiter from "@convex-dev/rate-limiter/test";
import workflow from "@convex-dev/workflow/test";
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../convex/_generated/api";
import schema from "../convex/schema";
import { keyHash, newKey, parseLink, REPLY_LIMIT } from "../shared/payerLink";

const modules = import.meta.glob("../convex/**/*.ts");
const links = api.transferRequests;
const message = "For the three children on Mill Road.";

async function setup(demo = false) {
  const t = convexTest(schema, modules);
  rateLimiter.register(t);
  workflow.register(t);
  const owner = t.withIdentity({ subject: "treasurer" });
  const orgId = await t.run((ctx) => ctx.db.insert("orgs", {
    name: "Private club", ownerName: "Treasurer", ownerSubject: "treasurer",
  }));
  const demoToken = demo ? "fictional-payer-demo" : undefined;
  const upload = {
    orgId, name: "Private club", period: "October",
    members: [{ name: "Ally", code: "T01", household: "Family", due: 1000 }],
    transfers: [{ date: "2026-10-10", amount: 1000, sender: "A friend", reference: "T01" }],
  };
  const batchId = demoToken
    ? await t.mutation(api.batches.startDemo, { demoToken })
    : await owner.mutation(api.batches.createFromUpload, upload);
  const board = async () => (await owner.query(api.batches.board, { batchId, demoToken }))!;
  const original = await board();
  const transferId = original.batch.question?.transferId ?? original.transfers[0]._id;
  const input = { batchId, demoToken, transferId };
  const key = newKey();
  const create = { ...input, batchVersion: original.batch.version, hash: await keyHash(key) };
  const request = await owner.mutation(links.create, create);
  return { t, owner, board, original, input, create, upload, link: { request, key } };
}

describe("a private reply to one treasurer", () => {
  beforeEach(() => {
    vi.stubEnv("DAYTONA_API_KEY", undefined);
    vi.useFakeTimers();
  });
  afterEach(() => { vi.unstubAllEnvs(); vi.useRealTimers(); });

  it.each([true, false])("accepts one unverified reply without changing the ledger (demo %s)", async (demo) => {
    const { t, owner, original, input, link, board } = await setup(demo);
    expect(parseLink("#" + link.request + "." + link.key)).toEqual(link);
    expect(parseLink("#" + link.key)).toBeNull();
    expect(await t.query(links.availability, link)).toEqual({ expiresAt: expect.any(Number), demo });
    expect(await t.query(links.current, { ...input, demoToken: undefined })).toBeNull();
    const row = await t.run((ctx) => ctx.db.get("payerRequests", link.request));
    expect(row?.keyHash).toEqual(await keyHash(link.key));
    expect(JSON.stringify(row)).not.toContain(link.key);
    expect(await t.mutation(links.respond, { ...link, message: "  " + message + "\n" })).toBe("saved");
    expect(await t.query(links.availability, link)).toBeNull();
    expect(await t.mutation(links.respond, { ...link, message: "Actually, someone else" })).toBe("closed");
    const current = await owner.query(links.current, input);
    expect(current).toMatchObject({ reply: message, repliedAt: expect.any(Number) });
    expect(current).not.toHaveProperty("keyHash");
    expect(await board()).toEqual(original);
    expect((await t.run((ctx) => ctx.db.get("payerRequests", link.request)))?.keyHash).toBeUndefined();
  });

  it("keeps link access separate from owner access and checks the selected batch", async () => {
    const { t, owner, create, upload, link, input } = await setup();
    const other = t.withIdentity({ subject: "another treasurer" });
    expect(await other.query(links.current, input)).toBeNull();
    await expect(other.mutation(links.create, create)).rejects.toThrow(/access/);
    await expect(other.mutation(links.revoke, { ...input, requestId: link.request })).rejects.toThrow(/access/);
    const batchId = await owner.mutation(api.batches.createFromUpload, { ...upload, period: "November" });
    await expect(owner.mutation(links.create, { ...create, batchId })).rejects.toThrow(/changed/);
    expect(await t.query(links.availability, { ...link, key: newKey() })).toBeNull();
    expect(await t.mutation(links.respond, { ...link, key: newKey(), message })).toBe("closed");
    for (const bad of ["", " \n ", "\u200b", "q".repeat(REPLY_LIMIT + 1)]) {
      expect(await t.mutation(links.respond, { ...link, message: bad })).toBe("invalid");
    }
    expect(await t.mutation(links.respond, { ...link, message })).toBe("saved");
  });

  it("invalidates the original link on replacement, then closes the replacement on revocation", async () => {
    const { t, owner, create, link, input } = await setup();
    const key = newKey();
    await expect(owner.mutation(links.create, create)).rejects.toThrow(/changed/);
    const request = await owner.mutation(links.create, { ...create, hash: await keyHash(key), replace: link.request });
    expect(await t.mutation(links.respond, { ...link, message })).toBe("closed");
    await owner.mutation(links.revoke, { ...input, requestId: request });
    expect(await t.query(links.availability, { request, key })).toBeNull();
    expect(await t.mutation(links.respond, { request, key, message })).toBe("closed");
    expect(await owner.query(links.current, input)).toBeNull();
  });

  it("keeps a received reply when another browser still thinks the request is open", async () => {
    const { t, owner, create, input, link } = await setup();
    expect(await t.mutation(links.respond, { ...link, message })).toBe("saved");
    await owner.mutation(links.revoke, { ...input, requestId: link.request });
    await expect(owner.mutation(links.create, { ...create, replace: link.request })).rejects.toThrow(/changed/);
    expect((await owner.query(links.current, input))?.reply).toBe(message);
  });

  it("closes pending links on a new version and deletes them with the batch", async () => {
    const { t, owner, create, input, link } = await setup();
    await owner.mutation(api.batches.setAssumptions, {
      batchId: input.batchId, assumptions: { everyTransferIsDues: true, paidInFull: false },
    });
    expect(await t.query(links.availability, link)).toBeNull();
    expect(await t.mutation(links.respond, { ...link, message })).toBe("closed");
    await expect(owner.mutation(links.create, create)).rejects.toThrow(/changed/);
    await owner.mutation(api.batches.remove, { batchId: input.batchId });
    expect(await t.run((ctx) => ctx.db.get("payerRequests", link.request))).toBeNull();
  });

  it("checks the server deadline independently of the payer's clock", async () => {
    const { t, link } = await setup();
    const open = await t.query(links.availability, link);
    vi.setSystemTime(open!.expiresAt);
    expect(await t.mutation(links.respond, { ...link, message })).toBe("closed");
  });
});
