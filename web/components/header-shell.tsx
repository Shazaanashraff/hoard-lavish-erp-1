'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { BagLink } from './bag-link';
import { REVEAL_HEADER } from './bag-motion';
import { Icon } from './icons';
import { Logo } from './logo';

type NavLink = { href: string; label: string };
type Category = NavLink & { count: number; note: string };

/**
 * On Home the header sits over the hero video in cream; once you scroll past the hero it turns solid.
 * Everywhere else it is a plain cream bar. It slides away while you scroll down and returns the moment you scroll up.
 * Hovering (or focusing) Shop opens a bubble of the categories, each linking to its product list.
 * Phones get Search, Bag and a Menu that opens a full-screen list.
 */
export function HeaderShell({ collections }: { collections: Category[] }) {
  const path = usePathname();
  const home = path === '/';
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const [away, setAway] = useState(false);
  const [shop, setShop] = useState(false);
  const leave = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let last = window.scrollY;
    const on = () => {
      const y = window.scrollY;
      if (home) setScrolled(y > window.innerHeight * 0.82);
      const d = y - last;
      if (y < 96) { setAway(false); last = y; return; }
      if (Math.abs(d) < 8) return;   // ignore jitter
      setAway(d > 0);
      last = y;
    };
    on();
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, [home]);

  useEffect(() => { setOpen(false); setShop(false); }, [path]);
  useEffect(() => {
    document.documentElement.style.overflow = open ? 'hidden' : '';
    return () => { document.documentElement.style.overflow = ''; };
  }, [open]);
  useEffect(() => { if (away) setShop(false); }, [away]);
  // adding to the bag brings the header back so the item has somewhere to land
  useEffect(() => {
    const reveal = () => setAway(false);
    window.addEventListener(REVEAL_HEADER, reveal);
    return () => window.removeEventListener(REVEAL_HEADER, reveal);
  }, []);

  const over = home && !scrolled && !open;
  const hidden = away && !open;
  const mobileNav: NavLink[] = [{ href: '/collections', label: 'Products' }, ...collections, { href: '/offers', label: 'Offers' }, { href: '/gift-cards', label: 'Gift cards' }];
  const linkCls = (href: string) =>
    `py-2.5 text-[15px] leading-5 transition-opacity hover:opacity-70 ${path === href ? 'border-b border-current' : ''}`;
  const showShop = () => { if (leave.current) clearTimeout(leave.current); setShop(true); };
  const hideShop = () => { if (leave.current) clearTimeout(leave.current); leave.current = setTimeout(() => setShop(false), 220); };

  return (
    <>
      <header
        onFocusCapture={() => setAway(false)}
        className={`${home ? 'fixed' : 'sticky'} inset-x-0 top-0 z-40 transition-[transform,background-color,color] duration-[380ms] ease-[cubic-bezier(.22,1,.36,1)] ${hidden ? '-translate-y-full' : 'translate-y-0'} ${over && !shop ? 'bg-transparent text-cream' : 'bg-cream/95 text-ink backdrop-blur'} ${!over && home ? 'border-b border-line' : ''}`}
      >
        <div className="flex h-16 items-center gap-1 pl-5 pr-2 md:h-[88px] md:justify-between md:px-12">
          <Link href="/" aria-label="Hoard Lavish home" className="mr-auto" data-logo>
            <Logo className="text-[14px] md:text-[16px]" />
          </Link>
          <nav aria-label="Main" className="hidden items-center justify-end gap-10 md:flex">
            <div
              className="relative"
              onMouseEnter={showShop}
              onMouseLeave={hideShop}
              onFocus={showShop}
              onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) hideShop(); }}
              onKeyDown={e => { if (e.key === 'Escape') setShop(false); }}
            >
              <Link href="/collections" aria-haspopup="true" aria-expanded={shop} className={linkCls('/collections')}>Products</Link>
              {collections.length > 0 && (
                <div
                  className={`absolute left-1/2 top-full z-50 w-[340px] -translate-x-1/2 pt-3 will-change-[transform,opacity] ${shop ? 'visible opacity-100 [transition:opacity_.4s_cubic-bezier(.22,1,.36,1),transform_.5s_cubic-bezier(.22,1,.36,1),visibility_0s]' : 'pointer-events-none invisible opacity-0 [transition:opacity_.2s_ease,transform_.24s_ease,visibility_0s_linear_.24s]'}`}
                >
                  <div className={`relative origin-top rounded-[22px] border border-line bg-paper p-2 text-ink shadow-[0_18px_50px_-18px_rgba(20,16,10,0.35)] [transition:transform_.5s_cubic-bezier(.22,1,.36,1)] ${shop ? 'translate-y-0 scale-100' : '-translate-y-2 scale-[.96]'}`}>
                    <span aria-hidden className="absolute -top-[7px] left-1/2 h-3.5 w-3.5 -translate-x-1/2 rotate-45 border-l border-t border-line bg-paper" />
                    <p className="mono px-4 pb-1 pt-3 !text-muted">Shop by category</p>
                    <ul className="grid">
                      {collections.map((c, i) => (
                        <li key={c.href} style={{ transitionDelay: shop ? `${70 + i * 40}ms` : '0ms' }} className={`transition-[opacity,transform] duration-[420ms] ease-[cubic-bezier(.22,1,.36,1)] ${shop ? 'translate-y-0 opacity-100' : '-translate-y-1.5 opacity-0'}`}>
                          <Link href={c.href} tabIndex={shop ? 0 : -1} className="group flex items-center justify-between gap-4 rounded-2xl px-4 py-3 transition-colors hover:bg-cream">
                            <span className="grid">
                              <span className="text-[16px] font-medium leading-5">{c.label}</span>
                              {c.note && <span className="line-clamp-1 text-[13px] leading-[18px] text-muted">{c.note}</span>}
                            </span>
                            <span className="flex items-center gap-2 text-[13px] text-muted tabular-nums">{c.count}<span aria-hidden className="transition-transform group-hover:translate-x-0.5">→</span></span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                    <Link href="/collections" tabIndex={shop ? 0 : -1} className="mt-1 flex items-center justify-between rounded-2xl border-t border-line px-4 py-3 text-[14px] hover:bg-cream">
                      Shop everything<span aria-hidden>→</span>
                    </Link>
                  </div>
                </div>
              )}
            </div>
            <Link href="/search" className={linkCls('/search')}>Search</Link>
            <BagLink className={linkCls('/bag')} />
            <Link href="/account" className={linkCls('/account')}>Orders</Link>
          </nav>
          <div className="flex items-center md:hidden">
            <Link href="/search" aria-label="Search" className="grid h-11 w-11 place-items-center"><Icon name="search" size={20} stroke={1.6} /></Link>
            <BagLink className="px-2 py-3 text-[15px]" />
            <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open} aria-controls="mobile-menu" className="px-2 py-3 text-[15px]">
              {open ? 'Close' : 'Menu'}
            </button>
          </div>
        </div>
      </header>
      {open && (
        <div id="mobile-menu" className="fade-in fixed inset-0 z-30 overflow-y-auto bg-cream pt-16 md:hidden">
          <nav aria-label="Menu" className="flex flex-col px-5 pb-10 pt-6">
            {mobileNav.map(l => (
              <Link key={l.href + l.label} href={l.href} className="font-display border-b border-line py-4 text-[34px] font-medium leading-none tracking-[-0.04em]">{l.label}</Link>
            ))}
            <div className="mt-8 grid gap-3 text-[15px]">
              <Link href="/account">Account</Link>
              <Link href="/wishlist">Wishlist</Link>
              <Link href="/track">Track an order</Link>
              <Link href="/size-guide">Size guide</Link>
            </div>
          </nav>
        </div>
      )}
    </>
  );
}
