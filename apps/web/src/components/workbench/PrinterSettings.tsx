import { pluginViewsWithEntrypoint } from "@t3tools/client-runtime/state/plugins";
import type { EnvironmentId, StudioPrinter } from "@t3tools/contracts";
import { USUAL_CLEARANCE } from "@t3tools/shared/studioPrinting";
import { type ReactNode, useId, useState } from "react";

import { pluginEnvironment } from "~/state/plugins";
import { useEnvironmentQuery } from "~/state/query";
import { useAtomCommand } from "~/state/use-atom-command";
import { useSettingsScope } from "../settings/SettingsScopeContext";
import { SettingsRow, SettingsSection } from "../settings/settingsLayout";
import { useScopedSettings, useUpdateScopedSettings } from "../settings/useScopedSettings";
import { Button } from "../ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../ui/dialog";
import { Input } from "../ui/input";
import { Menu, MenuItem, MenuPopup, MenuSeparator, MenuTrigger } from "../ui/menu";
import { Toggle, ToggleGroup } from "../ui/toggle-group";
import {
  NEW_PRINTER,
  printerFrom,
  printerProblems,
  printerSummary,
  readMachines,
  type SlicerMachine,
  tidyPrinter,
} from "./printerFields";

/**
 * "Add printer": blank, or copied from one set up in a slicer on this computer (`panel_machine`),
 * which is read when the menu opens.
 */
function AddPrinter(props: {
  readonly environmentId: EnvironmentId;
  readonly onPick: (printer: StudioPrinter) => void;
}) {
  const { environmentId } = props;
  const request = useAtomCommand(pluginEnvironment.request, { reportFailure: false });
  const list = useEnvironmentQuery(pluginEnvironment.list({ environmentId, input: {} }));
  const [machines, setMachines] = useState<ReadonlyArray<SlicerMachine> | null>(null);
  const print = pluginViewsWithEntrypoint(list.data?.plugins ?? [], "thread").find(
    ({ pluginId, view }) => pluginId === "print" && view.tool === "print_open",
  );
  const read = async () => {
    if (print === undefined) return;
    const answer = await request({
      environmentId,
      input: {
        threadId: null,
        pluginId: print.pluginId,
        server: print.view.server,
        method: "tools/call",
        params: { name: "panel_machine", arguments: {} },
      },
    });
    setMachines(answer._tag === "Success" ? readMachines(answer.value.result) : []);
  };
  return (
    <Menu
      onOpenChange={(open) => {
        if (open) void read();
      }}
    >
      <MenuTrigger
        render={
          <Button size="sm" variant="outline">
            Add printer…
          </Button>
        }
      />
      <MenuPopup align="end" sideOffset={6}>
        <MenuItem onClick={() => props.onPick(NEW_PRINTER)}>New printer…</MenuItem>
        {print === undefined ? null : (
          <>
            <MenuSeparator />
            {machines === null ? (
              <MenuItem disabled>Reading printers from slicers…</MenuItem>
            ) : machines.length === 0 ? (
              <MenuItem disabled>No printers found in slicers</MenuItem>
            ) : (
              machines.map((machine) => (
                <MenuItem
                  key={`${machine.slicer}\n${machine.name}`}
                  onClick={() => props.onPick(printerFrom(machine))}
                >
                  <span className="min-w-0 flex-1 truncate">{machine.name}</span>
                  <span className="text-muted-foreground">{machine.slicer}</span>
                </MenuItem>
              ))
            )}
          </>
        )}
      </MenuPopup>
    </Menu>
  );
}

function Field(props: {
  readonly label: string;
  readonly htmlFor?: string;
  readonly help: string;
  readonly problem?: string | undefined;
  readonly children: ReactNode;
}) {
  return (
    <div className="grid gap-1 sm:grid-cols-[8rem_minmax(0,1fr)] sm:gap-3">
      <label htmlFor={props.htmlFor} className="pt-1 text-sm">
        {props.label}
      </label>
      <div className="grid min-w-0 gap-1">
        {props.children}
        {props.problem === undefined ? (
          <p className="text-xs text-muted-foreground">{props.help}</p>
        ) : (
          <p role="alert" className="text-xs text-destructive-foreground">
            {props.problem}
          </p>
        )}
      </div>
    </div>
  );
}

