import { createContext, useContext } from "react";

export type Session = {
  enabled: boolean; // is sign-in switched on in this build?
  loading: boolean;
  signedIn: boolean;
  name: string;
  signIn: () => void;
  signOut: () => void;
};
const off: Session = { enabled: false, loading: false, signedIn: false, name: "", signIn: () => undefined, signOut: () => undefined };
export const SessionContext = createContext<Session>(off);
export const useSession = () => useContext(SessionContext);
