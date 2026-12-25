import { periodRoute } from "./periodRoute";

const KNOWN = "dues-detective:signed-in";
const TRIED = "dues-detective:restore-tried";

/** Limit automatic sign-in and return URLs to this app's private routes. */
export function isWorkspace(path: string) {
  return path === "/groups" || /^\/new\/[a-z0-9]+$/.test(path) || !!periodRoute(path);
}

/** Where a sign-in may come back to: a private route, or the invitation it was started from. */
export function isReturn(path: string) {
  return isWorkspace(path) || path === "/join";
}

export function isAuthReturn(search: string) {
  const params = new URLSearchParams(search);
  return params.has("code") || params.has("error");
}

// These flags contain no credentials and never authorize access.
export function canResume() {
  try {
    return !!localStorage.getItem(KNOWN) && !sessionStorage.getItem(TRIED);
  } catch {
    return false;
  }
}

/** Make at most one attempt per tab, even when the redirect fails. */
export async function restoreOnce(path: string, redirect: (options: { state: { back: string } }) => Promise<void>) {
  if (!isWorkspace(path) || !canResume()) return false;
  try {
    sessionStorage.setItem(TRIED, "1");
    await redirect({ state: { back: path } });
    return true;
  } catch {
    return false;
  }
}

export function rememberSignIn(signedIn: boolean) {
  try {
    if (signedIn) localStorage.setItem(KNOWN, "1");
    else localStorage.removeItem(KNOWN);
    sessionStorage.removeItem(TRIED);
  } catch {
    // Blocked storage must not get in the way of an explicit sign-in or sign-out.
  }
}
