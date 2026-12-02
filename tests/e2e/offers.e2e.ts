import { test, expect, type Page } from '@playwright/test';
import {
  login, openView, scan, completeSaleAndGetInvoice, waitForSale, sandboxRest, resetOfferFixtures,
  todayLocal, PANT_34,
} from './helpers';

// docs/map/offers.md — every test runs against the `sandbox` schema only.

test.beforeEach(async () => {
  await resetOfferFixtures();
});

/** The checkout offer card for `name` (innermost div holding both the name and its buttons). */
const offerCard = (page: Page, name: string) =>
  page.locator('div').filter({ hasText: name }).filter({ has: page.getByRole('button', { name: /^(Apply|Remove)$/ }) }).last();

test('admin creates Buy 2 Get 3 in Settings; cashier applies it; sale keeps real cost and profit', async ({ page }) => {
  const name = `E2E B2G3 ${Date.now()}`;
  await login(page);

  // ── Settings → Offers → Create offer ──
  await openView(page, 'Settings');
  await page.getByRole('button', { name: 'Offers', exact: true }).first().click();
  await page.getByRole('button', { name: 'Create offer' }).click();
  await page.getByPlaceholder('Denim BOGO').fill(name);
  await page.getByLabel('Buy', { exact: true }).fill('2');
  await page.getByLabel('Get', { exact: true }).fill('3');
  await page.getByPlaceholder('Search name, SKU or barcode').first().fill('Slim Denim');
  await page.getByLabel('Select all variants of Slim Denim Pant').first().check();
  // Profit check: 5 × 5,000 pants (cost 1,500) for 10,000 → 2,000 each, profit 2,500.
  await expect(page.locator('p', { hasText: 'Customer pays LKR 10,000.00 for 5 items' })).toBeVisible();
  await expect(page.locator('p', { hasText: 'profit LKR 2,500.00' })).toBeVisible();
  await page.getByRole('button', { name: 'Save offer' }).click();
  await expect(page.getByText(name, { exact: true })).toBeVisible();

  // Saved to the sandbox with both variants.
  await expect.poll(async () => (await sandboxRest<any[]>(`offers?name=eq.${encodeURIComponent(name)}`))[0]?.product_ids?.length ?? 0).toBe(2);

  // ── POS: scan one pant → offer card, not applied yet ──
  await openView(page, 'Point of Sale');
  await expect(page.getByText('Slim Denim Pant — Blue / 32').first()).toBeVisible();
  await scan(page, 'PANT-32');
  const card = offerCard(page, name);
  await expect(card).toContainText('Add 1 more to qualify');
  await expect(card.getByRole('button', { name: 'Apply' })).toBeVisible();
  await expect(page.locator('span.text-3xl')).toHaveText('LKR 5,000.00'); // nothing discounted until Apply

  // Second pant, then Apply → 3 free pants are added.
  await page.getByTitle('Add one more').first().click();
  await card.getByRole('button', { name: 'Apply' }).click();
  await expect(card.getByRole('button', { name: 'Remove' })).toBeVisible();
  await expect(page.locator('span.text-3xl')).toHaveText('LKR 10,000.00');
  await expect(page.getByText(`Offers (${name})`)).toBeVisible();

  const { invoice, receipt } = await completeSaleAndGetInvoice(page);
  expect(receipt).toContain(`Offers (${name})`); // printed receipt shows the offer
  expect(receipt).toContain('10,000.00');

  // ── What the database recorded ──
  const sale = await waitForSale(invoice);
  expect(Number(sale.subtotal)).toBe(25000);
  expect(Number(sale.offer_discount)).toBe(15000);
  expect(Number(sale.total_amount)).toBe(10000);
  expect(Number(sale.total_cost)).toBe(7500); // free pants' cost counted
  expect(Number(sale.total_amount) - Number(sale.total_cost)).toBe(2500);
  expect(sale.applied_offers).toHaveLength(1);
  expect(sale.applied_offers[0]).toMatchObject({ name, discount: 15000, units: 5, freeUnits: 3 });
  expect(sale.sale_items).toHaveLength(1);
  expect(Number(sale.sale_items[0].quantity)).toBe(5);
  expect(Number(sale.sale_items[0].offer_discount)).toBe(15000);
  expect(sale.sale_items[0].size).toBe('32'); // variant snapshot restored by 021
});

test('returning 1 pant of a Buy 1 Get 1 bill refunds nothing (the kept pant goes back to full price)', async ({ page }) => {
  const name = `E2E BOGO ${Date.now()}`;
  const now = new Date().toISOString();
  await sandboxRest('offers', {
    method: 'POST',
    body: JSON.stringify({
      name, type: 'BUY_X_GET_Y', buy_qty: 1, get_qty: 1, discount_pct: 100,
      product_ids: [PANT_34], start_date: todayLocal(), end_date: todayLocal(),
      created_at: now, updated_at: now,
    }),
  });

  await login(page);
  await openView(page, 'Point of Sale');
  await expect(page.getByText('Slim Denim Pant — Blue / 34').first()).toBeVisible();
  await scan(page, 'PANT-34');
  const card = offerCard(page, name);
  await card.getByRole('button', { name: 'Apply' }).click(); // adds the free pant
  await expect(page.locator('span.text-3xl')).toHaveText('LKR 5,000.00');
  const { invoice } = await completeSaleAndGetInvoice(page);
  const sale = await waitForSale(invoice);
  expect(Number(sale.total_amount)).toBe(5000);

  // ── Exchange: return one of the two pants ──
  await page.getByRole('button', { name: 'Exchange', exact: true }).click();
  await page.getByPlaceholder('Search by invoice # or customer name...').first().fill(invoice);
  // Step 1 and "Option A: void" share one result list — the first match is Step 1.
  await page.getByRole('button', { name: new RegExp(invoice) }).first().click();
  await page.getByText(/Select items to return from/).waitFor();
  await page.locator('input[type="checkbox"]').first().check();

  await expect(page.getByText(/Offer re-priced: refund reduced by LKR 5,000\.00/)).toBeVisible();
  await expect(page.getByText('Customer Pays')).toBeVisible();
  await expect(page.locator('span.text-xl', { hasText: 'LKR 0.00' })).toBeVisible();

  await page.getByRole('button', { name: 'Complete Exchange' }).click();

  let exchange: any = null;
  await expect.poll(async () => {
    const rows = await sandboxRest<any[]>(`exchanges?original_invoice_number=eq.${invoice}&select=*,exchange_items(*)`);
    exchange = rows[0] ?? null;
    // The header and its lines are two separate inserts (docs/fixes/pos.md POS-01) — wait for both.
    return !!exchange?.exchange_items?.some((i: any) => i.item_type === 'RETURN');
  }, { timeout: 20_000 }).toBe(true);
  expect(Number(exchange.returned_total)).toBe(0);
  expect(Number(exchange.difference)).toBe(0);
  const returned = exchange.exchange_items.find((i: any) => i.item_type === 'RETURN');
  expect(Number(returned.quantity)).toBe(1);
  expect(Number(returned.unit_offer_discount)).toBe(5000);
  expect(Number(returned.line_effective_total)).toBe(0);
});
