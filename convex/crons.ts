/** Scheduled cleanup: a visitor's private demo copy is deleted 24 hours after it was made. */
import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();
crons.interval("delete expired demo copies", { minutes: 30 }, internal.batches.sweepDemos, {});
export default crons;
