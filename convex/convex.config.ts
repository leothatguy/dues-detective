/**
 * Convex components and typed environment for Dues Detective.
 *  - workflow: one durable workflow per cross-check (wait for answers to settle,
 *    run CP-SAT in a Daytona sandbox, store the result only if the batch version still matches)
 *  - rateLimiter: protects the open demo and the sandbox and Google Sheet quotas
 *  - staticHosting: Convex serves the built React app itself, at <deployment>.convex.site
 * Every partner key is optional, so the app still works with one switched off:
 * without Daytona the TypeScript check stands alone, without Composio the report is CSV only.
 */
import rateLimiter from "@convex-dev/rate-limiter/convex.config.js";
import staticHosting from "@convex-dev/static-hosting/convex.config";
import workflow from "@convex-dev/workflow/convex.config.js";
import { defineApp } from "convex/server";
import { v } from "convex/values";

const app = defineApp({
  httpPrefix: "/api", // the static site owns the root
  env: {
    WORKOS_CLIENT_ID: v.string(), // sign-in: AuthKit session tokens are checked in auth.config.ts
    WORKOS_API_KEY: v.optional(v.string()), // creates a WorkOS organisation for each group
    DAYTONA_API_KEY: v.optional(v.string()), // sandbox that runs the CP-SAT cross-check
    COMPOSIO_API_KEY: v.optional(v.string()), // Google Sheets: report tabs
    DEMO_SHEET_ID: v.optional(v.string()), // the sheet demo reports are written to
    DEMO_SHEET_USER: v.optional(v.string()), // Composio user that owns the demo sheet connection
    SENTRY_DSN: v.optional(v.string()), // errors and timings from Convex actions
  },
});
app.use(workflow);
app.use(rateLimiter);
app.use(staticHosting, { httpPrefix: "/" });
export default app;
