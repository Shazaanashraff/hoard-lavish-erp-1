import React, { useEffect, useState } from 'react';
import * as db from '../../services/supabaseService';
import { extractDbErrorMessage } from '../../utils/errors';
import { URGENCY_MAX, parseUrgencyLeft } from '../../web/lib/catalog-core';

// The "Only N left" box on a website product (docs/plans/website-hero-and-urgency.md). The number is shown on the
// store under the product exactly as typed while the product is in stock; empty = not shown. Saves when you leave the box.
const UrgencyField: React.FC<{
  groupId: string;
  value: number | undefined;
  onSaved: (groupId: string, n: number | null) => void;
  onError: (m: string) => void;
}> = ({ groupId, value, onSaved, onError }) => {
  const [text, setText] = useState(value === undefined ? '' : String(value));
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'bad'>('idle');
  useEffect(() => { setText(value === undefined ? '' : String(value)); }, [value]);

  const commit = async () => {
    const t = text.trim();
    const n = t === '' ? null : parseUrgencyLeft(t);
    if (t !== '' && n === null) { setState('bad'); return; }
    if ((n ?? undefined) === value) { setState('idle'); return; }
    setState('saving');
    try {
      await db.setWebUrgencyLeft(groupId, n);
      onSaved(groupId, n);
      void db.refreshStoreCache(['catalog']);
      setState('saved');
      setTimeout(() => setState(s => (s === 'saved' ? 'idle' : s)), 1800);
    } catch (err) {
      setState('idle');
      onError(extractDbErrorMessage(err, 'Could not save. Check the connection.'));
    }
  };

  return (
    <label className="flex items-center gap-1.5 text-xs text-slate-500" title={`Shows "Only N left" under this product on the website. 1 to ${URGENCY_MAX}; leave empty to switch it off.`}>
      Only
      <input
        inputMode="numeric" aria-label="Only this many left (shown on the website)" placeholder="–"
        value={text} disabled={state === 'saving'}
        onChange={e => { setText(e.target.value.replace(/[^\d]/g, '').slice(0, 2)); setState('idle'); }}
        onBlur={() => void commit()}
        onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
        className={`w-12 rounded-md border px-1.5 py-1 text-center text-xs focus:outline-none focus:ring-2 focus:ring-slate-200 ${state === 'bad' ? 'border-red-400' : 'border-slate-200'}`}
      />
      left
      <span className="w-12 text-[11px]">
        {state === 'saving' && 'Saving…'}
        {state === 'saved' && <span className="text-emerald-600">Saved</span>}
        {state === 'bad' && <span className="text-red-600">1–{URGENCY_MAX}</span>}
      </span>
    </label>
  );
};

export default UrgencyField;
