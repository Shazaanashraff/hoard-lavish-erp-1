import Link from 'next/link';
import { getSettings } from '@/lib/catalog';
import { Icon } from './icons';
import { NewsletterForm } from './newsletter-form';

const col = 'grid content-start gap-1 md:gap-2';
const head = 'mb-1 text-sm text-cream/50 md:mb-1.5';
const a = 'text-[15px] leading-6 text-cream transition-opacity hover:opacity-70';

export async function SiteFooter() {
  const s = await getSettings();
  const wa = s.whatsappNumber.replace(/\D/g, '');
  return (
    <footer className="overflow-hidden bg-ink text-cream">
      <div className="grid gap-8 px-5 pb-6 pt-10 md:gap-16 md:px-12 md:pb-7 md:pt-[88px]">
        <div className="grid gap-8 md:min-h-[430px] md:grid-cols-[1.5fr_1fr_1fr_1fr] md:content-start md:gap-10 md:pr-[min(26vw,380px)]">
          <div className="max-w-[420px]">
            <p className="font-display text-[24px] font-medium leading-[1.15] tracking-[-0.03em] md:text-[32px]">New drops, once or twice a month.</p>
            <NewsletterForm />
          </div>
          <div className="grid grid-cols-2 gap-5 md:contents">
            <nav aria-label="Shop" className={col}>
              <p className={head}>Shop</p>
              <Link href="/collections" className={a}>Shop all</Link>
              <Link href="/offers" className={a}>Offers</Link>
              <Link href="/gift-cards" className={a}>Gift cards</Link>
              <Link href="/wishlist" className={a}>Wishlist</Link>
            </nav>
            <nav aria-label="Help" className={col}>
              <p className={head}>Help</p>
              <Link href="/track" className={a}>Track an order</Link>
              <Link href="/size-guide" className={a}>Sizes</Link>
              <Link href="/pages/shipping" className={a}>Delivery</Link>
              <Link href="/pages/returns" className={a}>Returns<span className="max-md:hidden"> and exchanges</span></Link>
              <Link href="/pages/contact" className={a}>Contact</Link>
            </nav>
          </div>
          {/* On phones "Visit" is one short row of links (with the model beside it), which keeps the footer low. */}
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 md:grid md:content-start md:gap-2">
            <p className={`${head} max-md:sr-only`}>Visit</p>
            <Link href="/pages/about" className={a}>About us</Link>
            <Link href="/pages/privacy" className={a}>Privacy</Link>
            <Link href="/pages/terms" className={a}>Terms</Link>
            {s.supportPhone && <a href={`tel:${s.supportPhone}`} className={a}>{s.supportPhone}</a>}
            {wa && (
              <a href={`https://wa.me/${wa}`} rel="noopener" className="press inline-flex h-11 w-fit max-md:basis-auto md:mt-2.5 md:h-12 items-center gap-2.5 rounded-full border border-cream/40 px-[18px] text-[15px]">
                <Icon name="chat" size={18} />WhatsApp us
              </a>
            )}
          </div>
        </div>
        <div className="relative">
          <div aria-hidden className="font-display -mx-1 whitespace-nowrap text-[17vw] font-medium leading-[0.8] tracking-[-0.055em] md:-mx-2.5 md:text-[16.4vw]">
            Hoard Lavish
          </div>
          {/* the model sits in front of the wordmark (cut out, so the letters show around him). Absolute: it adds no height to the footer. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/models/footer-stool.webp" alt="" width={768} height={1376} loading="lazy" decoding="async"
            className="pointer-events-none absolute bottom-[-3vw] right-[2vw] h-[190px] w-auto md:bottom-[-1.6vw] md:right-[3vw] md:h-[min(40vw,560px)]" />
        </div>
        <div className="flex flex-wrap justify-between gap-x-6 gap-y-2 text-[13px] leading-[18px] text-cream/55">
          <span>Island-wide delivery across Sri Lanka</span>
          <span>© Hoard Lavish · Sri Lanka</span>
        </div>
      </div>
    </footer>
  );
}
