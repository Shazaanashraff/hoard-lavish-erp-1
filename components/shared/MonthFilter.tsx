import React from 'react';
import { Calendar } from 'lucide-react';
import { monthLabel, recentMonths } from '../../utils/month';

/** 'ALL' or a YYYY-MM month. */
export type MonthPeriod = 'ALL' | string;

interface Props {
  value: MonthPeriod;
  onChange: (v: MonthPeriod) => void;
  /** How many months back the list goes (this month included). */
  months?: number;
}

/**
 * "All time" or any of the last 12 months (newest first). A month picked
 * elsewhere that is older stays in the list.
 */
const MonthFilter: React.FC<Props> = ({ value, onChange, months = 12 }) => {
  const list = recentMonths(months);
  const options = value !== 'ALL' && !list.includes(value) ? [value, ...list] : list;
  return (
    <div className="flex items-center">
      <div className="flex bg-slate-100 rounded-lg p-1">
        <button
          onClick={() => onChange('ALL')}
          className={`px-3 py-1 text-xs font-bold rounded-md transition-all ${value === 'ALL' ? 'bg-white shadow text-slate-900' : 'text-slate-500'}`}
        >
          All Time
        </button>
        <label className={`flex items-center gap-1 rounded-md pl-2 ${value !== 'ALL' ? 'bg-white shadow' : ''}`}>
          <Calendar size={12} className="text-slate-400" />
          <select
            aria-label="Month"
            value={value === 'ALL' ? '' : value}
            onChange={e => onChange(e.target.value || 'ALL')}
            className={`bg-transparent border-0 py-1 pr-2 text-xs font-bold outline-none cursor-pointer ${value !== 'ALL' ? 'text-slate-900' : 'text-slate-500'}`}
          >
            {value === 'ALL' && <option value="">Pick a month</option>}
            {options.map(m => (
              <option key={m} value={m}>{monthLabel(m)}{m === list[0] ? ' (this month)' : ''}</option>
            ))}
          </select>
        </label>
      </div>
    </div>
  );
};

export default MonthFilter;
