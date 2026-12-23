import * as Sentry from "@sentry/react";
import { ConvexReactClient } from "convex/react";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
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

function Crashed() {
  return (
    <div className="mx-auto max-w-lg px-6 py-24 text-center">
      <h1 className="font-display text-3xl">Something broke on this page.</h1>
      <p className="mt-3 text-soft">It has been reported. Your batch is safe: nothing is lost by reloading.</p>
      <button className="mt-6 rounded-lg bg-pine px-4 py-2 font-medium text-paper" onClick={() => window.location.reload()}>Reload</button>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Sentry.ErrorBoundary fallback={<Crashed />}>
      <Providers convex={convex}>
        <App />
      </Providers>
    </Sentry.ErrorBoundary>
  </StrictMode>,
);
