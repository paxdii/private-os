'use client';
import { FINANCE_PERIODS, type ChartPeriod, type FinancePeriod } from '@/lib/finance/period';

export function PeriodSelector<T extends ChartPeriod = FinancePeriod>({ value, onChange, extra = [], label = 'Zeitraum für das Finanz-Dashboard' }: {
  value: T;
  onChange: (period: T) => void;
  extra?: { key: T; label: string }[];
  label?: string;
}) {
  return (
    <div className="finance-period-selector" role="group" aria-label={label}>
      {[...FINANCE_PERIODS as { key: T; label: string }[], ...extra].map(({ key, label }) => (
        <button key={key} type="button" className={value === key ? 'is-active' : ''} aria-pressed={value === key} onClick={() => onChange(key)}>
          {label}
        </button>
      ))}
    </div>
  );
}
