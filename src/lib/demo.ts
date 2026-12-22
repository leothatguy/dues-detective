const KEY = "dues-detective-demo-token";

/** The random token that ties a visitor to their private demo copy. It never leaves this browser except to open that copy. */
export function demoToken(): string {
  let token = localStorage.getItem(KEY);
  if (!token) {
    token = crypto.randomUUID() + crypto.randomUUID().slice(0, 8);
    localStorage.setItem(KEY, token);
  }
  return token;
}
