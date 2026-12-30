import { describe, it, expect } from 'vitest';
import { checkCodCancel, isCodSale, linkedExchangesForSale } from './codReturn';
import type { ExchangeRecord, SalesRecord } from '../types';

const sale = (over: Partial<SalesRecord> = {}): SalesRecord => ({
  id: 's1', invoiceNumber: 'INV-1', date: '2026-12-12T10:00:00', items: [],
  subtotal: 10980, discount: 0, tax: 0, totalAmount: 10980, totalCost: 9000,
  paymentMethod: 'COD', branchId: 'b1', branchName: 'Ethul Kotte',
  ...over,
} as SalesRecord);

const exchange = (over: Partial<ExchangeRecord> = {}): ExchangeRecord => ({
  id: 'e1', exchangeNumber: 'EX-1', date: '2026-12-30T00:00:00.000Z',
  returnedItems: [], newItems: [], returnedTotal: 0, newTotal: 0, difference: 0,
  paymentMethod: 'Cash', branchId: 'b1', branchName: 'Ethul Kotte',
  ...over,
} as ExchangeRecord);

describe('COD came back', () => {
  it('only shows for COD bills', () => {
    expect(isCodSale(sale())).toBe(true);
    expect(checkCodCancel(sale({ paymentMethod: 'Cash' }), [])).toEqual({ show: false });
    expect(checkCodCancel(sale({ paymentMethod: 'Card' }), [])).toEqual({ show: false });
    expect(checkCodCancel(null, [])).toEqual({ show: false });
  });

  it('lets a COD bill with no returns be cancelled', () => {
    expect(checkCodCancel(sale(), [exchange({ originalSaleId: 'other' })])).toEqual({ show: true, canCancel: true });
  });

  it('blocks a COD bill that already has a return, so stock is not put back twice', () => {
    const result = checkCodCancel(sale(), [exchange({ originalSaleId: 's1', exchangeNumber: 'EX-ABC' })]);
    expect(result).toMatchObject({ show: true, canCancel: false });
    expect(result.show && !result.canCancel && result.reason).toContain('EX-ABC');
  });

  it('finds returns linked by item as well as by bill', () => {
    const byItem = exchange({ returnedItems: [{ id: 'p1', sourceSaleId: 's1' } as ExchangeRecord['returnedItems'][number]] });
    expect(linkedExchangesForSale('s1', [byItem, exchange({ originalSaleId: 'x' })])).toEqual([byItem]);
  });
});
