import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import CodCameBackPanel from '../components/POS/CodCameBackPanel';
import type { ExchangeRecord, SalesRecord } from '../types';

const sale = (over: Partial<SalesRecord> = {}): SalesRecord => ({
  id: 's1', invoiceNumber: 'INV-558478', date: '2026-12-18T10:00:00',
  items: [{ id: 'p1', name: 'Linen shirt', price: 6490, quantity: 2 }],
  subtotal: 12980, discount: 0, tax: 0, totalAmount: 12980, totalCost: 9000,
  paymentMethod: 'COD', branchId: 'b1', branchName: 'Ethul Kotte',
  ...over,
} as SalesRecord);

const loadLinkedExchanges = vi.fn<(id: string) => Promise<ExchangeRecord[]>>();
const cancelBill = vi.fn<(id: string) => Promise<void>>();
const onCancelled = vi.fn();

const setup = (s = sale()) => render(
  <CodCameBackPanel sale={s} loadLinkedExchanges={loadLinkedExchanges} cancelBill={cancelBill} onCancelled={onCancelled} />,
);

beforeEach(() => {
  [loadLinkedExchanges, cancelBill, onCancelled].forEach(m => m.mockReset());
  loadLinkedExchanges.mockResolvedValue([]);
  cancelBill.mockResolvedValue(undefined);
});

describe('"COD parcel came back?" on the returns screen', () => {
  it('is not shown for a bill that was not COD', () => {
    setup(sale({ paymentMethod: 'Cash' }));
    expect(screen.queryByTestId('cod-came-back')).toBeNull();
    expect(loadLinkedExchanges).not.toHaveBeenCalled();
  });

  it('cancels the bill (void) after a second press, with no cash refund', async () => {
    setup();
    const first = await screen.findByRole('button', { name: 'Cancel this bill' });
    expect(loadLinkedExchanges).toHaveBeenCalledWith('s1');
    fireEvent.click(first);
    expect(cancelBill).not.toHaveBeenCalled();
    expect(screen.getByText(/INV-558478/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Yes, cancel the bill' }));
    await waitFor(() => expect(onCancelled).toHaveBeenCalledTimes(1));
    expect(cancelBill).toHaveBeenCalledWith('s1');
  });

  it('can be backed out of without cancelling', async () => {
    setup();
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel this bill' }));
    fireEvent.click(screen.getByRole('button', { name: 'Keep the bill' }));
    expect(cancelBill).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Cancel this bill' })).toBeTruthy();
  });

  it('blocks a bill that already has a return', async () => {
    loadLinkedExchanges.mockResolvedValue([{ id: 'e1', exchangeNumber: 'EX-OLD', originalSaleId: 's1', returnedItems: [], newItems: [] } as unknown as ExchangeRecord]);
    setup();
    expect((await screen.findByTestId('cod-came-back-blocked')).textContent).toContain('EX-OLD');
    expect(screen.queryByRole('button', { name: 'Cancel this bill' })).toBeNull();
  });

  it('shows the error and keeps the bill when the cancel fails', async () => {
    cancelBill.mockRejectedValue(new Error('network down'));
    setup();
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel this bill' }));
    fireEvent.click(screen.getByRole('button', { name: 'Yes, cancel the bill' }));
    expect(await screen.findByText(/network down/)).toBeTruthy();
    expect(onCancelled).not.toHaveBeenCalled();
  });

  it('does not offer the cancel when the returns check fails', async () => {
    loadLinkedExchanges.mockRejectedValue(new Error('offline'));
    setup();
    expect(await screen.findByText(/Couldn't check this bill's returns/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Cancel this bill' })).toBeNull();
  });
});
