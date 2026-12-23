"use node";
/**
 * Sentry for the Convex actions that talk to the outside world (the Daytona
 * sandbox and Google Sheets through Composio). Each action runs inside
 * `watched`, which records a span with its timing and reports any exception
 * with the batch context. `flag` reports the one event that must never go
 * unseen: the TypeScript engine and the CP-SAT solver disagreeing about a label.
 * The browser reports through @sentry/react (src/main.tsx).
 */
import * as Sentry from "@sentry/node";
import { env } from "./_generated/server";

function sentry(): typeof Sentry | null {
  const dsn = env.SENTRY_DSN;
  if (!dsn) return null;
  // Convex reuses a process for later actions, so ask Sentry whether it is
  // already set up. A second set-up in one process stops it recording.
  if (!Sentry.getClient()) Sentry.init({ dsn, tracesSampleRate: 1, environment: "convex" });
  return Sentry;
}

type Context = Record<string, string | number | boolean>;

/** Run an action body with a Sentry span around it, and report what it throws. */
export async function watched<T>(name: string, context: Context, work: () => Promise<T>): Promise<T> {
  const s = sentry();
  if (!s) return work();
  try {
    return await s.startSpan({ name, op: "convex.action", attributes: context }, work);
  } catch (error) {
    s.captureException(error, { tags: { action: name }, extra: context });
    throw error;
  } finally {
    await s.flush(2000);
  }
}

/** Report something that is wrong without being an exception. */
export async function flag(message: string, context: Context & { detail?: string }): Promise<void> {
  const s = sentry();
  if (!s) return;
  s.captureMessage(message, { level: "error", extra: context });
  await s.flush(2000);
}
