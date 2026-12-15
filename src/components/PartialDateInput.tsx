'use client';
import { daysInMonth, type PartialDateFields } from '@/lib/partialDate';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

/** Year, then optional month, then optional day. Validation lives in toStoredPartialDate. */
export function PartialDateInput({
  value,
  onChange,
  invalid,
  label,
}: {
  value: PartialDateFields;
  onChange: (v: PartialDateFields) => void;
  invalid: boolean;
  /** accessible-name prefix: "Birth" → "Birth year", "Birth month", "Birth day" */
  label: string;
}): React.ReactElement {
  const box = 'rounded-lg border border-stone-300 px-1.5 py-1.5 text-sm';
  const year = Number(value.year);
  const month = Number(value.month);
  const maxDay =
    value.month && /^\d{4}$/.test(value.year) ? daysInMonth(year, month) : 31;

  return (
    <div>
      <div className="flex gap-1">
        <input
          className={`${box} w-20`}
          inputMode="numeric"
          maxLength={4}
          placeholder="Year"
          aria-label={`${label} year`}
          aria-invalid={invalid}
          value={value.year}
          onChange={(e) => {
            const y = e.target.value.replace(/\D/g, '');
            onChange(y ? { ...value, year: y } : { year: '', month: '', day: '' });
          }}
        />
        <select
          className={`${box} w-24`}
          aria-label={`${label} month`}
          value={value.month}
          disabled={!value.year}
          onChange={(e) =>
            onChange({ ...value, month: e.target.value, day: e.target.value ? value.day : '' })
          }
        >
          <option value="">Month</option>
          {MONTHS.map((m, i) => (
            <option key={m} value={String(i + 1)}>
              {m}
            </option>
          ))}
        </select>
        <select
          className={`${box} w-20`}
          aria-label={`${label} day`}
          value={value.day}
          disabled={!value.month}
          onChange={(e) => onChange({ ...value, day: e.target.value })}
        >
          <option value="">Day</option>
          {Array.from({ length: maxDay }, (_, i) => String(i + 1)).map((d) => (
            <option key={d} value={d}>
              {d}
            </option>
          ))}
        </select>
      </div>
      {invalid && (
        <p className="mt-0.5 text-[11px] text-red-600">Enter a 4-digit year and a real date.</p>
      )}
    </div>
  );
}
