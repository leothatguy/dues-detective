import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { canResume, isAuthReturn, isWorkspace, rememberSignIn, restoreOnce } from "../src/lib/restore";

function storage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  };
}

describe("restoring a workspace", () => {
  beforeEach(() => {
    vi.stubGlobal("localStorage", storage());
    vi.stubGlobal("sessionStorage", storage());
  });
  afterEach(() => vi.unstubAllGlobals());

  it("leaves visitors on public pages even when the browser remembers them", async () => {
    const redirect = vi.fn(async () => {});
    rememberSignIn(true);
    for (const path of ["/", "/demo", "/unknown"]) {
      expect(await restoreOnce(path, redirect)).toBe(false);
    }
    expect(redirect).not.toHaveBeenCalled();
    expect(canResume()).toBe(true);
  });

  it.each(["/groups", "/new/org1", "/b/batch1"])("restores %s once and keeps its destination", async (path) => {
    const redirect = vi.fn(async () => {});
    expect(await restoreOnce(path, redirect)).toBe(false);
    rememberSignIn(true);
    const attempts = await Promise.all([restoreOnce(path, redirect), restoreOnce(path, redirect)]);
    expect(attempts).toEqual([true, false]);
    expect(redirect).toHaveBeenCalledExactlyOnceWith({ state: { back: path } });
    rememberSignIn(true);
    expect(canResume()).toBe(true);
    rememberSignIn(false);
    expect(canResume()).toBe(false);
  });

  it("stops trying after a failed redirect, without blocking a fresh sign-in", async () => {
    rememberSignIn(true);
    const failed = vi.fn(async () => { throw new Error("offline"); });
    expect(await restoreOnce("/groups", failed)).toBe(false);
    expect(await restoreOnce("/groups", failed)).toBe(false);
    expect(failed).toHaveBeenCalledOnce();
    rememberSignIn(true);
    expect(canResume()).toBe(true);
  });

  it("requires writable tab storage before attempting a redirect", async () => {
    rememberSignIn(true);
    vi.stubGlobal("sessionStorage", { ...storage(), setItem() { throw new Error("blocked"); } });
    const redirect = vi.fn(async () => {});
    expect(await restoreOnce("/groups", redirect)).toBe(false);
    expect(redirect).not.toHaveBeenCalled();
  });

  it("recognizes both completed and cancelled returns and only accepts workspace paths", () => {
    expect(isAuthReturn("?state=return&code=example")).toBe(true);
    expect(isAuthReturn("?error=access_denied")).toBe(true);
    expect(isAuthReturn("")).toBe(false);
    for (const path of ["https://example.com", "//example.com", "/groups/other", "/b/", "/new/"]) {
      expect(isWorkspace(path)).toBe(false);
    }
  });
});
