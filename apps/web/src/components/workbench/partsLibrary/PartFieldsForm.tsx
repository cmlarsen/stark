import type { StudioPartKind } from "@t3tools/contracts";
import { PlusIcon, XIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "../../ui/button";
import { Input } from "../../ui/input";
import { Toggle, ToggleGroup } from "../../ui/toggle-group";
import { GROUP_LABEL } from "../studioLayout";
import { KIND_LABELS, type PartFields } from "./partFields";

/** A labelled control, one above the other. */
export function Field(props: { readonly label: string; readonly children: ReactNode }) {
  return (
    <label className="flex min-w-0 flex-col gap-1.5">
      <span className={GROUP_LABEL}>{props.label}</span>
      {props.children}
    </label>
  );
}

const KINDS: ReadonlyArray<StudioPartKind> = ["own", "third-party"];

/** What is kept on a part, whoever made it: its name, where it comes from, its price and its links. */
export function PartFieldsForm(props: {
  readonly fields: PartFields;
  readonly onChange: (fields: PartFields) => void;
}) {
  const { fields } = props;
  const set = (changed: Partial<PartFields>) => props.onChange({ ...fields, ...changed });
  const text = (key: "name" | "maker" | "partNumber" | "supplier", label: string) => (
    <Field label={label}>
      <Input
        size="sm"
        value={fields[key]}
        onChange={(event) => set({ [key]: event.currentTarget.value })}
      />
    </Field>
  );
  const setLink = (at: number, changed: Partial<PartFields["links"][number]>) =>
    set({
      links: fields.links.map((link, index) => (index === at ? { ...link, ...changed } : link)),
    });
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="grid min-w-0 grid-cols-2 gap-3">
        {text("name", "Name")}
        <div className="flex min-w-0 flex-col gap-1.5">
          <span className={GROUP_LABEL}>Type</span>
          <ToggleGroup
            aria-label="Type"
            size="sm"
            variant="outline"
            value={[fields.kind]}
            onValueChange={([value]) => {
              const kind = KINDS.find((entry) => entry === value);
              if (kind !== undefined) set({ kind });
            }}
          >
            {KINDS.map((kind) => (
              <Toggle key={kind} value={kind}>
                {KIND_LABELS[kind]}
              </Toggle>
            ))}
          </ToggleGroup>
        </div>
        {text("partNumber", "Part number")}
        {text("maker", "Manufacturer")}
        {text("supplier", "Supplier")}
      </div>
      <div className="grid min-w-0 grid-cols-4 gap-3">
        <Field label="Price">
          <Input
            size="sm"
            inputMode="decimal"
            placeholder="None"
            value={fields.amount}
            onChange={(event) => set({ amount: event.currentTarget.value })}
          />
        </Field>
        <Field label="Currency">
          <Input
            size="sm"
            maxLength={3}
            value={fields.currency}
            onChange={(event) => set({ currency: event.currentTarget.value })}
          />
        </Field>
        <Field label="Quantity">
          <Input
            size="sm"
            inputMode="numeric"
            value={fields.quantity}
            onChange={(event) => set({ quantity: event.currentTarget.value })}
          />
        </Field>
        <Field label="Price date">
          <Input
            size="sm"
            type="date"
            value={fields.date}
            onChange={(event) => set({ date: event.currentTarget.value })}
          />
        </Field>
      </div>
      <div className="flex min-w-0 flex-col gap-2">
        <span className={GROUP_LABEL}>Links</span>
        {fields.links.map((link, at) => (
          // oxlint-disable-next-line react/no-array-index-key -- rows hold no state of their own
          <div key={at} className="flex min-w-0 items-center gap-2">
            <div className="w-36 shrink-0">
              <Input
                size="sm"
                aria-label="Link name"
                placeholder="Name"
                value={link.title}
                onChange={(event) => setLink(at, { title: event.currentTarget.value })}
              />
            </div>
            <div className="min-w-0 flex-1">
              <Input
                size="sm"
                aria-label="Web address"
                placeholder="https://"
                value={link.url}
                onChange={(event) => setLink(at, { url: event.currentTarget.value })}
              />
            </div>
            <Button
              variant="ghost-muted"
              size="icon-sm"
              aria-label="Remove link"
              onClick={() => set({ links: fields.links.filter((_, index) => index !== at) })}
            >
              <XIcon aria-hidden="true" />
            </Button>
          </div>
        ))}
        <div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => set({ links: [...fields.links, { title: "", url: "" }] })}
          >
            <PlusIcon aria-hidden="true" />
            Add link
          </Button>
        </div>
      </div>
    </div>
  );
}
