import { test, expect, type Locator } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import {
  login, openView, scan, completeSaleAndGetInvoice, waitForSale, sandboxRest, resetOfferFixtures, offerCard,
} from './helpers';

/**
 * Not a test: captures real screens from the sandbox for the staff Offers guide.
 * Skipped unless GUIDE_SHOTS=1. Images go to GUIDE_OUT (default test-results/guide).
 *   GUIDE_SHOTS=1 GUIDE_OUT=<dir> npm run test:e2e -- guide-screenshots
 */
test.skip(!process.env.GUIDE_SHOTS, 'set GUIDE_SHOTS=1 to capture guide screenshots');
test.use({ deviceScaleFactor: 2, viewport: { width: 1280, height: 860 } });

const OUT = resolve(process.env.GUIDE_OUT || 'test-results/guide');
const NAME = 'Denim Buy 1 Get 1';

test('capture Offers guide screenshots', async ({ page }) => {
  mkdirSync(OUT, { recursive: true });
  const shot = (loc: Locator, file: string) => loc.screenshot({ path: join(OUT, file), animations: 'disabled' });

  await resetOfferFixtures();
  await sandboxRest(`offers?name=eq.${encodeURIComponent(NAME)}&deleted_at=is.null`, {
    method: 'PATCH', body: JSON.stringify({ deleted_at: new Date().toISOString(), updated_at: new Date().toISOString() }),
  });

  await login(page);
  await page.addStyleTag({ content: '[data-testid="sandbox-banner"]{display:none!important}' });

  // ── Settings → Offers → Create offer ──
  await openView(page, 'Settings');
  await page.getByRole('button', { name: 'Offers', exact: true }).first().click();
  await page.getByRole('button', { name: 'Create offer' }).click();
  const modal = page.locator('div.max-w-2xl').filter({ has: page.getByRole('heading', { name: 'Create offer' }) });
  await page.getByPlaceholder('Denim BOGO').fill(NAME);
  await page.getByPlaceholder('December promo').fill('December promotion');
  await shot(modal, '01-create-offer.png');

  await page.getByPlaceholder('Search name, SKU or barcode').first().fill('Slim Denim');
  await page.getByLabel('Select all variants of Slim Denim Pant').first().check();
  const profit = page.locator('div.rounded-lg.border').filter({ hasText: 'Profit check' }).last();
  await profit.scrollIntoViewIfNeeded();
  await shot(modal.locator('div.overflow-y-auto').first(), '02-products-and-profit.png');

  await page.getByRole('button', { name: 'Save offer' }).click();
  const listCard = page.locator('div.bg-white.rounded-xl').filter({ hasText: NAME }).filter({ hasText: 'ACTIVE' }).last();
  await expect(listCard).toBeVisible();
  await shot(listCard, '03-offer-list-card.png');

  // ── Till ──
  await openView(page, 'Point of Sale');
  const pantCards = page.locator('div.grid').filter({ hasText: 'PANT-32' }).first();
  await expect(pantCards).toBeVisible();
  await shot(page.locator('div.bg-white.p-4.rounded-xl').filter({ hasText: 'PANT-32' }).first(), '04-grid-offer-tag.png');

  await scan(page, 'PANT-32');
  const cartPanel = page.locator('div.md\\:w-96').first();
  // Bottom of the cart (offer box + totals) and the bill line — skips the empty middle.
  const cartFooter = cartPanel.locator('div.p-5.bg-white.border-t').first();
  const billLine = cartPanel.locator('div.rounded-lg.border').filter({ hasText: 'Discount/unit' }).first();
  const card = offerCard(page, NAME);
  await expect(card.getByRole('button', { name: 'Apply' })).toBeVisible();
  await shot(cartFooter, '05-till-offer-to-apply.png');

  await card.getByRole('button', { name: 'Apply' }).click();
  await expect(page.locator('span.text-3xl')).toHaveText('LKR 5,000.00');
  await shot(cartFooter, '06-till-offer-applied.png');
  await shot(billLine, '06b-bill-line-badge.png');

  // ── Return 1 of the 2 → re-priced note ──
  const { invoice } = await completeSaleAndGetInvoice(page);
  await waitForSale(invoice);
  await page.getByRole('button', { name: 'Exchange', exact: true }).click();
  await page.getByPlaceholder('Search by invoice # or customer name...').first().fill(invoice);
  await page.getByRole('button', { name: new RegExp(invoice) }).first().click();
  await page.locator('input[type="checkbox"]').first().check();
  const summary = page.locator('div.bg-white.rounded-xl').filter({ hasText: 'Exchange Summary' }).last();
  await expect(summary).toContainText('Offer re-priced');
  await shot(summary, '07-exchange-repriced.png');
});
