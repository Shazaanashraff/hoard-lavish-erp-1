import { expect, type Page } from '@playwright/test';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/** Hard-coded on purpose: no test may ever read or write `public`. */
const SCHEMA = 'sandbox';

// Seed rows from supabase/sandbox/seed.sql + migration 001.
export const BRANCH_ID = 'b0000000-0000-0000-0000-000000000001';
export const ADMIN_PIN = '1234';
export const PANT_32 = 'cc000000-0000-0000-0000-000000000032';
export const PANT_34 = 'cc000000-0000-0000-0000-000000000034';
export const BELT = 'cc000000-0000-0000-0000-0000000000be';

function readEnv(): Record<string, string> {
  const env: Record<string, string> = {};
  // .env.sandbox.local (git-ignored) holds the sandbox test device's login.
  for (const file of ['.env', '.env.sandbox.local']) {
    const path = resolve(process.cwd(), file);
    if (!existsSync(path)) continue;
    for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (m) env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
    }
  }
  return env;
}

const env = readEnv();
const BASE = env.VITE_SUPABASE_URL;
const KEY = env.VITE_SUPABASE_ANON_KEY;

// Since migration 024 the public key alone gets nothing; the tests sign in as
// the sandbox test device, like the app does (docs/security/device-login.md).
let deviceToken: Promise<string> | null = null;
function getDeviceToken(): Promise<string> {
  deviceToken ??= (async () => {
    const email = env.VITE_SANDBOX_DEVICE_EMAIL;
    const password = env.VITE_SANDBOX_DEVICE_PASSWORD;
    if (!email || !password) {
      throw new Error('Set VITE_SANDBOX_DEVICE_EMAIL and VITE_SANDBOX_DEVICE_PASSWORD in .env.sandbox.local (docs/security/device-login.md).');
    }
    const res = await fetch(`${BASE}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: { apikey: KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    const body = await res.json();
    if (!res.ok || !body.access_token) throw new Error(`sandbox device sign-in failed → ${res.status}`);
    return body.access_token as string;
  })();
  return deviceToken;
}

/** PostgREST call pinned to the sandbox schema (Accept-/Content-Profile). */
export async function sandboxRest<T = unknown>(path: string, init: RequestInit = {}): Promise<T> {
  const token = await getDeviceToken();
  const res = await fetch(`${BASE}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: KEY,
      Authorization: `Bearer ${token}`,
      'Accept-Profile': SCHEMA,
      'Content-Profile': SCHEMA,
      'Content-Type': 'application/json',
      Prefer: 'return=representation',
      ...(init.headers ?? {}),
    },
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`sandbox ${init.method ?? 'GET'} ${path} → ${res.status}: ${text}`);
  return (text ? JSON.parse(text) : null) as T;
}

/** Put the seed stock back and retire offers left by earlier runs. */
export async function resetOfferFixtures(): Promise<void> {
  await sandboxRest(`product_branch_stock?product_id=in.(${PANT_32},${PANT_34},${BELT})&branch_id=eq.${BRANCH_ID}`, {
    method: 'PATCH',
    body: JSON.stringify({ quantity: 20 }),
  });
  await sandboxRest(`offers?name=like.E2E*&deleted_at=is.null`, {
    method: 'PATCH',
    body: JSON.stringify({ deleted_at: new Date().toISOString(), updated_at: new Date().toISOString() }),
  });
}

export const todayLocal = (): string => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export async function login(page: Page): Promise<void> {
  await page.goto('/');
  await expect(page.getByText(/terminal access/i)).toBeVisible();
  await page.keyboard.type(ADMIN_PIN, { delay: 80 });
  await expect(page.getByTestId('sandbox-banner')).toBeVisible({ timeout: 30_000 });
}

export async function openView(page: Page, label: 'Point of Sale' | 'Settings' | 'Dashboard' | 'Sales History'): Promise<void> {
  await page.getByRole('button', { name: label, exact: true }).first().click();
}

/** Type a SKU/barcode into the POS scan box and submit, like a USB scanner. */
export async function scan(page: Page, code: string): Promise<void> {
  const box = page.getByPlaceholder('Scan Barcode / SKU');
  await box.fill(code);
  await box.press('Enter');
}

/**
 * Press Complete Sale and return the invoice number plus the receipt's text.
 * A branch with a thermal printer "prints" in the browser by opening the receipt
 * in a popup (no invoice modal); otherwise the Payment Successful modal opens.
 */
export async function completeSaleAndGetInvoice(page: Page): Promise<{ invoice: string; receipt: string }> {
  const popupPromise = page.waitForEvent('popup', { timeout: 8_000 }).catch(() => null);
  await page.getByRole('button', { name: 'Complete Sale' }).click();
  const popup = await popupPromise;
  let invoice = '';
  let receipt = '';
  if (popup) {
    await popup.waitForLoadState();
    receipt = (await popup.locator('body').innerText()).replace(/\s+/g, ' ');
    invoice = receipt.match(/INV-[\w-]+/)?.[0] ?? '';
    await popup.close();
  } else {
    await expect(page.getByRole('heading', { name: 'Payment Successful' })).toBeVisible();
    const invoiceText = await page.getByText(/^Invoice #/).first().textContent();
    invoice = invoiceText?.replace('Invoice #', '').trim() ?? '';
    receipt = (await page.locator('#invoice-preview').innerText()).replace(/\s+/g, ' ');
    await page.getByRole('button', { name: 'Close invoice' }).click();
  }
  expect(invoice).toMatch(/^INV-/);
  return { invoice, receipt };
}

/** Sales are written through the RPC in the background — poll until the row lands. */
export async function waitForSale(invoice: string): Promise<any> {
  let row: any = null;
  await expect.poll(async () => {
    const rows = await sandboxRest<any[]>(`sales?invoice_number=eq.${invoice}&select=*,sale_items(*)`);
    row = rows[0] ?? null;
    return !!row;
  }, { timeout: 20_000 }).toBe(true);
  return row;
}

/** Settings → Offers → Create offer, as the admin does it (Buy X Get Y on one product group). */
export async function createBuyXGetYViaUI(
  page: Page,
  opts: { name: string; buy: number; get: number; search: string; group: string },
): Promise<void> {
  await openView(page, 'Settings');
  await page.getByRole('button', { name: 'Offers', exact: true }).first().click();
  await page.getByRole('button', { name: 'Create offer' }).click();
  await page.getByPlaceholder('Denim BOGO').fill(opts.name);
  await page.getByLabel('Buy', { exact: true }).fill(String(opts.buy));
  await page.getByLabel('Get', { exact: true }).fill(String(opts.get));
  await page.getByPlaceholder('Search name, SKU or barcode').first().fill(opts.search);
  await page.getByLabel(`Select all variants of ${opts.group}`).first().check();
  await page.getByRole('button', { name: 'Save offer' }).click();
  await expect(page.getByText(opts.name, { exact: true })).toBeVisible();
}

/** Insert an offer straight into the sandbox (fast setup when the form isn't under test). */
export async function insertOffer(row: Record<string, unknown>): Promise<void> {
  const now = new Date().toISOString();
  await sandboxRest('offers', {
    method: 'POST',
    body: JSON.stringify({ start_date: todayLocal(), end_date: todayLocal(), created_at: now, updated_at: now, ...row }),
  });
}

/** The checkout offer card for `name` (innermost div holding the name and its buttons). */
export const offerCard = (page: Page, name: string) =>
  page.locator('div').filter({ hasText: name }).filter({ has: page.getByRole('button', { name: /^(Apply|Remove)$/ }) }).last();

/** en-US money as the app prints it: "LKR 15,000.00". */
export const lkr = (n: number) => `LKR ${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
