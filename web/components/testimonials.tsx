import { GOOGLE_RATING, type Testimonial } from '@/lib/home-extras-core';

const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]!.toUpperCase()).join('');

function Card({ t }: { t: Testimonial }) {
  return (
    <figure className="rounded-2xl border border-line bg-paper p-6 shadow-[0_1px_0_rgba(21,20,18,.03)]">
      <blockquote className="text-[15px] leading-[24px] text-ink md:text-[16px] md:leading-[26px]">“{t.quote}”</blockquote>
      <figcaption className="mt-5 flex items-center gap-3">
        <span aria-hidden className="grid size-9 flex-none place-items-center rounded-full bg-surf text-[12px] font-medium tracking-wide text-ink">{initials(t.name)}</span>
        <span className="grid leading-tight">
          <span className="text-[14px] font-medium text-ink">{t.name}</span>
          {t.place && <span className="mono !text-muted">{t.place}</span>}
        </span>
      </figcaption>
    </figure>
  );
}

/**
 * Customer quotes above the footer as vertical marquee columns (the 21st.dev "Vertical Testimonials Marquee" idea):
 * three columns scroll up and down in opposite directions, fade at the top and bottom, and keep moving on hover. One
 * column on a phone. Reviews come from the POS, or the shop's real Google reviews until the owner adds his own.
 */
export function Testimonials({ items }: { items: Testimonial[] }) {
  if (items.length === 0) return null;
  const want = Math.min(3, items.length); // always three columns on desktop (one on phones)
  // spread the quotes over the columns; top a short column up with other quotes so a column never repeats one card
  const cols = Array.from({ length: want }, (_, c) => {
    const list = items.filter((_, i) => i % want === c);
    for (let k = 1; list.length < Math.min(2, items.length); k++) {
      const extra = items[(c + k * want + 1) % items.length]!;
      if (!list.includes(extra)) list.push(extra);
    }
    return list;
  });
  // each half of a column must be taller than the window, or the loop would show a gap
  const half = (list: Testimonial[]) => Array.from({ length: Math.max(2, Math.ceil(4 / list.length)) }).flatMap(() => list);
  const durations = ['46s', '58s', '52s'];
  const google = items.some(t => t.place === 'Google review');
  return (
    <section aria-labelledby="kind-h" className="overflow-hidden bg-surf py-20 md:py-32">
      <div className="page-pad grid gap-4 md:max-w-[640px] md:text-center md:mx-auto">
        <p className="mono">Kind words</p>
        <h2 id="kind-h" className="font-display text-[34px] font-medium leading-[1.02] tracking-[-0.045em] md:text-[52px]">What customers say</h2>
        {google && <p className="text-[15px] text-muted">Rated {GOOGLE_RATING.score} from {GOOGLE_RATING.count} reviews on Google.</p>}
      </div>
      <div className="page-pad mt-10 grid gap-5 md:mt-14 md:mx-auto md:max-w-[1120px] md:grid-cols-[repeat(var(--n),minmax(0,1fr))]" style={{ ['--n' as string]: cols.length }}>
        {cols.map((list, c) => {
          const base = half(list);
          return (
            <div key={c} className={`mqv-wrap ${c > 0 ? 'hidden md:block' : ''}`}>
              <div className={`mqv ${c % 2 ? 'rev' : ''}`} style={{ ['--t' as string]: durations[c % 3], animationDelay: `-${[0, 21, 37][c % 3]}s` }}>
                {[false, true].map(copy => (
                  <div key={String(copy)} className="grid gap-5 pb-5" aria-hidden={copy || undefined}>
                    {base.map((t, i) => <Card key={`${t.name}-${i}`} t={t} />)}
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
