/**
 * Where a visit came from (docs/ecommerce/03-ARCHITECTURE.md §5). Pure: the same rules run in
 * the browser tracker, on the order, and in unit tests.
 *
 * Ads use: utm_source=meta&utm_medium=paid_social&utm_campaign={{campaign.name}}
 *          &utm_content={{ad.name}}&hl_ad={{ad.id}}
 */
export interface Touch {
  source: string;   // meta_ads, instagram, facebook, tiktok, google, google_ads, whatsapp, sms, email, direct, referral, ...
  medium: string;   // paid_social, organic_social, organic_search, cpc, referral, sms, none, ...
  campaign: string;
  content: string;
  adId: string;
  referrer: string;
  landingPath: string;
  at: string;       // ISO time
}

const SOCIAL_HOSTS: Array<[RegExp, string]> = [
  [/(^|\.)instagram\.com$/, 'instagram'],
  [/(^|\.)(facebook\.com|fb\.com|fb\.me|m\.facebook\.com|l\.facebook\.com|lm\.facebook\.com)$/, 'facebook'],
  [/(^|\.)tiktok\.com$/, 'tiktok'],
  [/(^|\.)(whatsapp\.com|wa\.me)$/, 'whatsapp'],
  [/(^|\.)(youtube\.com|youtu\.be)$/, 'youtube'],
];
const SEARCH_HOSTS: Array<[RegExp, string]> = [
  [/(^|\.)google\.[a-z.]+$/, 'google'],
  [/(^|\.)bing\.com$/, 'bing'],
  [/(^|\.)duckduckgo\.com$/, 'duckduckgo'],
  [/(^|\.)yahoo\.com$/, 'yahoo'],
];

function host(url: string): string {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return '';
  }
}

export function classifyTouch(pageUrl: string, referrer: string, now = new Date()): Touch {
  let params = new URLSearchParams();
  let landingPath = '/';
  try {
    const u = new URL(pageUrl);
    params = u.searchParams;
    landingPath = u.pathname;
  } catch {
    /* keep defaults */
  }
  const get = (k: string) => (params.get(k) ?? '').trim().slice(0, 160);
  const utmSource = get('utm_source').toLowerCase();
  const utmMedium = get('utm_medium').toLowerCase();
  const base = {
    campaign: get('utm_campaign'),
    content: get('utm_content'),
    adId: get('hl_ad') || get('ad_id'),
    referrer: referrer.slice(0, 300),
    landingPath,
    at: now.toISOString(),
  };

  const paid = /^(paid|cpc|ppc|paid_social|paidsocial|ads?)$/.test(utmMedium);
  if (utmSource) {
    if (['meta', 'facebook', 'fb', 'instagram', 'ig'].includes(utmSource) && (paid || base.adId)) {
      return { ...base, source: 'meta_ads', medium: 'paid_social' };
    }
    if (utmSource === 'google' && paid) return { ...base, source: 'google_ads', medium: 'cpc' };
    return { ...base, source: utmSource, medium: utmMedium || 'referral' };
  }
  if (params.get('fbclid')) {
    // Meta adds fbclid to ad clicks AND organic link clicks; without UTMs we can't tell which.
    const h = host(referrer);
    const src = /instagram/.test(h) ? 'instagram' : 'facebook';
    return { ...base, source: src, medium: 'social_unknown' };
  }
  if (params.get('gclid')) return { ...base, source: 'google_ads', medium: 'cpc' };

  const h = host(referrer);
  if (!h) return { ...base, source: 'direct', medium: 'none' };
  for (const [re, name] of SEARCH_HOSTS) if (re.test(h)) return { ...base, source: name, medium: 'organic_search' };
  for (const [re, name] of SOCIAL_HOSTS) if (re.test(h)) return { ...base, source: name, medium: 'organic_social' };
  return { ...base, source: 'referral', medium: 'referral', campaign: base.campaign || h };
}

/**
 * Attribution rule (decision M6): last non-direct touch within 7 days wins; a direct visit
 * never overwrites an earlier campaign. First touch is kept separately.
 */
export function chooseLastTouch(previous: Touch | null, current: Touch, windowDays = 7): Touch {
  if (!previous) return current;
  if (current.source !== 'direct') return current;
  const age = new Date(current.at).getTime() - new Date(previous.at).getTime();
  return age <= windowDays * 86400_000 ? previous : current;
}
