import { pluginViewsWithEntrypoint } from "@t3tools/client-runtime/state/plugins";
import type { EnvironmentId } from "@t3tools/contracts";
import { printerLength, printerSize, USUAL_CLEARANCE } from "@t3tools/shared/studioPrinting";
import { useState } from "react";

import { pluginEnvironment } from "~/state/plugins";
import { useEnvironmentQuery } from "~/state/query";
import { useAtomCommand } from "~/state/use-atom-command";
import { useSettingsScope } from "../settings/SettingsScopeContext";
import { SettingsRow, SettingsSection } from "../settings/settingsLayout";
import {
  useScopedSettings,
  useScopedSettingsMixed,
  useUpdateScopedSettings,
} from "../settings/useScopedSettings";
import { Button } from "../ui/button";
import { DraftInput } from "../ui/draft-input";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "../ui/menu";
import { toastManager } from "../ui/toast";
import { Toggle, ToggleGroup } from "../ui/toggle-group";
import { machineSettings, readMachines, type SlicerMachine } from "./printerFields";

/** The printers set up in the slicers on this computer, read when asked for (`panel_machine`). */
function ReadFromSlicer(props: {
  readonly environmentId: EnvironmentId;
  readonly onPick: (machine: SlicerMachine) => void;
}) {
  const { environmentId } = props;
  const request = useAtomCommand(pluginEnvironment.request, { reportFailure: false });
  const list = useEnvironmentQuery(pluginEnvironment.list({ environmentId, input: {} }));
  const [machines, setMachines] = useState<ReadonlyArray<SlicerMachine> | null>(null);
  const print = pluginViewsWithEntrypoint(list.data?.plugins ?? [], "thread").find(
    ({ pluginId, view }) => pluginId === "print" && view.tool === "print_open",
  );
  if (print === undefined) return null;
  const read = async () => {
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
    <SettingsRow
      id="printer-read"
      title="Copy from slicer"
      description="Fills in the fields below from a printer set up in PrusaSlicer or OrcaSlicer."
      control={
        <Menu
          onOpenChange={(open) => {
            if (open) void read();
          }}
        >
          <MenuTrigger
            render={
              <Button size="sm" variant="outline">
                Select printer…
              </Button>
            }
          />
          <MenuPopup align="end" sideOffset={6}>
            {machines === null ? (
              <MenuItem disabled>Reading printers…</MenuItem>
            ) : machines.length === 0 ? (
              <MenuItem disabled>No printers found</MenuItem>
            ) : (
              machines.map((machine) => (
                <MenuItem
                  key={`${machine.slicer}\n${machine.name}`}
                  onClick={() => props.onPick(machine)}
                >
                  <span className="min-w-0 flex-1 truncate">{machine.name}</span>
                  <span className="text-muted-foreground">{machine.slicer}</span>
                </MenuItem>
              ))
            )}
          </MenuPopup>
        </Menu>
      }
    />
  );
}

type TextKey =
  | "printerName"
  | "printerBuildSize"
  | "printerNozzle"
  | "printerMaterials"
  | "printerClearance"
  | "printerLimits";

function PrinterText(props: {
  readonly id: string;
  readonly settingKey: TextKey;
  readonly title: string;
  readonly description: string;
  readonly placeholder: string;
  /** What is kept of what was typed; null for what is not a value of this field. */
  readonly read?: (text: string) => string | null;
  readonly wrong?: string;
  readonly wide?: boolean;
}) {
  const value = useScopedSettings((settings) => settings[props.settingKey]);
  const mixed = useScopedSettingsMixed([props.settingKey]);
  const update = useUpdateScopedSettings();
  return (
    <SettingsRow
      id={props.id}
      serverScoped
      settingKeys={[props.settingKey]}
      title={props.title}
      description={props.description}
      control={
        <DraftInput
          size="sm"
          className={props.wide === true ? "w-full sm:w-72" : "w-full sm:w-44"}
          value={mixed ? "" : value}
          onCommit={(typed) => {
            const text = typed.trim();
            const next = text === "" || props.read === undefined ? text : props.read(text);
            if (next === null) {
              toastManager.add({
                type: "error",
                title: `${props.title} not saved`,
                description: props.wrong ?? "",
              });
            } else update({ [props.settingKey]: next });
          }}
          placeholder={mixed ? "Mixed" : props.placeholder}
          spellCheck={false}
          aria-label={props.title}
        />
      }
    />
  );
}

/** The person's own 3D printer, which the agent designs printed parts for (`studioPrinting.ts`). */
export function PrinterSettings() {
  const { target } = useSettingsScope();
  const kind = useScopedSettings((settings) => settings.printerKind);
  const update = useUpdateScopedSettings();
  return (
    <SettingsSection id="engineering-printer" title="3D printer">
      {target === null || target === undefined ? null : (
        <ReadFromSlicer
          environmentId={target.environmentId}
          onPick={(machine) => update(machineSettings(machine))}
        />
      )}
      <PrinterText
        id="printer-name"
        settingKey="printerName"
        title="Printer"
        description="The agent designs printed parts for this printer."
        placeholder="None"
        wide
      />
      <SettingsRow
        id="printer-kind"
        serverScoped
        settingKeys={["printerKind"]}
        title="Printer type"
        description="Filament printers melt plastic in layers. Resin printers harden liquid with light."
        control={
          <ToggleGroup
            aria-label="Printer type"
            value={[kind]}
            onValueChange={(next) => {
              const value = next[0];
              if ((value === "fdm" || value === "resin") && value !== kind)
                update({ printerKind: value });
            }}
          >
            <Toggle value="fdm">Filament</Toggle>
            <Toggle value="resin">Resin</Toggle>
          </ToggleGroup>
        }
      />
      <PrinterText
        id="printer-build-size"
        settingKey="printerBuildSize"
        title="Largest part"
        description="Width, depth and height, in mm. Larger parts are split."
        placeholder="200 x 200 x 200"
        read={(text) => printerSize(text)?.join(" x ") ?? null}
        wrong="Enter three sizes in mm, such as 250 x 210 x 210."
      />
      {kind === "resin" ? null : (
        <PrinterText
          id="printer-nozzle"
          settingKey="printerNozzle"
          title="Nozzle"
          description="Diameter, in mm. Sets the thinnest wall."
          placeholder="0.4"
          read={printerLength}
          wrong="Enter a size in mm, such as 0.4."
        />
      )}
      <PrinterText
        id="printer-materials"
        settingKey="printerMaterials"
        title="Materials"
        description="The materials you have. The agent chooses from these."
        placeholder={kind === "resin" ? "Standard, Tough" : "PLA, PETG"}
        wide
      />
      <PrinterText
        id="printer-clearance"
        settingKey="printerClearance"
        title="Fit clearance"
        description="Gap on each side between parts that slide together, in mm."
        placeholder={USUAL_CLEARANCE[kind]}
        read={printerLength}
        wrong="Enter a size in mm, such as 0.2."
      />
      <PrinterText
        id="printer-limits"
        settingKey="printerLimits"
        title="Limits"
        description="Anything else the agent must design around."
        placeholder="No enclosure, so no ABS"
        wide
      />
    </SettingsSection>
  );
}
