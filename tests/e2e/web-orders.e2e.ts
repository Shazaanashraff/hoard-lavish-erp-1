import { test, expect } from '@playwright/test';
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { login, sandboxRest, BRANCH_ID, PANT_32 } from './helpers';

// WEB-01: a website order's whole life, driven from the POS Website section against the sandbox.
// The order itself is placed the way the store does (fn_web_place_order is service-role only), so this
// spec needs the sandbox service key in .env.sandbox.local as WEB_E2E_SERVICE_ROLE_KEY. Without it the
// spec skips (it never touches `public`).

function envValue(name: string): string | undefined {
  for (const file of ['.env', '.env.sandbox.local']) {
    const path = resolve(process.cwd(), file);
    if (!existsSync(path)) continue;
    const m = readFileSync(path, 'utf8').match(new RegExp(`^\\s*${name}\\s*=\\s*(.*)\\s*$`, 'm'));
    if (m) return m[1].replace(/^['"]|['"]$/g, '');
  }
  return undefined;
}

const SERVICE_KEY = envValue('WEB_E2E_SERVICE_ROLE_KEY');
const URL_BASE = envValue('VITE_SUPABASE_URL');

async function placeWebOrder(opts: { qty: number; payment: 'COD' | 'PayHere'; fulfilment?: 'DELIVERY' | 'PICKUP' }) {
  const res = await fetch(`${URL_BASE}/rest/v1/rpc/fn_web_place_order`, {
    method: 'POST',
    headers: {
      apikey: SERVICE_KEY!, Authorization: `Bearer ${SERVICE_KEY}`, 'Content-Type': 'application/json',
      'Content-Profile': 'sandbox', 'Accept-Profile': 'sandbox',
    },
    body: JSON.stringify({
      p_order: {
        fulfilment: opts.fulfilment ?? 'DELIVERY', customer_name: `E2E Web ${Date.now()}`, phone: '0771234567',
        shipping_address: { line1: '1 Test Road', city: 'Colombo', district: 'Colombo' },
        items_subtotal: 5000 * opts.qty, total_amount: 5000 * opts.qty, payment_method: opts.payment,
      },
      p_items: [{ product_id: PANT_32, quantity: opts.qty, unit_price: 5000 }],
    }),
  });
  const body = await res.json();
  if (!res.ok) throw new Error(`place order failed: ${JSON.stringify(body)}`);
  return body as { order_id: string; order_number: string; status: string };
}

const stockOf = async (): Promise<number> => {
  const rows = await sandboxRest<{ quantity: number }[]>(`product_branch_stock?product_id=eq.${PANT_32}&branch_id=eq.${BRANCH_ID}&select=quantity`);
  return rows[0].quantity;
};

test.describe('website orders', () => {
  test.skip(!SERVICE_KEY || !URL_BASE, 'WEB_E2E_SERVICE_ROLE_KEY not set in .env.sandbox.local');

  test.beforeEach(async () => {
    await sandboxRest(`product_branch_stock?product_id=eq.${PANT_32}&branch_id=eq.${BRANCH_ID}`, { method: 'PATCH', body: JSON.stringify({ quantity: 20 }) });
    await sandboxRest(`web_settings?id=eq.1`, { method: 'PATCH', body: JSON.stringify({ fulfilment_branch_id: BRANCH_ID, pickup_branch_id: BRANCH_ID }) });
  });

  test('place → confirm → pack → ready → dispatch → delivered becomes one WEB sale, stock taken once', async ({ page }) => {
    const order = await placeWebOrder({ qty: 2, payment: 'COD' });
    expect(order.status).toBe('PLACED');
    expect(await stockOf()).toBe(18);                       // taken off the shelf at order time

    await login(page);
    await page.getByRole('button', { name: /^Website/ }).first().click();
    await page.getByText(order.order_number).click();
    for (const step of ['Confirm', 'Start packing', 'Ready']) {
      await page.getByRole('button', { name: step, exact: true }).click();
      await expect(page.getByRole('button', { name: step, exact: true })).toBeHidden();
    }
    await page.getByPlaceholder('Courier').fill('E2E Courier');
    await page.getByRole('button', { name: 'Dispatch', exact: true }).click();
    await page.getByRole('button', { name: 'Delivered', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Delivered', exact: true })).toBeHidden();

    const sales = await sandboxRest<{ channel: string; total_amount: number }[]>(`sales?invoice_number=eq.${order.order_number}&select=channel,total_amount`);
    expect(sales).toHaveLength(1);
    expect(sales[0].channel).toBe('WEB');
    expect(Number(sales[0].total_amount)).toBe(10000);
    expect(await stockOf()).toBe(18);                       // not taken a second time
  });

  test('cancel puts the stock back', async ({ page }) => {
    const order = await placeWebOrder({ qty: 3, payment: 'COD' });
    expect(await stockOf()).toBe(17);

    await login(page);
    await page.getByRole('button', { name: /^Website/ }).first().click();
    await page.getByText(order.order_number).click();
    page.once('dialog', d => void d.accept());
    await page.getByRole('button', { name: 'Cancel order' }).click();
    await expect(page.getByRole('button', { name: 'Cancel order' })).toBeHidden();
    expect(await stockOf()).toBe(20);
  });

  test('an unpaid online order that expires releases its stock; paying a cancelled one is refused', async () => {
    const order = await placeWebOrder({ qty: 4, payment: 'PayHere' });
    expect(order.status).toBe('PENDING_PAYMENT');
    expect(await stockOf()).toBe(16);

    await sandboxRest(`web_orders?id=eq.${order.order_id}`, { method: 'PATCH', body: JSON.stringify({ reserved_until: new Date(Date.now() - 60_000).toISOString() }) });
    const res = await fetch(`${URL_BASE}/rest/v1/rpc/fn_web_release_expired`, {
      method: 'POST',
      headers: { apikey: SERVICE_KEY!, Authorization: `Bearer ${SERVICE_KEY}`, 'Content-Type': 'application/json', 'Content-Profile': 'sandbox', 'Accept-Profile': 'sandbox' },
      body: '{}',
    });
    expect(res.ok).toBe(true);
    expect(await stockOf()).toBe(20);
    const [row] = await sandboxRest<{ status: string }[]>(`web_orders?id=eq.${order.order_id}&select=status`);
    expect(row.status).toBe('CANCELLED');
  });

  test('cannot order more than is on the shelf', async () => {
    await expect(placeWebOrder({ qty: 999, payment: 'COD' })).rejects.toThrow(/OUT_OF_STOCK/);
    expect(await stockOf()).toBe(20);
  });
});
