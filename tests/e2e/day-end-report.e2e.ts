import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import {
  login, openView, scan, completeSaleAndGetInvoice, waitForSale, sandboxRest, resetOfferFixtures,
  insertOffer, offerCard, todayLocal, lkr, BRANCH_ID, PANT_34,
} from './helpers';

// The Day End Report PDF (Dashboard → Day End Report) lists every offer used that
// day and the total discount given, on top of the usual cash/card totals.

test.beforeEach(async () => {
  await resetOfferFixtures();
});

test('Day End Report PDF shows the offers table and the day\'s offer discount', async ({ page }) => {
  const name = `E2E DayEnd BOGO ${Date.now()}`;
  await insertOffer({ name, type: 'BUY_X_GET_Y', buy_qty: 1, get_qty: 1, discount_pct: 100, product_ids: [PANT_34] });

  // A sale with the offer today.
  await login(page);
  await openView(page, 'Point of Sale');
  await scan(page, 'PANT-34');
  await offerCard(page, name).getByRole('button', { name: 'Apply' }).click();
  await expect(page.locator('span.text-3xl')).toHaveText('LKR 5,000.00');
  const { invoice } = await completeSaleAndGetInvoice(page);
  await waitForSale(invoice);

  // What the report should say, straight from the sandbox: today's sales at this branch.
  const today = todayLocal();
  const rows = await sandboxRest<any[]>(
    `sales?branch_id=eq.${BRANCH_ID}&date=gte.${today}&date=lte.${today}T23:59:59.999&select=total_amount,offer_discount`,
  );
  const offerTotal = rows.reduce((s, r) => s + Number(r.offer_discount), 0);
  expect(offerTotal).toBeGreaterThanOrEqual(5000);

  // ── Dashboard → Day End Report → Generate → Download PDF ──
  await openView(page, 'Dashboard');
  await page.getByRole('button', { name: 'Day End Report' }).click();
  await page.getByPlaceholder('e.g. Aisha Fernando').fill('E2E Cashier');
  await page.getByRole('button', { name: 'Generate Report' }).click();
  const downloadButton = page.getByRole('button', { name: 'Download PDF' });
  await expect(downloadButton).toBeVisible({ timeout: 30_000 });
  const [download] = await Promise.all([page.waitForEvent('download'), downloadButton.click()]);
  expect(download.suggestedFilename()).toBe(`day_end_report_${today}.pdf`);

  // jsPDF writes text uncompressed, so the PDF's own bytes can be searched.
  const pdf = readFileSync(await download.path(), 'latin1');
  expect(pdf.startsWith('%PDF')).toBe(true);
  expect(pdf).toContain('(Offers)');
  expect(pdf).toContain(name);
  expect(pdf).toContain('TOTAL OFFER DISCOUNTS');
  expect(pdf).toContain('(Offer Discounts Given)');
  expect(pdf).toContain(lkr(offerTotal));
  expect(pdf).toContain('Cashier: E2E Cashier');
});
