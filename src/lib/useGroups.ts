import { useConvex, useQuery } from "convex/react";
import { useLayoutEffect, useRef } from "react";
import { api } from "../../convex/_generated/api";
import { useSession } from "./useSession";

/** Subscribe alongside the page download. Only expose the list after Convex confirms access. */
export function useGroups(open: boolean) {
  const { confirming, signedIn } = useSession();
  const convex = useConvex();
  const wasOpen = useRef(false);
  // Extend the live subscription before useQuery unsubscribes on navigation.
  // A quick return can reuse the current result without saving it in storage.
  useLayoutEffect(() => {
    if (wasOpen.current && !open && signedIn) {
      convex.prewarmQuery({ query: api.orgs.mine, args: {}, extendSubscriptionFor: 60_000 });
    }
    wasOpen.current = open && signedIn;
  }, [convex, open, signedIn]);

  const groups = useQuery(api.orgs.mine, open && (signedIn || confirming) ? {} : "skip");
  return open && signedIn ? groups : undefined;
}
