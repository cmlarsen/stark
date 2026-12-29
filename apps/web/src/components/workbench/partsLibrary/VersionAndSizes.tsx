import type { StudioLibraryVersion, StudioPartSize } from "@t3tools/contracts";

import { Input } from "../../ui/input";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../../ui/select";
import { Field } from "./PartFieldsForm";

const versionWords = ({ number, notes }: StudioLibraryVersion) =>
  `Version ${number}${notes === "" ? "" : `: ${notes}`}`;

/** The sizes typed that a part takes, or what is wrong with one. */
export function readSizes(
  offered: ReadonlyArray<StudioPartSize>,
  typed: Readonly<Record<string, string>>,
): { readonly sizes: Record<string, number> } | { readonly problem: string } {
  const sizes: Record<string, number> = {};
  for (const { name, value: standard, whole, min, max } of offered) {
    const text = typed[name]?.trim() ?? "";
    if (text === "") continue;
    const value = Number(text);
    if (!Number.isFinite(value) || (whole && !Number.isInteger(value)))
      return { problem: `Enter ${name} as a ${whole ? "whole " : ""}number.` };
    if ((min !== null && value < min) || (max !== null && value > max))
      return { problem: `Enter ${name} from ${min ?? "any"} to ${max ?? "any"}.` };
    if (value !== standard) sizes[name] = value;
  }
  return { sizes };
}

/** Which version of a part, and the sizes it lets a person choose; an empty size is the standard one. */
export function VersionAndSizes(props: {
  readonly versions: ReadonlyArray<StudioLibraryVersion>;
  readonly version: number;
  readonly onVersion: (version: number) => void;
  readonly offered: ReadonlyArray<StudioPartSize>;
  readonly typed: Readonly<Record<string, string>>;
  readonly onTyped: (typed: Readonly<Record<string, string>>) => void;
}) {
  const shown = props.versions.find(({ number }) => number === props.version);
  return (
    <div className="grid min-w-0 grid-cols-2 gap-3">
      <div className="col-span-2">
        <Field label="Version">
          <Select
            value={String(props.version)}
            onValueChange={(value) => props.onVersion(Number(value))}
          >
            <SelectTrigger size="sm" aria-label="Version">
              <SelectValue>{shown === undefined ? "None" : versionWords(shown)}</SelectValue>
            </SelectTrigger>
            <SelectPopup alignItemWithTrigger={false} sideOffset={6}>
              {props.versions.map((version) => (
                <SelectItem key={version.number} value={String(version.number)}>
                  {versionWords(version)}
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
        </Field>
      </div>
      {props.offered.map((size) => (
        <Field
          key={size.name}
          label={`${size.name}${size.unit === null ? "" : ` (${size.unit})`}${
            size.min === null && size.max === null
              ? ""
              : `, ${size.min ?? "any"} to ${size.max ?? "any"}`
          }`}
        >
          <Input
            size="sm"
            inputMode="decimal"
            placeholder={String(size.value)}
            value={props.typed[size.name] ?? ""}
            onChange={(event) =>
              props.onTyped({ ...props.typed, [size.name]: event.currentTarget.value })
            }
          />
        </Field>
      ))}
    </div>
  );
}
