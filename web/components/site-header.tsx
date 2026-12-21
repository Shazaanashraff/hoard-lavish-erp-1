import { getCollections } from '@/lib/catalog';
import { HeaderShell } from './header-shell';

export async function SiteHeader() {
  const collections = (await getCollections()).filter(c => c.showInMenu && c.productIds.length > 0);
  return <HeaderShell collections={collections.map(c => ({ href: `/collections/${c.slug}`, label: c.title, count: c.productIds.length, note: c.description }))} />;
}
