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
          <input value={h} onChange={e => setH(e.target.value)} inputMode="numeric" placeholder="172" className="mt-1 w-full border border-neutral-300 px-3 py-2 text-sm outline-none focus:border-neutral-900" />
        </label>
        <label className="block text-sm">Weight (kg)
          <input value={w} onChange={e => setW(e.target.value)} inputMode="numeric" placeholder="70" className="mt-1 w-full border border-neutral-300 px-3 py-2 text-sm outline-none focus:border-neutral-900" />
        </label>
      </div>
      <div aria-live="polite" className="min-h-12">
        {result && (
          <p className="border border-neutral-200 p-3 text-sm">
            We suggest <strong className="text-lg">{result.size}</strong>.
            {result.alternative && <> If you like it relaxed, try <strong>{result.alternative}</strong>.</>}
          </p>
        )}
        {bad && <p className="text-sm text-red-600">Please check those numbers (height in cm, weight in kg).</p>}
      </div>
    </div>
  );
}
