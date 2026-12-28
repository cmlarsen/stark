import type { EnvironmentId, StudioHardwareSpec, StudioLibraryPart } from "@t3tools/contracts";
import { HARDWARE, HARDWARE_TYPES, lengthLabel } from "@t3tools/shared/studioHardware";
import { useState } from "react";

import { Button } from "../../ui/button";
import { DialogClose, DialogFooter, DialogHeader, DialogPanel, DialogTitle } from "../../ui/dialog";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../../ui/select";
import { toastManager } from "../../ui/toast";
import { chooseHardware, FIRST_HARDWARE, keptHardware, standardOfType } from "./hardwareChoice";
import { useLibraryDialogStore } from "./libraryDialogStore";
import { Field } from "./PartFieldsForm";
import { insertedToast, useLibraryActions } from "./useLibrary";

interface Choice {
  readonly value: string;
  readonly label: string;
}

function Choose(props: {
  readonly label: string;
  readonly value: string;
  readonly choices: ReadonlyArray<Choice>;
  readonly onChange: (value: string) => void;
}) {
  const shown = props.choices.find(({ value }) => value === props.value);
  return (
    <Field label={props.label}>
      <Select
        value={props.value}
        onValueChange={(value) => value !== null && props.onChange(value)}
      >
        <SelectTrigger size="sm" aria-label={props.label}>
          <SelectValue>{shown?.label ?? "None"}</SelectValue>
        </SelectTrigger>
        <SelectPopup alignItemWithTrigger={false} sideOffset={6}>
          {props.choices.map(({ value, label }) => (
            <SelectItem key={value} value={value}>
              {label}
            </SelectItem>
          ))}
        </SelectPopup>
      </Select>
    </Field>
  );
}

/**
 * Standard hardware by its standard, size, length, material and grade: created from the standard's
 * table the first time, kept in the library, and put in the project where there is one (`cwd`).
 */
export function HardwareDialog(props: {
  readonly environmentId: EnvironmentId;
  readonly parts: ReadonlyArray<StudioLibraryPart>;
  /** Null to keep it in the library alone. */
  readonly cwd: string | null;
  readonly onPlace: ((module: string) => void) | null;
  readonly onClose: () => void;
}) {
  const { cwd } = props;
  const actions = useLibraryActions(props.environmentId);
  const last = useLibraryDialogStore((store) => store.lastHardware);
  const [chosen, setChosen] = useState<StudioHardwareSpec>(last ?? FIRST_HARDWARE);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const item = chooseHardware(chosen, {});
  const { standard, size, spec, material } = item;
  const kept = keptHardware(props.parts, spec);
  const change = (changed: Partial<StudioHardwareSpec>) => {
    setChosen(chooseHardware(spec, changed).spec);
    setProblem(null);
  };
  const ofType = HARDWARE.filter(({ type }) => type === standard.type);
  const materials = [...new Set(standard.materials.map((each) => each.material))];
  const grades = standard.materials.filter(
    (each) => each.material === material?.material && each.grade !== null,
  );

  const submit = async () => {
    setBusy(true);
    setProblem(null);
    const made = await actions.hardware(spec);
    const result =
      made.reason !== undefined || cwd === null
        ? made
        : await actions.insert(cwd, made.value.id, made.value.version, {});
    if (result.reason !== undefined) {
      setBusy(false);
      return setProblem(result.reason);
    }
    useLibraryDialogStore.setState({ lastHardware: spec });
    if ("module" in result.value) insertedToast(item.name, result.value.module, props.onPlace);
    else toastManager.add({ type: "success", title: `Added ${item.name}` });
    props.onClose();
  };

  return (
    <form
      className="contents"
      onSubmit={(event) => {
        event.preventDefault();
        if (!busy) void submit();
      }}
    >
      <DialogHeader>
        <DialogTitle>{cwd === null ? "Add hardware" : "Insert hardware"}</DialogTitle>
      </DialogHeader>
      <DialogPanel>
        <div className="flex min-w-0 flex-col gap-4">
          <div className="grid min-w-0 grid-cols-2 gap-3">
            <Choose
              label="Type"
              value={standard.type}
              choices={HARDWARE_TYPES.map((type) => ({ value: type, label: type }))}
              onChange={(type) => change({ standard: standardOfType(spec, type) })}
            />
            <Choose
              label={
                standard.shape === "insert"
                  ? "Manufacturer"
                  : standard.shape === "bearing"
                    ? "Sides"
                    : "Standard"
              }
              value={standard.id}
              choices={ofType.map(({ id, label, noun, shape }) => ({
                value: id,
                label: shape === "insert" || shape === "bearing" ? label : `${label}, ${noun}`,
              }))}
              onChange={(id) => change({ standard: id })}
            />
            <Choose
              label="Size"
              value={size.id}
              choices={standard.sizes.map(({ id, label }) => ({ value: id, label }))}
              onChange={(id) => change({ size: id })}
            />
            {size.lengths.length === 0 ? null : (
              <Choose
                label="Length"
                value={String(spec.length)}
                choices={size.lengths.map((length) => ({
                  value: String(length),
                  label: lengthLabel(length, standard.inch),
                }))}
                onChange={(length) => change({ length: Number(length) })}
              />
            )}
            {material === null ? null : (
              <Choose
                label="Material"
                value={material.material}
                choices={materials.map((each) => ({ value: each, label: each }))}
                onChange={(each) =>
                  change({
                    material: standard.materials.find((other) => other.material === each)!.id,
                  })
                }
              />
            )}
            {material === null || material.grade === null ? null : (
              <Choose
                label={standard.shape === "seal" ? "Hardness (Shore A)" : "Grade"}
                value={material.id}
                choices={grades.map((each) => ({ value: each.id, label: each.grade! }))}
                onChange={(id) => change({ material: id })}
              />
            )}
          </div>
          <div className="flex min-w-0 flex-col gap-0.5" aria-live="polite">
            <span className="text-sm break-words text-foreground">{item.name}</span>
            <span className="text-xs text-muted-foreground">
              {kept === null ? "Not in library" : "In library"}
            </span>
          </div>
          {problem === null ? null : (
            <p role="alert" className="text-sm break-words text-destructive-foreground">
              {problem}
            </p>
          )}
        </div>
      </DialogPanel>
      <DialogFooter>
        <DialogClose render={<Button variant="outline" type="button" />}>Cancel</DialogClose>
        <Button type="submit" disabled={busy || (cwd === null && kept !== null)}>
          {busy ? (kept === null ? "Creating…" : "Inserting…") : cwd === null ? "Add" : "Insert"}
        </Button>
      </DialogFooter>
    </form>
  );
}
