// The browser keeps the bearer key. Only its digest is stored on the request.
export const REPLY_LIMIT = 240;
export const validKey = (key: string) => /^[0-9a-f]{64}$/.test(key);

function hex(bytes: Uint8Array) {
  return Array.from(bytes, (v) => v.toString(16).padStart(2, "0")).join("");
}

export function newKey() {
  return hex(crypto.getRandomValues(new Uint8Array(32)));
}

export async function keyHash(key: string) {
  return hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key))));
}

export function parseLink(hash: string) {
  const match = /^#([a-zA-Z0-9]{1,64})\.([0-9a-f]{64})$/.exec(hash);
  return match ? { request: match[1], key: match[2] } : null;
}

export function cleanReply(text: string) {
  if (text.length > REPLY_LIMIT) return "";
  return text.replace(/[\p{Cc}\p{Cf}]/gu, " ").replace(/\s+/g, " ").trim();
}
