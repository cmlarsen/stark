import type { OrchestrationV2ProviderFailureClass, RunId } from "@t3tools/contracts";

/**
 * What a failed turn says in the engineering interface: why it stopped, by its failure's class, in
 * plain words. The failure's own message is written for whoever runs the AI agent, and names its
 * provider and its server's logs. Code interfaces keep that message.
 */
const WORDS: Record<
  OrchestrationV2ProviderFailureClass,
  { readonly label: string; readonly detail: string }
> = {
  usage_limit: {
    label: "Usage limit reached",
    detail: "The agent's usage limit has been reached.",
  },
  provider_error: {
    label: "Agent error",
    detail: "The agent service returned an error.",
  },
  transport_error: {
    label: "Connection lost",
    detail: "Check your internet connection.",
  },
  permission_error: {
    label: "Access denied",
    detail: "Check your sign-in in Settings › AI agents.",
  },
  validation_error: {
    label: "Invalid request",
    detail: "Edit your request and try again.",
  },
  unknown: {
    label: "Agent error",
    detail: "No error details were provided.",
  },
};

export function plainFailure(failureClass: OrchestrationV2ProviderFailureClass) {
  return WORDS[failureClass];
}

/** What Try again sends: the job goes on from where it stopped, never over what already finished. */
export const TRY_AGAIN_PROMPT =
  "Continue from your last step. Check what already finished before repeating anything.";

/** Whether a failed turn offers Try again: the latest run, and never a usage limit, which waits. */
export function offersTryAgain(input: {
  readonly failureClass: OrchestrationV2ProviderFailureClass;
  readonly runId: RunId | null;
  readonly latestFailedRunId: RunId | null;
}): boolean {
  return (
    input.failureClass !== "usage_limit" &&
    input.runId !== null &&
    input.runId === input.latestFailedRunId
  );
}
