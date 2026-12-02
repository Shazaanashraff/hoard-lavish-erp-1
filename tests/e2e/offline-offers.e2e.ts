import { test, expect } from '@playwright/test';
import {
  login, openView, scan, completeSaleAndGetInvoice, waitForSale, sandboxRest, resetOfferFixtures,
  createBuyXGetYViaUI, offerCard,
} from './helpers';

// Offline-first: an offer created with no internet works at the till straight away,
// a sale made with it offline is queued, and both reach the database — with the
// offer saving intact — once the connection returns. (docs/map/offers.md)

test.beforeEach(async () => {
  await resetOfferFixtures();
});

test('offer created and sold offline syncs, with its discount, when the internet returns', async ({ page, context }) => {
  const name = `E2E Offline BOGO ${Date.now()}`;
  await login(page);

  // ── Internet drops ──
  await context.setOffline(true);

  // Admin creates the offer while offline: it is saved locally and queued.
  await createBuyXGetYViaUI(page, { name, buy: 1, get: 1, search: 'Slim Denim', group: 'Slim Denim Pant' });
  await expect(page.getByRole('button', { name: 'Offline (1)' })).toBeVisible();
  expect(await sandboxRest<any[]>(`offers?name=eq.${encodeURIComponent(name)}`)).toHaveLength(0);

  // The till can use it right away.
  await openView(page, 'Point of Sale');
  await scan(page, 'PANT-32');
  await offerCard(page, name).getByRole('button', { name: 'Apply' }).click(); // adds the free pant
  await expect(page.locator('span.text-3xl')).toHaveText('LKR 5,000.00');
  const { invoice, receipt } = await completeSaleAndGetInvoice(page);
  expect(receipt).toContain(`Offers (${name})`);

  // Both are queued; nothing reached the database yet.
  await expect(page.getByRole('button', { name: 'Offline (2)' })).toBeVisible();
  expect(await sandboxRest<any[]>(`sales?invoice_number=eq.${invoice}`)).toHaveLength(0);

  // ── Internet returns: the queue empties on its own ──
  await context.setOffline(false);
  await expect(page.getByRole('button', { name: 'Offline (0)' })).toBeVisible({ timeout: 45_000 });

  const offers = await sandboxRest<any[]>(`offers?name=eq.${encodeURIComponent(name)}`);
  expect(offers).toHaveLength(1);
  expect(offers[0].product_ids).toHaveLength(2);

  const sale = await waitForSale(invoice);
  expect(Number(sale.subtotal)).toBe(10000);
  expect(Number(sale.offer_discount)).toBe(5000);
  expect(Number(sale.total_amount)).toBe(5000);
  expect(Number(sale.total_cost)).toBe(3000);
  expect(sale.applied_offers[0]).toMatchObject({ offerId: offers[0].id, name, discount: 5000, freeUnits: 1 });
  expect(Number(sale.sale_items[0].offer_discount)).toBe(5000);
});
