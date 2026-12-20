'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { BagLink } from './bag-link';
import { Icon } from './icons';
import { Logo } from './logo';

type NavLink = { href: string; label: string };

/**
 * On Home the header sits over the hero video in cream; once you scroll past the hero it turns solid.
 * Everywhere else it is a plain cream bar. Phones get Search, Bag and a Menu that opens a full-screen list.
 */
export function HeaderShell({ collections }: { collections: NavLink[] }) {
  const path = usePathname();
  const home = path === '/';
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!home) return;
    const on = () => setScrolled(window.scrollY > window.innerHeight * 0.82);
    on();
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, [home]);

  useEffect(() => { setOpen(false); }, [path]);
  useEffect(() => {
    document.documentElement.style.overflow = open ? 'hidden' : '';
    return () => { document.documentElement.style.overflow = ''; };
  }, [open]);

  const over = home && !scrolled && !open;
  const nav: NavLink[] = [{ href: '/collections', label: 'Shop' }, ...collections, { href: '/offers', label: 'Offers' }, { href: '/gift-cards', label: 'Gift cards' }];
  const linkCls = (href: string) =>
    `py-2.5 text-[15px] leading-5 transition-opacity hover:opacity-70 ${path === href ? 'border-b border-current' : ''}`;

  return (
    <>
      <header
        className={`${home ? 'fixed' : 'sticky'} inset-x-0 top-0 z-40 transition-colors duration-300 ${over ? 'bg-transparent text-cream' : 'bg-cream/95 text-ink backdrop-blur'} ${!over && home ? 'border-b border-line' : ''}`}
      >
        <div className="flex h-16 items-center gap-1 pl-5 pr-2 md:grid md:h-[88px] md:grid-cols-[1fr_auto_1fr] md:px-12">
          <Link href="/" aria-label="Hoard Lavish home" className="mr-auto" data-logo>
            <Logo className="text-[14px] md:text-[16px]" />
          </Link>
          <nav aria-label="Shop" className="hidden items-center gap-10 md:flex">
            {nav.map(l => <Link key={l.href + l.label} href={l.href} className={linkCls(l.href)}>{l.label}</Link>)}
          </nav>
          <div className="hidden items-center justify-end gap-8 md:flex">
            <Link href="/search" className={linkCls('/search')}>Search</Link>
            <Link href="/account" className={linkCls('/account')}>Account</Link>
            <BagLink className={linkCls('/bag')} />
          </div>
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
            {nav.map(l => (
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
