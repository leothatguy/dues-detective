import * as Sentry from "@sentry/react";
import { ConvexReactClient } from "convex/react";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App, { Crashed } from "./App";
import "./index.css";
import { Providers } from "./lib/session";

// Sentry in the browser: render errors and failed Convex calls. The Convex actions report through convex/monitoring.ts.
const dsn = import.meta.env.VITE_SENTRY_DSN as string | undefined;
if (dsn) {
  Sentry.init({
    dsn,
    integrations: [Sentry.browserTracingIntegration()],
    tracesSampleRate: 0.2,
    environment: import.meta.env.MODE,
    // Tell Sentry not to work out and keep the visitor's IP address.
    dataCollection: { userInfo: false },
  });
}

const convex = new ConvexReactClient(import.meta.env.VITE_CONVEX_URL as string);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Sentry.ErrorBoundary fallback={<Crashed />}>
      <Providers convex={convex}>
        <App />
      </Providers>
    </Sentry.ErrorBoundary>
  </StrictMode>,
);
