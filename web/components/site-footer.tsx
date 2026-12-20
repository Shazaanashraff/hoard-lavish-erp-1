import Link from 'next/link';
import { getSettings } from '@/lib/catalog';
import { NewsletterForm } from './newsletter-form';

export async function SiteFooter() {
  const s = await getSettings();
  const wa = s.whatsappNumber.replace(/\D/g, '');
  return (
    <footer className="mt-16 border-t border-neutral-200 bg-neutral-50 text-sm text-neutral-600">
      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-10 md:grid-cols-4">
        <div className="md:col-span-1">
          <p className="font-semibold tracking-[0.2em] text-neutral-900">HOARD LAVISH</p>
          <p className="mt-2">Menswear, made to be worn. Island-wide delivery across Sri Lanka.</p>
        </div>
        <nav aria-label="Help" className="flex flex-col gap-2">
          <p className="font-medium text-neutral-900">Help</p>
          <Link href="/track" className="hover:underline">Track an order</Link>
          <Link href="/size-guide" className="hover:underline">Size guide</Link>
          <Link href="/pages/shipping" className="hover:underline">Shipping</Link>
          <Link href="/pages/returns" className="hover:underline">Returns &amp; exchanges</Link>
          <Link href="/gift-cards" className="hover:underline">Gift cards</Link>
          <Link href="/wishlist" className="hover:underline">Wishlist</Link>
        </nav>
        <nav aria-label="Company" className="flex flex-col gap-2">
          <p className="font-medium text-neutral-900">Company</p>
          <Link href="/pages/about" className="hover:underline">About us</Link>
          <Link href="/pages/contact" className="hover:underline">Contact</Link>
          <Link href="/pages/privacy" className="hover:underline">Privacy</Link>
          <Link href="/pages/terms" className="hover:underline">Terms</Link>
          {wa && <a href={`https://wa.me/${wa}`} className="hover:underline" rel="noopener">WhatsApp us</a>}
          {s.supportPhone && <a href={`tel:${s.supportPhone}`} className="hover:underline">{s.supportPhone}</a>}
        </nav>
        <NewsletterForm />
      </div>
      <div className="border-t border-neutral-200 py-4 text-center text-xs text-neutral-500">© Hoard Lavish</div>
    </footer>
  );
}
