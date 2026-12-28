import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import { pluginViewsWithEntrypoint } from "@t3tools/client-runtime/state/plugins";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { PrinterIcon } from "lucide-react";
import { useState } from "react";

import { useRightPanelStore } from "~/rightPanelStore";
import { pluginEnvironment } from "~/state/plugins";
import { useEnvironmentQuery } from "~/state/query";
import { useAtomCommand } from "~/state/use-atom-command";
import { agentViewSurface } from "../plugins/pluginSurfaces";
import { Button } from "../ui/button";
import { toastManager } from "../ui/toast";
import { tabExportPlan } from "./tabExport";
import { knownModelScript } from "./useFolderModels";

/**
 * What Print it slices: a mesh as it is, else a fresh STL of the model or STEP file (`source`), as
 * OrcaSlicer reads no STEP. Never a STEP found beside a model: it can be older than the model on
 * screen. An STL made from a STEP has a name of its own, to write over nobody's file.
 */
export function printPlan(
  folder: string,
  part: string,
  scriptOf: (id: string) => string | undefined,
): { readonly file: string; readonly source: string | null } | null {
  const inFull = (path: string) =>
    /^(?:\/|[A-Za-z]:[\\/])/.test(path)
      ? path
      : `${folder.replace(/[\\/]+$/, "")}/${path.replace(/^(?:\.?[\\/])+/, "")}`;
  if (/\.(?:stl|3mf)$/i.test(part)) return { file: inFull(part), source: null };
  if (/\.(?:step|stp)$/i.test(part)) {
    const source = inFull(part);
    return { file: source.replace(/\.\w+$/, "-from-step.stl"), source };
  }
  const plan = tabExportPlan(part, scriptOf);
  return plan === null ? null : { file: inFull(plan.destination("stl")), source: plan.source };
}

/** Whether the Print page's server says the agent still has to set this part up (`panel_ask`). */
export function needsSetup(result: unknown): boolean {
  const reply = result as { readonly structuredContent?: { readonly ask?: unknown } } | null;
  return reply?.structuredContent?.ask === true;
}

export const setupPrompt = (file: string) =>
  `Set up ${file.split(/[\\/]/).at(-1)} for printing. Choose the orientation and supports.`;

/**
 * Print: the Print page (`studio-plugins/print`) in a tab of its own, on the part on screen. A part
 * not set up yet is the agent's job too: it chooses the orientation and supports. The page shows an
 * automatic choice until it has.
 */
export function PrintButton(props: {
  readonly threadRef: ScopedThreadRef;
  readonly folder: string | null;
  readonly part: string | null;
  readonly sendMessage: (text: string) => Promise<void>;
}) {
  const { threadRef, folder, part, sendMessage } = props;
  const { environmentId } = threadRef;
  const [busy, setBusy] = useState(false);
  const exportModel = useAtomCommand(pluginEnvironment.exportModel, { reportFailure: false });
  const request = useAtomCommand(pluginEnvironment.request, { reportFailure: false });
  const list = useEnvironmentQuery(pluginEnvironment.list({ environmentId, input: {} }));
  const choice = pluginViewsWithEntrypoint(list.data?.plugins ?? [], "thread").find(
    ({ pluginId, view }) => pluginId === "print" && view.tool === "print_open",
  );
  if (choice === undefined || folder === null || part === null) return null;
  const failed = (description: string) =>
    toastManager.add({ type: "error", title: "Cannot print this part", description });
  const open = async () => {
    const plan = printPlan(folder, part, knownModelScript);
    if (plan === null) return void failed("The part has no 3D model.");
    if (plan.source !== null) {
      setBusy(true);
      const result = await exportModel({
        environmentId,
        input: { cwd: folder, source: plan.source, destinations: [plan.file] },
      });
      setBusy(false);
      if (result._tag === "Failure") {
        const failure = squashAtomCommandFailure(result);
        return void failed(
          failure instanceof Error ? failure.message : "The part could not be exported.",
        );
      }
    }
    useRightPanelStore
      .getState()
      .openPluginApp(threadRef, agentViewSurface(choice, { part: plan.file }, null));
    const answer = await request({
      environmentId,
      input: {
        threadId: threadRef.threadId,
        pluginId: choice.pluginId,
        server: choice.view.server,
        method: "tools/call",
        params: { name: "panel_ask", arguments: { part: plan.file } },
      },
    });
    if (answer._tag !== "Success" || !needsSetup(answer.value.result)) return;
    try {
      await sendMessage(setupPrompt(plan.file));
    } catch (error) {
      failed(error instanceof Error ? error.message : "The agent is not available.");
    }
  };
  return (
    <Button size="sm" disabled={busy} onClick={() => void open()}>
      <PrinterIcon aria-hidden="true" />
      {busy ? "Exporting..." : "Print"}
    </Button>
  );
}
