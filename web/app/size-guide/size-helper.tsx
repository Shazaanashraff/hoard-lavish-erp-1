'use client';

import { useState } from 'react';
import { recommendSize, type SizeRow } from '@/lib/size-chart';

export function SizeHelper({ chart }: { chart: SizeRow[] }) {
  const [h, setH] = useState('');
  const [w, setW] = useState('');
  const result = h && w ? recommendSize(Number(h), Number(w), chart) : null;
  const bad = h && w && !result;
  return (
    <div className="max-w-md space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <label className="block text-sm">Height (cm)
          <input value={h} onChange={e => setH(e.target.value)} inputMode="numeric" placeholder="172" className="mt-1 w-full min-h-[50px] border border-line2 px-4 text-[15px] outline-none focus:border-ink" />
        </label>
        <label className="block text-sm">Weight (kg)
          <input value={w} onChange={e => setW(e.target.value)} inputMode="numeric" placeholder="70" className="mt-1 w-full min-h-[50px] border border-line2 px-4 text-[15px] outline-none focus:border-ink" />
        </label>
      </div>
      <div aria-live="polite" className="min-h-12">
        {result && (
          <p className="border border-line p-3 text-sm">
            We suggest <strong className="text-lg">{result.size}</strong>.
            {result.alternative && <> If you like it relaxed, try <strong>{result.alternative}</strong>.</>}
          </p>
        )}
        {bad && <p className="text-sm text-danger">Please check those numbers (height in cm, weight in kg).</p>}
      </div>
    </div>
  );
}
