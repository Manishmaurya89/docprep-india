"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { SelectField, TextField } from "@/components/ui/Field";
import { formatExactBytes } from "@/lib/file-processing/format";
import { maxKBToBytes } from "@/lib/file-processing/size-limits";
import { useI18n } from "@/lib/i18n/client";

const PRESETS: { label: string; kb: number }[] = [
  { label: "20 KB", kb: 20 },
  { label: "50 KB", kb: 50 },
  { label: "100 KB", kb: 100 },
  { label: "200 KB", kb: 200 },
  { label: "500 KB", kb: 500 },
  { label: "1 MB", kb: 1000 },
];

export type SizeUnit = "KB" | "MB";

/** A size limit typed as a number and a unit, checked against the stricter reading of "KB". */
export function useTargetSize(initialTarget = 100, initialUnit: SizeUnit = "KB") {
  const [target, setTarget] = useState(String(initialTarget));
  const [unit, setUnit] = useState<SizeUnit>(initialUnit);
  const number = Number(target);
  const kb = unit === "MB" ? number * 1000 : number;
  const valid = Number.isFinite(number) && number > 0 && kb >= 1;
  return { target, unit, setTarget, setUnit, kb, valid, bytes: valid ? maxKBToBytes(kb) : 0, label: `${number} ${unit}` };
}

export type TargetSize = ReturnType<typeof useTargetSize>;

export function TargetSizeField({
  size,
  label,
  onChange,
  presets = PRESETS,
}: {
  size: TargetSize;
  label?: string;
  onChange?: () => void;
  /** Quick choices shown as buttons; photo sizes by default. */
  presets?: { label: string; kb: number }[];
}) {
  const { t } = useI18n();
  const text = t.image.compress;
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-[1fr_6rem] gap-3">
        <TextField
          label={label ?? t.common.maxFileSize}
          type="number"
          inputMode="decimal"
          min={1}
          step="any"
          value={size.target}
          onChange={(e) => {
            size.setTarget(e.target.value);
            onChange?.();
          }}
          error={size.target !== "" && !size.valid ? t.common.sizeAtLeast("1 KB") : undefined}
        />
        <SelectField
          label={t.common.unit}
          value={size.unit}
          onChange={(e) => {
            size.setUnit(e.target.value as SizeUnit);
            onChange?.();
          }}
        >
          <option value="KB">KB</option>
          <option value="MB">MB</option>
        </SelectField>
      </div>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label={text.targetsLabel}>
        {presets.map((preset) => (
          <Button
            key={preset.label}
            size="sm"
            variant="secondary"
            aria-pressed={size.kb === preset.kb}
            onClick={() => {
              size.setTarget(preset.kb >= 1000 ? String(preset.kb / 1000) : String(preset.kb));
              size.setUnit(preset.kb >= 1000 ? "MB" : "KB");
              onChange?.();
            }}
          >
            {preset.label}
          </Button>
        ))}
      </div>
      {size.valid ? <p className="text-xs text-fg-subtle">{text.checkedAs(formatExactBytes(size.bytes, t.format))}</p> : null}
    </div>
  );
}
