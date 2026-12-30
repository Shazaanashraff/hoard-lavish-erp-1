import type { ExchangeRecord, SalesRecord } from '../types';

/**
 * "COD came back": a cash-on-delivery parcel that the customer never took.
 * No money was ever collected, so the bill is cancelled (voided) instead of
 * being refunded through an exchange. Voiding restores stock, reverses loyalty
 * and removes the bill, so it leaves every sales total in the month it was sold.
 */
export type CodCancelCheck =
  | { show: false }
  | { show: true; canCancel: true }
  | { show: true; canCancel: false; reason: string };

export const isCodSale = (sale: Pick<SalesRecord, 'paymentMethod'> | null | undefined): boolean =>
  sale?.paymentMethod === 'COD';

/** Exchanges that already took items back (or swapped items) from this bill. */
export function linkedExchangesForSale(saleId: string, exchanges: ExchangeRecord[]): ExchangeRecord[] {
  return exchanges.filter(ex =>
    ex.originalSaleId === saleId
    || (ex.returnedItems || []).some(i => i.sourceSaleId === saleId));
}

/**
 * Whether the bill can be cancelled as a returned COD parcel.
 * A bill that already has a return or exchange can't: that exchange already
 * put some stock back, so a void would count those items twice.
 */
export function checkCodCancel(sale: SalesRecord | null | undefined, exchanges: ExchangeRecord[]): CodCancelCheck {
  if (!sale || !isCodSale(sale)) return { show: false };
  const linked = linkedExchangesForSale(sale.id, exchanges);
  if (linked.length > 0) {
    const numbers = linked.map(e => e.exchangeNumber).filter(Boolean).join(', ');
    return {
      show: true,
      canCancel: false,
      reason: `This bill already has a return${numbers ? ` (${numbers})` : ''}, so it can't be cancelled here. Use the return steps below.`,
    };
  }
  return { show: true, canCancel: true };
}
