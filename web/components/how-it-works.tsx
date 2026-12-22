import { Garment } from './garment';
import { Icon } from './icons';
import { HowVideo, type HowVideoSource } from './how-video';

const STEPS = [
  { t: 'Choose', d: 'Pick pieces or a whole outfit, then your sizes.', icon: 'shirt' },
  { t: 'Check out', d: 'Add your details and pay online.', icon: 'check' },
  { t: 'Delivery or pick-up', d: 'Island-wide delivery, or collect from the store in Ethul Kotte. We text you when it is ready.', icon: 'store' },
  { t: 'Enjoy', d: 'Try it at home. If you have a question, we are a message away.', icon: 'truck' },
] as const;

/**
 * "How buying works". The video slot plays a short motion video in two cuts, `video.desktop` on computers and `video.phone`
 * on phones: by default the 15 second offer purchase walkthroughs in public/how, made from real store screens (re-render
 * them with docs/website/how-video/render.py). With no video it falls back to a small animation of the four steps, drawn
 * in code, so the slot is never empty.
 */
export function HowItWorks({ video }: { video?: { desktop: HowVideoSource; phone: HowVideoSource } | null }) {
  return (
    <section aria-labelledby="how-h" className="page-pad grid gap-10 pb-24 md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] md:items-center md:gap-16 md:pb-40">
      <div className="grid gap-8">
        <div className="grid gap-4">
          <p className="mono">How buying works</p>
          <h2 id="how-h" className="font-display text-[34px] font-medium leading-[1.02] tracking-[-0.045em] md:text-[52px]">Four easy steps</h2>
        </div>
        <ol className="grid">
          {STEPS.map((s, i) => (
            <li key={s.t} className="grid grid-cols-[34px_1fr] gap-3 border-t border-line2 py-4 last:border-b md:grid-cols-[44px_1fr] md:py-5">
              <span className="mono pt-1 tabular-nums text-muted">{String(i + 1).padStart(2, '0')}</span>
              <span className="grid gap-1">
                <span className="text-[17px] font-medium leading-6">{s.t}</span>
                <span className="text-[15px] leading-6 text-muted">{s.d}</span>
              </span>
            </li>
          ))}
        </ol>
      </div>

      <div className={`relative overflow-hidden bg-dark text-cream md:aspect-[16/11] ${video ? 'aspect-[4/5]' : 'aspect-[4/3]'}`}>
        {video ? (
          <HowVideo desktop={video.desktop} phone={video.phone}
            label="How to buy with an offer: open Offers, pick a shirt, choose a size and add it, see the offer come off in your bag, then check out" />
        ) : (
          <>
            <div aria-hidden className="absolute inset-0 bg-[radial-gradient(120%_90%_at_60%_35%,#3A352F_0%,#26231F_55%,#171513_100%)]" />
            {STEPS.map((s, i) => (
              <div key={s.t} aria-hidden {...(i === 0 ? { 'data-first': '' } : {})} className="how-step absolute inset-0 grid place-items-center content-center gap-6" style={{ animationDelay: `${i * 3}s` }}>
                <div className="grid h-24 w-24 place-items-center rounded-full border border-cream/30 md:h-32 md:w-32">
                  {s.icon === 'shirt' ? <div className="h-14 w-14 md:h-20 md:w-20"><Garment title="shirt" dark size="100%" /></div> : <Icon name={s.icon === 'check' ? 'arrow' : s.icon} size={44} stroke={1.2} />}
                </div>
                <p className="font-display text-[26px] font-medium tracking-[-0.04em] md:text-[40px]">{s.t}</p>
              </div>
            ))}
            <div aria-hidden className="absolute inset-x-5 bottom-5 flex gap-1.5 md:inset-x-8 md:bottom-8">
              {STEPS.map((s, i) => <span key={s.t} className="how-bar h-px flex-1 bg-cream/25" style={{ animationDelay: `${i * 3}s` }} />)}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
