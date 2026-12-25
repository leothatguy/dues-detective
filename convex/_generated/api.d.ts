/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as answers from "../answers.js";
import type * as batches from "../batches.js";
import type * as crons from "../crons.js";
import type * as daytona from "../daytona.js";
import type * as matching from "../matching.js";
import type * as monitoring from "../monitoring.js";
import type * as orgs from "../orgs.js";
import type * as reports from "../reports.js";
import type * as sheets from "../sheets.js";
import type * as solve from "../solve.js";
import type * as team from "../team.js";
import type * as transferRequests from "../transferRequests.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  answers: typeof answers;
  batches: typeof batches;
  crons: typeof crons;
  daytona: typeof daytona;
  matching: typeof matching;
  monitoring: typeof monitoring;
  orgs: typeof orgs;
  reports: typeof reports;
  sheets: typeof sheets;
  solve: typeof solve;
  team: typeof team;
  transferRequests: typeof transferRequests;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {
  workflow: import("@convex-dev/workflow/_generated/component.js").ComponentApi<"workflow">;
  rateLimiter: import("@convex-dev/rate-limiter/_generated/component.js").ComponentApi<"rateLimiter">;
  staticHosting: import("@convex-dev/static-hosting/_generated/component.js").ComponentApi<"staticHosting">;
};
