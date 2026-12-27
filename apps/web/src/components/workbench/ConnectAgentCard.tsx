import type { EnvironmentId } from "@t3tools/contracts";

import { Button } from "../ui/button";
import { NO_AGENT } from "./agentWords";

/**
 * Studio: in place of a chat box that cannot send, the way to one that can: sign in to an AI
 * agent in Settings.
 */
export function ConnectAgentCard(props: {
  readonly environmentId: EnvironmentId;
  /** Opens Settings, AI agents, at the agent to sign in to; null when none can be set up here. */
  readonly onConnect: (() => void) | null;
}) {
  return (
    <div
      className="flex flex-col gap-2 rounded-xl border border-border bg-background px-4 py-3"
      data-connect-agent=""
    >
      <div className="flex flex-col gap-0.5">
        <p className="text-sm font-medium text-foreground">{NO_AGENT}</p>
        <p className="text-xs text-muted-foreground">
          Connect your Claude or Codex subscription to design by describing.
        </p>
      </div>
      <div className="flex gap-2">
        <Button size="xs" disabled={props.onConnect === null} onClick={() => props.onConnect?.()}>
          Connect an agent
        </Button>
      </div>
    </div>
  );
}
