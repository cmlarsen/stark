import { isDocumentId, pluginFollowTarget } from "@t3tools/client-runtime/state/pluginFollow";
import type { InstalledPlugin, OrchestrationV2TurnItem } from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";

/** What opens one plugin view on the phone, in the plain values a route can hold. */
export interface PartView {
  readonly key: string;
  readonly pluginId: string;
  readonly server: string;
  readonly tool: string;
  readonly resourceUri: string;
  /** The part's file, or the view's own name for a model known only by its document id. */
  readonly title: string;
  readonly viewTitle: string;
  readonly arguments: Record<string, unknown>;
  readonly file?: string;
  readonly at: number | null;
}

const MAX_PART_VIEWS = 12;

const fileName = (path: string) => path.split(/[\\/]/).at(-1) || path;

/** The CAD and Print pages this chat's agent opened, newest first, each part once per page. */
export function partViews(
  plugins: ReadonlyArray<InstalledPlugin>,
  items: ReadonlyArray<{ readonly item: OrchestrationV2TurnItem }>,
): ReadonlyArray<PartView> {
  const views = new Map<string, PartView>();
  for (let index = items.length - 1; index >= 0 && views.size < MAX_PART_VIEWS; index -= 1) {
    const { item } = items[index]!;
    const target = pluginFollowTarget(plugins, item);
    if (target === null) continue;
    const { pluginId, view } = target.choice;
    const args = target.kind === "agent" ? target.arguments : {};
    const source =
      target.kind === "file"
        ? target.path
        : (target.source ?? (typeof args.part === "string" ? args.part : null));
    const key = [pluginId, view.server, view.tool, source ?? ""].join("\n");
    if (views.has(key)) continue;
    views.set(key, {
      key,
      pluginId,
      server: view.server,
      tool: view.tool,
      resourceUri: view.resourceUri,
      title: source === null || isDocumentId(source) ? view.title : fileName(source),
      viewTitle: view.title,
      arguments: args,
      ...(target.kind === "file" ? { file: target.path } : {}),
      at: item.completedAt === null ? null : DateTime.toEpochMillis(item.completedAt),
    });
  }
  return [...views.values()];
}
