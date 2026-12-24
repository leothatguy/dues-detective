import { createContext, useContext } from "react";

export type Session = {
  enabled: boolean; // is sign-in switched on in this build?
  loading: boolean;
  canResume: boolean; // offer a shortcut to My groups, without assuming access
  confirming: boolean; // WorkOS is ready, Convex is verifying the account
  signedIn: boolean;
  name: string;
  email: string;
  signIn: () => void;
  signOut: () => void;
};
const off: Session = {
  enabled: false, loading: false, canResume: false, confirming: false, signedIn: false,
  name: "", email: "", signIn: () => undefined, signOut: () => undefined,
};
export const SessionContext = createContext<Session>(off);
export const useSession = () => useContext(SessionContext);
