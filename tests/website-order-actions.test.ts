import { describe, expect, it } from 'vitest';
import { availableActions, OPEN_STATUSES } from '../components/Website/orderActions';
import { webOrderErrorMessage } from '../services/db/web';

const ids = (o: Parameters<typeof availableActions>[0]) => availableActions(o).map(a => a.id);

describe('website order actions (mirror fn_web_set_order_status)', () => {
  it('walks a delivery order forward one step at a time', () => {
    expect(ids({ status: 'PLACED', fulfilment: 'DELIVERY', paymentStatus: 'COD_PENDING' })).toEqual(['confirm', 'cancel']);
    expect(ids({ status: 'CONFIRMED', fulfilment: 'DELIVERY', paymentStatus: 'COD_PENDING' })).toEqual(['pack', 'cancel']);
    expect(ids({ status: 'PACKING', fulfilment: 'DELIVERY', paymentStatus: 'COD_PENDING' })).toEqual(['ready', 'cancel']);
    expect(ids({ status: 'READY', fulfilment: 'DELIVERY', paymentStatus: 'COD_PENDING' })).toEqual(['dispatch', 'cancel']);
    expect(ids({ status: 'DISPATCHED', fulfilment: 'DELIVERY', paymentStatus: 'COD_PENDING' })).toEqual(['delivered', 'failed']);
  });

  it('a pick-up order is handed over, never dispatched', () => {
    expect(ids({ status: 'READY', fulfilment: 'PICKUP', paymentStatus: 'PAID' })).toEqual(['collected', 'cancel']);
  });

  it('only dispatch asks for a courier', () => {
    const dispatch = availableActions({ status: 'READY', fulfilment: 'DELIVERY', paymentStatus: 'PAID' }).find(a => a.id === 'dispatch');
    expect(dispatch?.needsCourier).toBe(true);
    expect(availableActions({ status: 'PACKING', fulfilment: 'DELIVERY', paymentStatus: 'PAID' }).some(a => a.needsCourier)).toBe(false);
  });

  it('offers "Mark paid" only while payment is outstanding', () => {
    expect(ids({ status: 'PLACED', fulfilment: 'DELIVERY', paymentStatus: 'PENDING' })).toContain('paid');
    expect(ids({ status: 'PENDING_PAYMENT', fulfilment: 'DELIVERY', paymentStatus: 'PENDING' })).toEqual(['paid', 'cancel']);
    expect(ids({ status: 'PLACED', fulfilment: 'DELIVERY', paymentStatus: 'PAID' })).not.toContain('paid');
    expect(ids({ status: 'PLACED', fulfilment: 'DELIVERY', paymentStatus: 'COD_PENDING' })).not.toContain('paid');
  });

  it('finished and cancelled orders have no actions', () => {
    for (const status of ['DELIVERED', 'COLLECTED', 'CANCELLED', 'FAILED_DELIVERY', 'RETURNED', 'REFUNDED'] as const) {
      expect(ids({ status, fulfilment: 'DELIVERY', paymentStatus: 'PAID' })).toEqual([]);
    }
  });

  it('destructive actions ask first', () => {
    const all = availableActions({ status: 'READY', fulfilment: 'DELIVERY', paymentStatus: 'PAID' });
    expect(all.find(a => a.id === 'cancel')?.confirm).toMatch(/stock goes back/i);
    expect(availableActions({ status: 'DISPATCHED', fulfilment: 'DELIVERY', paymentStatus: 'PAID' }).find(a => a.id === 'failed')?.confirm).toBeTruthy();
  });

  it('open statuses are exactly the ones that still have a next step', () => {
    for (const status of OPEN_STATUSES) {
      expect(ids({ status, fulfilment: 'DELIVERY', paymentStatus: 'PAID' }).length).toBeGreaterThan(0);
    }
  });
});

describe('webOrderErrorMessage', () => {
  it('turns the database rules into plain words', () => {
    expect(webOrderErrorMessage({ message: 'BAD_TRANSITION:DELIVERED:CANCELLED' })).toBe('This order is delivered and cannot move to cancelled.');
    expect(webOrderErrorMessage({ message: 'NOT_PAID:WEB-1004' })).toMatch(/Mark it paid/);
    expect(webOrderErrorMessage({ message: 'This login can only view the shop.' })).toMatch(/view-only/);
    expect(webOrderErrorMessage({ message: 'something else' })).toBeNull();
  });
});
