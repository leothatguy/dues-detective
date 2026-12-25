import { useEffect, useState } from "react";

// Refresh the message at the deadline even if the server sends no update.
// The server independently checks time when accepting a reply.
export function useExpiry(expiresAt?: number) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (expiresAt === undefined) return;
    const timer = window.setTimeout(() => setNow(Date.now()), Math.max(0, expiresAt - Date.now()) + 1);
    return () => window.clearTimeout(timer);
  }, [expiresAt]);
  return expiresAt !== undefined && expiresAt <= now;
}
