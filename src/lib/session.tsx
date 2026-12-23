import { ConvexProviderWithAuthKit } from "@convex-dev/workos";
import { AuthKitProvider, useAuth } from "@workos-inc/authkit-react";
import { ConvexProvider, type ConvexReactClient, useConvexAuth } from "convex/react";
import { createContext, type ReactNode, useContext, useEffect, useState } from "react";

type Session = {
  enabled: boolean; // is sign-in switched on in this build?
  loading: boolean;
  signedIn: boolean;
  name: string;
  signIn: () => void;
  signOut: () => void;
};
const off: Session = { enabled: false, loading: false, signedIn: false, name: "", signIn: () => undefined, signOut: () => undefined };
const SessionContext = createContext<Session>(off);
export const useSession = () => useContext(SessionContext);

const clientId = import.meta.env.VITE_WORKOS_CLIENT_ID as string | undefined;

/**
 * Without a sign-in domain of its own, WorkOS keeps the session in memory, so a
 * reload forgets it. The hosted sign-in page still knows the person, so after a
 * reload the app goes through it once and comes straight back to the same page.
 * These two markers hold no token: one says this browser has signed in before,
 * the other stops a second try in the same tab if the first did not sign in.
 */
const KNOWN = "dues-detective:signed-in";
const TRIED = "dues-detective:restore-tried";
const stores = () => { try { return { known: window.localStorage, tab: window.sessionStorage }; } catch { return null; } };

/** After sign-in, go back to the page the person was on. Only paths on this site are accepted. */
function onRedirectCallback({ state }: { state?: unknown }) {
  const back = (state as { back?: unknown } | null | undefined)?.back;
  if (typeof back !== "string" || !back.startsWith("/") || back.startsWith("//")) return;
  window.history.replaceState({}, "", back);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

/** WorkOS AuthKit holds the session; Convex checks its token on every call. Without a client id the app runs demo-only. */
export function Providers({ convex, children }: { convex: ConvexReactClient; children: ReactNode }) {
  if (!clientId) return <ConvexProvider client={convex}>{children}</ConvexProvider>;
  return (
    <AuthKitProvider clientId={clientId} redirectUri={window.location.origin + "/groups"} devMode={import.meta.env.DEV} onRedirectCallback={onRedirectCallback}>
      <ConvexProviderWithAuthKit client={convex} useAuth={useAuth}>
        <WithSession>{children}</WithSession>
      </ConvexProviderWithAuthKit>
    </AuthKitProvider>
  );
}

function WithSession({ children }: { children: ReactNode }) {
  const auth = useAuth();
  const convexAuth = useConvexAuth();
  const user = auth.user;
  const name = user ? [user.firstName, user.lastName].filter(Boolean).join(" ") || user.email : "";
  const { isLoading, signIn } = auth;
  const signedIn = !!user;
  // True from the first render when this browser has signed in before and this tab has not tried yet.
  const [restoring, setRestoring] = useState(() => {
    const store = stores();
    return !!store && !!store.known.getItem(KNOWN) && !store.tab.getItem(TRIED);
  });

  useEffect(() => {
    const store = stores();
    if (isLoading || !store) return;
    if (signedIn) {
      store.known.setItem(KNOWN, "1");
      store.tab.removeItem(TRIED);
      return;
    }
    if (!restoring || store.tab.getItem(TRIED)) return;
    store.tab.setItem(TRIED, "1");
    signIn({ state: { back: window.location.pathname } }).catch(() => setRestoring(false));
  }, [isLoading, signedIn, restoring, signIn]);

  useEffect(() => {
    // The Back button can bring this page back exactly as it was left, still waiting.
    const shown = (event: PageTransitionEvent) => { if (event.persisted) setRestoring(false); };
    window.addEventListener("pageshow", shown);
    return () => window.removeEventListener("pageshow", shown);
  }, []);

  const value: Session = {
    enabled: true,
    loading: auth.isLoading || convexAuth.isLoading || (restoring && !user),
    signedIn: !!user && convexAuth.isAuthenticated,
    name,
    signIn: () => void auth.signIn(),
    signOut: () => {
      stores()?.known.removeItem(KNOWN);
      void auth.signOut({ returnTo: window.location.origin });
    },
  };
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}
