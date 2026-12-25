import { ConvexProviderWithAuthKit } from "@convex-dev/workos";
import { AuthKitProvider, useAuth } from "@workos-inc/authkit-react";
import { ConvexProvider, type ConvexReactClient, useConvexAuth } from "convex/react";
import { type ReactNode, useEffect, useState } from "react";
import { canResume, isAuthReturn, isReturn, isWorkspace, rememberSignIn, restoreOnce } from "./restore";
import { usePath } from "./router";
import { SessionContext, type Session } from "./useSession";

const clientId = import.meta.env.VITE_WORKOS_CLIENT_ID as string | undefined;

/** After sign-in, go back to the page the person was on. Only paths on this site are accepted. */
function onRedirectCallback({ state }: { state?: unknown }) {
  const back = (state as { back?: unknown } | null | undefined)?.back;
  if (typeof back !== "string" || !isReturn(back)) return;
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
  const path = usePath();
  const auth = useAuth();
  const convexAuth = useConvexAuth();
  const user = auth.user;
  const name = user ? [user.firstName, user.lastName].filter(Boolean).join(" ") || user.email : "";
  const { isLoading, signIn } = auth;
  const signedIn = !!user && convexAuth.isAuthenticated;
  const [resume, setResume] = useState(() => !isAuthReturn(location.search) && canResume());
  const restoring = resume && !user && isWorkspace(path);

  useEffect(() => {
    if (signedIn) rememberSignIn(true);
  }, [signedIn]);

  // A reload can lose the in-memory WorkOS session. Only leave the site to
  // restore it when a private route is actually requested.
  useEffect(() => {
    if (isLoading || !restoring || path !== location.pathname) return;
    void restoreOnce(path, signIn).then((started) => {
      if (!started) setResume(false);
    });
  }, [isLoading, restoring, path, signIn]);

  useEffect(() => {
    // The Back button can bring this page back exactly as it was left, still waiting.
    const shown = (event: PageTransitionEvent) => { if (event.persisted) setResume(false); };
    window.addEventListener("pageshow", shown);
    return () => window.removeEventListener("pageshow", shown);
  }, []);

  const value: Session = {
    enabled: true,
    loading: isLoading || convexAuth.isLoading || restoring,
    canResume: resume && !user,
    confirming: !!user && !isLoading && convexAuth.isLoading,
    signedIn,
    name: signedIn ? name : "",
    email: signedIn ? user.email : "",
    signIn: () => void auth.signIn(isReturn(path) ? { state: { back: path } } : undefined),
    signOut: () => {
      rememberSignIn(false);
      setResume(false);
      void auth.signOut({ returnTo: window.location.origin });
    },
  };
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}
