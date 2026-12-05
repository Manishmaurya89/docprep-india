"use client";

import { type InputHTMLAttributes, type ReactNode, useState } from "react";
import { TextField } from "@/components/ui/Field";
import { useI18n } from "@/lib/i18n/client";

/**
 * A password box with a Show button. Browsers are asked not to save or
 * suggest anything: these passwords belong to files, not to this site.
 */
export function PasswordField({
  label,
  hint,
  error,
  value,
  onChange,
  ...props
}: Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "id" | "value" | "onChange"> & {
  label: string;
  hint?: ReactNode;
  error?: ReactNode;
  value: string;
  onChange: (value: string) => void;
}) {
  const { t } = useI18n();
  const [shown, setShown] = useState(false);
  return (
    <TextField
      label={label}
      hint={hint}
      error={error}
      type={shown ? "text" : "password"}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      autoComplete="off"
      autoCapitalize="off"
      autoCorrect="off"
      spellCheck={false}
      data-1p-ignore
      data-lpignore="true"
      labelAside={
        <button
          type="button"
          className="rounded text-xs font-medium text-accent underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-focus"
          onClick={() => setShown((current) => !current)}
        >
          {shown ? t.pdfPassword.hide : t.pdfPassword.show}
          <span className="sr-only"> {label}</span>
        </button>
      }
      {...props}
    />
  );
}
