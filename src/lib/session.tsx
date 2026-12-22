import { ConvexProviderWithAuthKit } from "@convex-dev/workos";
import { AuthKitProvider, useAuth } from "@workos-inc/authkit-react";
import { ConvexProvider, type ConvexReactClient, useConvexAuth } from "convex/react";
import { createContext, type ReactNode, useContext } from "react";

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

/** WorkOS AuthKit holds the session; Convex checks its token on every call. Without a client id the app runs demo-only. */
export function Providers({ convex, children }: { convex: ConvexReactClient; children: ReactNode }) {
  if (!clientId) return <ConvexProvider client={convex}>{children}</ConvexProvider>;
  return (
    <AuthKitProvider clientId={clientId} redirectUri={window.location.origin + "/groups"} devMode={import.meta.env.DEV}>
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
  const value: Session = {
    enabled: true,
    loading: auth.isLoading || convexAuth.isLoading,
    signedIn: !!user && convexAuth.isAuthenticated,
    name,
    signIn: () => void auth.signIn(),
    signOut: () => void auth.signOut({ returnTo: window.location.origin }),
  };
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}
