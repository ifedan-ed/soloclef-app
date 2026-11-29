// A whole-number field for the builder (a time limit, retries, a minute, a
// day of the month): what is typed shows as typed while the field has focus,
// so it can be cleared and typed again (a field that snapped to its minimum
// on every keystroke turned "900" into "1900"). Each keystroke that makes a
// number sends it, held to [min, max]; a number over the cap shows the cap at
// once. Left blank or below the minimum, the field shows the value it holds
// again when it loses focus (blank means "not set" where `optional` allows it).
import { useState } from "react";

import { Field } from "../../../ui/Field";

/** The digits of what was typed, and the number they make held to [min, max] (null for nothing typed). */
export function readWholeNumber(raw: string, min: number, max: number): { text: string; value: number | null } {
  const digits = raw.replace(/[^0-9]/g, "");
  if (digits === "") return { text: "", value: null };
  const n = Number.parseInt(digits, 10);
  if (n > max) return { text: String(max), value: max };
  return { text: digits, value: Math.max(min, n) };
}

type FieldProps = Omit<React.ComponentProps<typeof Field>, "value" | "onChangeText" | "keyboardType" | "onChange">;

export function NumberField({ value, onChange, min, max, optional, ...field }: FieldProps & {
  value: number | null;
  /** A number held to [min, max], or null when the field is cleared and `optional`. */
  onChange: (value: number | null) => void;
  min: number;
  max: number;
}) {
  // What is being typed, while the field has focus; null shows `value`.
  const [typing, setTyping] = useState<string | null>(null);
  const shown = typing ?? (value === null ? "" : String(value));
  return (
    <Field
      {...field}
      optional={optional}
      keyboardType="number-pad"
      value={shown}
      onChangeText={(raw) => {
        const read = readWholeNumber(raw, min, max);
        setTyping(read.text);
        if (read.value !== null && read.value !== value) onChange(read.value);
        else if (read.value === null && optional && value !== null) onChange(null);
      }}
      onBlur={(e) => {
        setTyping(null);
        field.onBlur?.(e);
      }}
    />
  );
}
