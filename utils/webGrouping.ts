/**
 * Client copy of the database's fn_web_group_key (supabase/migrations/025_web_store.sql), used
 * to preview how POS products will group into website products before they are published.
 * Keep the two in step; tests/webGrouping.test.ts pins the shared examples.
 */
const SIZE_TOKEN = /^(XXS|XS|S|M|L|XL|XXL|XXXL|2XL|3XL|4XL|\d{2})$/;

export function webGroupKey(name: string, size?: string): string {
  let v = (name ?? '').trim();
  const sz = (size ?? '').trim().toUpperCase();
  if (v.includes('—')) {
    v = v.split('—')[0];
  } else {
    const m = v.match(/-\s*([^-]+)\s*$/);
    const tail = m ? m[1].trim().toUpperCase() : null;
    if (tail !== null && ((sz && (tail === sz || tail.endsWith(` ${sz}`))) || SIZE_TOKEN.test(tail))) {
      v = v.replace(/-\s*[^-]+\s*$/, '');
    } else if (sz && v.toUpperCase().endsWith(` ${sz}`)) {
      v = v.slice(0, v.length - sz.length);
    }
  }
  return v.trim().replace(/\s+/g, ' ').toUpperCase();
}
