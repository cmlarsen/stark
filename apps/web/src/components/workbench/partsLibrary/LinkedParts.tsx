import type { EnvironmentId, StudioLinkedPart } from "@t3tools/contracts";
import { EllipsisIcon, PlusIcon } from "lucide-react";
import { useEffect, useState } from "react";

import { useEnvironmentQuery } from "~/state/query";
import { studioProjectsEnvironment } from "~/state/studioProjects";
import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
} from "../../ui/alert-dialog";
import { Badge } from "../../ui/badge";
import { Button } from "../../ui/button";
import { Menu, MenuItem, MenuPopup, MenuSeparator, MenuTrigger } from "../../ui/menu";
import { OverviewModule } from "../OverviewModules";
import { useFolderModels } from "../useFolderModels";
import { useLibraryDialogStore } from "./libraryDialogStore";
import {
  linkBadges,
  priceWords,
  scriptNames,
  sizeWords,
  stillFailed,
  weightWords,
} from "./partFields";
import { useLibraryActions } from "./useLibrary";

/** The library parts a project holds, on its Overview: each at its version, with what is newer. */
export function LinkedParts(props: {
  readonly environmentId: EnvironmentId;
  readonly cwd: string;
  readonly mutationId: string | null;
  readonly folded: boolean;
  readonly onFold: () => void;
}) {
  const { environmentId, cwd, mutationId } = props;
  const { data, refresh } = useEnvironmentQuery(
    studioProjectsEnvironment.libraryLinks({ environmentId, input: { cwd } }),
  );
  const links = data?.links ?? [];
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- reads the links again after an agent's change, which the server does not announce
  useEffect(() => {
    if (mutationId !== null) refresh();
  }, [mutationId, refresh]);
  const models = useFolderModels(environmentId, cwd, mutationId);
  const actions = useLibraryActions(environmentId);
  const show = useLibraryDialogStore((store) => store.show);
  const [asking, setAsking] = useState<{
    readonly link: StudioLinkedPart;
    readonly type: "unlink" | "remove";
  } | null>(null);
  const change = (link: StudioLinkedPart, type: "restore" | "unlink" | "remove" | "rebuild") =>
    void actions.change(link.name, { cwd, module: link.module, hash: link.hash, change: { type } });
  const open = (link: StudioLinkedPart, version: number) =>
    show({
      kind: "change",
      cwd,
      module: link.module,
      part: link.part,
      name: link.name,
      version,
    });
  if (links.length === 0) return null;
  return (
    <OverviewModule
      title="Library parts"
      count={links.length}
      folded={props.folded}
      onFold={props.onFold}
      action={
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => show({ kind: "hardware", cwd })}>
            <PlusIcon aria-hidden="true" />
            Insert hardware…
          </Button>
          <Button variant="outline" size="sm" onClick={() => show({ kind: "insert", cwd })}>
            <PlusIcon aria-hidden="true" />
            Insert part…
          </Button>
        </div>
      }
    >
      <ul className="flex min-w-0 flex-col">
        {links.map((link) => {
          const inLibrary = link.latest !== null;
          const price = priceWords(link.purchasing.price);
          const sizes = sizeWords(link.sizes);
          const failed = stillFailed(link.failed, models);
          return (
            <li
              key={link.module}
              className="flex min-w-0 flex-col gap-1 border-t border-border py-2"
            >
              <div className="flex min-w-0 items-center gap-3">
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="truncate text-sm text-foreground">{link.name}</span>
                    {linkBadges(link).map(({ label, variant }) => (
                      <Badge key={label} variant={variant} size="sm">
                        {label}
                      </Badge>
                    ))}
                  </span>
                  <span className="truncate text-xs text-muted-foreground tabular-nums">
                    {[`Version ${link.version}`, sizes, weightWords(link.facts.weight), price]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                  <span className="text-xs break-words text-muted-foreground">
                    {link.usedBy.length === 0
                      ? "Not in an assembly"
                      : `In ${scriptNames(link.usedBy)}`}
                  </span>
                </span>
                {link.state === "update" && link.latest !== null ? (
                  <Button variant="outline" size="sm" onClick={() => open(link, link.latest!)}>
                    Review update…
                  </Button>
                ) : null}
                <Menu>
                  <MenuTrigger
                    render={
                      <Button
                        variant="ghost-muted"
                        size="icon-sm"
                        aria-label={`Actions for ${link.name}`}
                      />
                    }
                  >
                    <EllipsisIcon aria-hidden="true" />
                  </MenuTrigger>
                  <MenuPopup align="end">
                    <MenuItem disabled={!inLibrary} onClick={() => open(link, link.version)}>
                      Change version or sizes…
                    </MenuItem>
                    <MenuItem
                      disabled={!inLibrary}
                      onClick={() => show({ kind: "part", id: link.part })}
                    >
                      Edit library part…
                    </MenuItem>
                    <MenuItem disabled={!link.previous} onClick={() => change(link, "restore")}>
                      Restore previous files
                    </MenuItem>
                    <MenuSeparator />
                    <MenuItem onClick={() => setAsking({ link, type: "unlink" })}>Unlink…</MenuItem>
                    <MenuItem
                      disabled={link.usedBy.length > 0}
                      onClick={() => setAsking({ link, type: "remove" })}
                    >
                      Remove from project…
                    </MenuItem>
                  </MenuPopup>
                </Menu>
              </div>
              {failed.map(({ script, reason, changed }) =>
                changed ? (
                  <p key={script} className="text-xs break-words text-muted-foreground">
                    {`${script.split("/").pop()}: Not checked since its files changed`}
                  </p>
                ) : (
                  <p key={script} className="text-xs break-words text-destructive-foreground">
                    {`${script.split("/").pop()} did not build: ${reason}`}
                  </p>
                ),
              )}
              {failed.length === 0 ? null : (
                <div>
                  <Button variant="outline" size="sm" onClick={() => change(link, "rebuild")}>
                    Build again
                  </Button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <AlertDialog open={asking !== null} onOpenChange={(isOpen) => !isOpen && setAsking(null)}>
        <AlertDialogPopup>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {asking?.type === "unlink"
                ? `Unlink ${asking.link.name}`
                : `Remove ${asking?.link.name ?? "part"}`}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {asking?.type === "unlink"
                ? "The shape stays in the project and gets no more updates from the library."
                : "Takes the part out of this project. It stays in the library."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogClose render={<Button variant="outline" />}>Cancel</AlertDialogClose>
            <Button
              variant="secondary"
              onClick={() => {
                if (asking !== null) change(asking.link, asking.type);
                setAsking(null);
              }}
            >
              {asking?.type === "unlink" ? "Unlink" : "Remove"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogPopup>
      </AlertDialog>
    </OverviewModule>
  );
}
