import type { ScopedThreadRef } from "@t3tools/contracts";
import { HistoryIcon, Redo2Icon, Undo2Icon } from "lucide-react";
import type { ReactNode } from "react";

import { formatRelativeTimeLabel } from "~/timestampFormat";
import { Button } from "../ui/button";
import {
  Menu,
  MenuItem,
  MenuPopup,
  MenuRadioGroup,
  MenuRadioItem,
  MenuRadioItemIndicator,
  MenuSeparator,
  MenuTrigger,
} from "../ui/menu";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { showOverview } from "./overviewPanel";
import { useFolderModels } from "./useFolderModels";
import { historyPath, usePartHistory } from "./usePartHistory";
import { useVersionRequestStore } from "./useVersions";
import { type PartVersion, versionChoices } from "./versions";

const LISTED = 10;

function IconButton(props: {
  readonly label: string;
  readonly disabled: boolean;
  readonly onClick: () => void;
  readonly children: ReactNode;
}) {
  return (
    <Tooltip>
      {/* Hovered through a span: a disabled button takes no pointer of its own. */}
      <TooltipTrigger render={<span className="flex" />}>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={props.label}
          disabled={props.disabled}
          onClick={props.onClick}
        >
          {props.children}
        </Button>
      </TooltipTrigger>
      <TooltipPopup side="bottom">{props.label}</TooltipPopup>
    </Tooltip>
  );
}

/**
 * Undo, Redo and Versions for the part on screen: every change to it, the agent's or one made by
 * hand, can be taken back. Held while the agent is changing the part.
 */
export function HistoryButtons(props: {
  readonly threadRef: ScopedThreadRef;
  readonly folder: string;
  readonly part: string | null;
  readonly mutationId: string | null;
}) {
  // The folder's models name a model's script once they are read, which can be after this shows.
  const models = useFolderModels(props.threadRef.environmentId, props.folder);
  const path = historyPath(props.part, models);
  const history = usePartHistory({ ...props, path });
  const { current, held, redo, restore, undo, versions } = history;
  if (path === null) return null;
  const choices = versionChoices(
    versions ?? [],
    () => null,
    (version) => formatRelativeTimeLabel(new Date(version.time * 1000).toISOString()),
  );
  const labelOf = (version: PartVersion) =>
    choices.find((choice) => choice.id === version.id)?.label ?? "version";
  // The file on disk is listed on its own only when it is no version: one gone back to is checked.
  const listed = choices
    .filter((choice) => choice.id !== "now" || current?.id === "now")
    .toReversed()
    .slice(0, LISTED);
  return (
    <div className="flex items-center" role="group" aria-label="Part history">
      <IconButton
        label="Undo change to part"
        disabled={held || undo === null}
        onClick={() => {
          if (undo !== null) void restore(undo, "undo", labelOf(undo));
        }}
      >
        <Undo2Icon aria-hidden="true" />
      </IconButton>
      <IconButton
        label="Redo change to part"
        disabled={held || redo === null}
        onClick={() => {
          if (redo !== null) void restore(redo, "redo", labelOf(redo));
        }}
      >
        <Redo2Icon aria-hidden="true" />
      </IconButton>
      <Menu>
        <MenuTrigger
          render={
            <Button variant="ghost" size="icon-sm" aria-label="Versions" title="Versions">
              <HistoryIcon aria-hidden="true" />
            </Button>
          }
        />
        <MenuPopup align="end" sideOffset={6}>
          {listed.length === 0 ? (
            <MenuItem disabled>No versions</MenuItem>
          ) : (
            <MenuRadioGroup
              value={current?.id ?? ""}
              onValueChange={(id: string) => {
                const version = versions?.find((entry) => entry.id === id);
                if (version !== undefined && id !== current?.id) {
                  void restore(version, "restore", labelOf(version));
                }
              }}
            >
              {listed.map((choice) => (
                <MenuRadioItem
                  key={choice.id}
                  value={choice.id}
                  disabled={held || choice.id === "now"}
                  closeOnClick
                >
                  <span className="flex items-center gap-2">
                    <span className="font-medium">{choice.label}</span>
                    <span className="flex-1 text-muted-foreground">{choice.detail}</span>
                    <MenuRadioItemIndicator />
                  </span>
                </MenuRadioItem>
              ))}
            </MenuRadioGroup>
          )}
          <MenuSeparator />
          <MenuItem
            onClick={() => {
              useVersionRequestStore.getState().reveal();
              showOverview(props.threadRef);
            }}
          >
            Compare versions…
          </MenuItem>
        </MenuPopup>
      </Menu>
    </div>
  );
}
