"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/setup/fields";

interface SecretField {
  name: string;
  label: string;
  secret?: boolean;
  optional?: boolean;
  placeholder?: string;
}

/** Saved values are never shown again, so the fields start empty and clear after saving. */
export function SecretForm({
  fields,
  submitLabel,
  onSubmit,
}: {
  fields: SecretField[];
  submitLabel: string;
  onSubmit: (values: Record<string, string | undefined>) => Promise<boolean>;
}) {
  const [values, setValues] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  return (
    <form
      className="mt-3 space-y-3"
      autoComplete="off"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        const filled = fields.map((f) => [f.name, values[f.name]?.trim() || undefined]);
        if (await onSubmit(Object.fromEntries(filled))) setValues({});
        setBusy(false);
      }}
    >
      {fields.map((f) => (
        <Field key={f.name} label={f.label}>
          <Input
            type={f.secret ? "password" : "text"}
            autoComplete={f.secret ? "new-password" : "off"}
            spellCheck={false}
            required={!f.optional}
            placeholder={f.placeholder}
            value={values[f.name] ?? ""}
            onChange={(e) => setValues({ ...values, [f.name]: e.target.value })}
          />
        </Field>
      ))}
      <Button type="submit" variant="outline" disabled={busy}>
        {busy ? "Saving…" : submitLabel}
      </Button>
    </form>
  );
}
