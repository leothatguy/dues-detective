import { useConvex } from "convex/react";
import { preconnect } from "react-dom";
import { api } from "../../convex/_generated/api";
import { go } from "./router";
import { useSession } from "./useSession";

/** Prepare the next connection on intent. Only a click can start sign-in. */
export function useWorkspaceLink() {
  const session = useSession();
  const convex = useConvex();
  const openGroups = session.signedIn || session.canResume;
  const prepare = () => {
    if (!session.signedIn) {
      preconnect("https://api.workos.com", { crossOrigin: "use-credentials" });
    } else if (location.pathname !== "/groups") {
      convex.prewarmQuery({ query: api.orgs.mine, args: {} });
      // Leave failures to the page's error boundary when navigation happens.
      void import("../pages/Groups").catch(() => {});
    }
  };
  return {
    session, openGroups,
    link: {
      onFocus: prepare, onPointerEnter: prepare,
      onClick: () => openGroups ? go("/groups") : session.signIn(),
    },
  };
}
