import type { WorkStatus } from "./operations";

/** A document is finished only when every linked job is finished. */
export function aggregateWorkStatus(statuses: WorkStatus[]): WorkStatus | null {
  if (!statuses.length) return null;
  if (statuses.every(status => status === statuses[0])) return statuses[0];
  if (statuses.includes("IN_CORRECTION")) return "IN_CORRECTION";
  return "IN_PROGRESS";
}