/** One printer's figures, for a new one or a change to one. */
function PrinterDialog(props: {
  readonly title: string;
  readonly initial: StudioPrinter;
  /** The names of the other printers: a project knows its printer by its name. */
  readonly others: ReadonlyArray<string>;
  readonly onSave: (printer: StudioPrinter) => void;
  readonly onClose: () => void;
}) {
  const id = useId();
  const [draft, setDraft] = useState(props.initial);
  const [tried, setTried] = useState(false);
  const problems = printerProblems(draft, props.others);
  const field = (
    key: Exclude<keyof StudioPrinter, "kind">,
    label: string,
    help: string,
    placeholder: string,
  ) => (
    <Field
      label={label}
      htmlFor={`${id}-${key}`}
      help={help}
      problem={tried ? problems[key] : undefined}
    >
      <Input
        id={`${id}-${key}`}
        size="sm"
        spellCheck={false}
        value={draft[key]}
        placeholder={placeholder}
        onChange={(event) => {
          const text = event.target.value;
          setDraft((current) => ({ ...current, [key]: text }));
        }}
      />
    </Field>
  );
  const save = () => {
    setTried(true);
    if (Object.keys(problems).length === 0) props.onSave(tidyPrinter(draft));
  };
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) props.onClose();
      }}
    >
      <DialogPopup className="max-w-xl">
        <form
          className="contents"
          onSubmit={(event) => {
            event.preventDefault();
            save();
          }}
        >
          <DialogHeader>
            <DialogTitle>{props.title}</DialogTitle>
            <DialogDescription>
              The agent designs printed parts to fit these. Only the name is required.
            </DialogDescription>
          </DialogHeader>
          <DialogPanel>
            <div className="grid gap-4">
              {field("name", "Name", "Shown in projects.", "Printer name")}
              <Field
                label="Type"
                help="Filament printers melt plastic in layers. Resin printers harden liquid with light."
              >
                <ToggleGroup
                  aria-label="Printer type"
                  value={[draft.kind]}
                  onValueChange={(next) => {
                    const kind = next[0];
                    if (kind === "fdm" || kind === "resin")
                      setDraft((current) => ({ ...current, kind }));
                  }}
                >
                  <Toggle value="fdm">Filament</Toggle>
                  <Toggle value="resin">Resin</Toggle>
                </ToggleGroup>
              </Field>
              {field(
                "buildSize",
                "Largest part",
                "Width, depth and height, in mm. Larger parts are split.",
                "200 x 200 x 200",
              )}
              {draft.kind === "resin"
                ? null
                : field("nozzle", "Nozzle", "Diameter, in mm. Sets the thinnest wall.", "0.4")}
              {field(
                "materials",
                "Materials",
                "The materials you have. The agent chooses from these.",
                draft.kind === "resin" ? "Standard, Tough" : "PLA, PETG",
              )}
              {field(
                "clearance",
                "Fit clearance",
                "Gap on each side between parts that slide together, in mm.",
                USUAL_CLEARANCE[draft.kind],
              )}
              {field(
                "limits",
                "Limits",
                "Anything else the agent must design around.",
                "No enclosure, so no ABS",
              )}
            </div>
          </DialogPanel>
          <DialogFooter>
            <Button type="button" variant="outline" size="sm" onClick={props.onClose}>
              Cancel
            </Button>
            <Button type="submit" size="sm">
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogPopup>
    </Dialog>
  );
}

/** The person's own 3D printers, which the agent designs printed parts for (`studioPrinting.ts`). */
export function PrinterSettings() {
  const { target } = useSettingsScope();
  const printers = useScopedSettings((settings) => settings.printers);
  const update = useUpdateScopedSettings();
  // The printer being edited by its name, or null for a new one, and what its fields start from.
  const [editing, setEditing] = useState<{
    readonly name: string | null;
    readonly initial: StudioPrinter;
  } | null>(null);
  const without = (name: string) => printers.filter((printer) => printer.name !== name);
  return (
    <SettingsSection id="engineering-printer" title="3D printers">
      <SettingsRow
        id="printers"
        serverScoped
        settingKeys={["printers"]}
        title="Printers"
        description={
          printers.length === 0
            ? "The agent designs printed parts for your printer. No printers added."
            : "The agent designs printed parts for the default printer, or the one selected in the project."
        }
        control={
          target === null || target === undefined ? null : (
            <AddPrinter
              environmentId={target.environmentId}
              onPick={(initial) => setEditing({ name: null, initial })}
            />
          )
        }
      />
      {printers.map((printer, index) => (
        <SettingsRow
          key={printer.name}
          title={index === 0 ? `${printer.name} (default)` : printer.name}
          description={printerSummary(printer)}
          control={
            <div className="flex flex-wrap items-center gap-2">
              {index === 0 ? null : (
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label={`Set ${printer.name} as default`}
                  onClick={() => update({ printers: [printer, ...without(printer.name)] })}
                >
                  Set as default
                </Button>
              )}
              <Button
                size="sm"
                variant="outline"
                aria-label={`Edit ${printer.name}`}
                onClick={() => setEditing({ name: printer.name, initial: printer })}
              >
                Edit…
              </Button>
              <Button
                size="sm"
                variant="outline"
                aria-label={`Remove ${printer.name}`}
                onClick={() => update({ printers: without(printer.name) })}
              >
                Remove
              </Button>
            </div>
          }
        />
      ))}
      {editing === null ? null : (
        <PrinterDialog
          title={editing.name === null ? "Add printer" : "Edit printer"}
          initial={editing.initial}
          others={printers.map(({ name }) => name).filter((name) => name !== editing.name)}
          onClose={() => setEditing(null)}
          onSave={(saved) => {
            update({
              printers:
                editing.name === null
                  ? [...printers, saved]
                  : printers.map((printer) => (printer.name === editing.name ? saved : printer)),
            });
            setEditing(null);
          }}
        />
      )}
    </SettingsSection>
  );
}
