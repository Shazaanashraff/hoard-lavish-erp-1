/**
 * The endless strip under the hero: the brand names, ink background, small spaced capitals. The names come from the POS
 * (see home-extras-core.ts); until the owner adds more it is just "Hoard Lavish". Decorative, so hidden from screen readers.
 */
export function BrandStrip({ brands }: { brands: string[] }) {
  // One run must be wider than a big screen, or the loop would show a gap: repeat a short list until there are 8 names.
  const names = Array.from({ length: Math.max(1, Math.ceil(8 / brands.length)) }).flatMap(() => brands);
  const run = (
    <div className="flex items-center">
      {names.map((b, i) => (
        <span key={i} className="flex items-center whitespace-nowrap font-display text-[13px] font-medium uppercase leading-none tracking-[0.34em] text-cream md:text-[15px]">
          {b}<span aria-hidden className="mx-8 inline-block h-1 w-1 rounded-full bg-goldl md:mx-14" />
        </span>
      ))}
    </div>
  );
  return (
    <div aria-hidden className="mqw bg-ink py-4 [-webkit-mask-image:none] [mask-image:none] md:py-5">
      <div className="mq [--t:70s]">{run}{run}</div>
    </div>
  );
}
