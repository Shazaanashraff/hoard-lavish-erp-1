import type { Metadata } from 'next';
import { Suspense } from 'react';
import { DEFAULT_SIZE_CHART, type SizeRow } from '@/lib/size-chart';
import { db, isDbConfigured } from '@/lib/supabase-server';
import { SizeHelper } from './size-helper';

export const metadata: Metadata = { title: 'Size guide', description: 'Find your size: chart and a quick height and weight helper.' };

async function loadChart(): Promise<SizeRow[]> {
  if (!isDbConfigured()) return DEFAULT_SIZE_CHART;
  const { data } = await db().from('web_content_blocks').select('data').eq('placement', 'size_chart').eq('is_active', true).order('sort').limit(1).maybeSingle();
  const rows = (data?.data as { rows?: SizeRow[] } | undefined)?.rows;
  return Array.isArray(rows) && rows.length ? rows : DEFAULT_SIZE_CHART;
}

async function Chart() {
  const chart = await loadChart();
  return (
    <>
      <div className="overflow-x-auto">
        <table className="w-full min-w-96 text-sm">
          <caption className="sr-only">Size chart (body measurements in cm)</caption>
          <thead><tr className="border-b border-line2 text-left"><th className="py-2">Size</th><th>Chest</th><th>Waist</th><th>Height</th><th>Weight</th></tr></thead>
          <tbody>
            {chart.map(r => (
              <tr key={r.size} className="border-b border-line">
                <td className="py-2 font-medium">{r.size}</td><td>{r.chestCm} cm</td><td>{r.waistCm} cm</td>
                <td>{r.heightCm[0]}–{r.heightCm[1]} cm</td><td>{r.weightKg[0]}–{r.weightKg[1]} kg</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <h2 className="mb-2 mt-10 font-medium">Find my size</h2>
      <SizeHelper chart={chart} />
    </>
  );
}

export default function SizeGuidePage() {
  return (
    <section className="mx-auto max-w-3xl page-pad py-10">
      <h1 className="mb-2 text-[34px] leading-[1.02] tracking-[-0.045em] md:text-[56px]">Size guide</h1>
      <p className="mb-6 text-sm text-muted">Body measurements, not garment measurements. Between two sizes? Take the larger one for a relaxed fit, the smaller for a slim fit.</p>
      <Suspense fallback={<p className="text-muted/70">Loading…</p>}><Chart /></Suspense>
    </section>
  );
}
