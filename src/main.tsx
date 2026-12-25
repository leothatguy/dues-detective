import * as Sentry from "@sentry/react";
import { ConvexProvider, ConvexReactClient } from "convex/react";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App, { Crashed, ReplyPage } from "./App";
import "./index.css";
import { isWorkspace } from "./lib/restore";
import { Providers } from "./lib/session";

// Sentry in the browser: render errors and failed Convex calls. The Convex actions report through convex/monitoring.ts.
const dsn = import.meta.env.VITE_SENTRY_DSN as string | undefined;
// The private link lives in a fragment. Keep the payer page out of tracing
// and WorkOS entirely, including when the treasurer tries it in a second tab.
const payerPage = /^\/reply\/?$/.test(location.pathname);
if (dsn && !payerPage) {
  Sentry.init({
    dsn,
    integrations: [Sentry.browserTracingIntegration()],
    tracesSampleRate: 0.2,
    environment: import.meta.env.MODE,
    // Omit visitor IPs and callback query strings from browser telemetry.
    dataCollection: { userInfo: false, urlQueryParams: false },
  });
}

const convex = new ConvexReactClient(import.meta.env.VITE_CONVEX_URL as string);
// Convex connects lazily. Overlap its socket handshake with WorkOS startup.
if (import.meta.env.VITE_WORKOS_CLIENT_ID && isWorkspace(location.pathname)) {
  convex.connectionState();
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Sentry.ErrorBoundary fallback={<Crashed />}>
      {payerPage ? (
        <ConvexProvider client={convex}>
          <ReplyPage />
        </ConvexProvider>
      ) : <Providers convex={convex}><App /></Providers>}
    </Sentry.ErrorBoundary>
  </StrictMode>,
);
