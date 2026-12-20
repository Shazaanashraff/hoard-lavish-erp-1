import type { WebOrderDetail, WebOrderStatus } from '../../types';

/** One button an order can show, given where it is in its life. Mirrors fn_web_set_order_status. */
export interface OrderAction {
  id: string;
  label: string;
  /** 'status' calls fn_web_set_order_status, 'paid' calls fn_web_mark_paid */
  kind: 'status' | 'paid';
  to?: WebOrderStatus;
  tone: 'primary' | 'danger' | 'neutral';
  /** Needs courier + tracking from the person dispatching */
  needsCourier?: boolean;
  confirm?: string;
}

type Shape = Pick<WebOrderDetail, 'status' | 'fulfilment' | 'paymentStatus'>;

export function availableActions(o: Shape): OrderAction[] {
  const out: OrderAction[] = [];
  const cancel: OrderAction = {
    id: 'cancel', label: 'Cancel order', kind: 'status', to: 'CANCELLED', tone: 'danger',
    confirm: 'Cancel this order? The stock goes back on the shelf and any gift card or coupon is returned.',
  };
  if (o.paymentStatus === 'PENDING' && o.status !== 'CANCELLED') {
    out.push({ id: 'paid', label: 'Mark paid', kind: 'paid', tone: o.status === 'PENDING_PAYMENT' || o.status === 'PLACED' ? 'primary' : 'neutral' });
  }
  switch (o.status) {
    case 'PENDING_PAYMENT': out.push(cancel); break;
    case 'PLACED': out.push({ id: 'confirm', label: 'Confirm', kind: 'status', to: 'CONFIRMED', tone: 'primary' }, cancel); break;
    case 'CONFIRMED': out.push({ id: 'pack', label: 'Start packing', kind: 'status', to: 'PACKING', tone: 'primary' }, cancel); break;
    case 'PACKING': out.push({ id: 'ready', label: 'Ready', kind: 'status', to: 'READY', tone: 'primary' }, cancel); break;
    case 'READY':
      if (o.fulfilment === 'PICKUP') out.push({ id: 'collected', label: 'Handed over', kind: 'status', to: 'COLLECTED', tone: 'primary' });
      else out.push({ id: 'dispatch', label: 'Dispatch', kind: 'status', to: 'DISPATCHED', tone: 'primary', needsCourier: true });
      out.push(cancel);
      break;
    case 'DISPATCHED':
      out.push(
        { id: 'delivered', label: 'Delivered', kind: 'status', to: 'DELIVERED', tone: 'primary' },
        { id: 'failed', label: 'Delivery failed', kind: 'status', to: 'FAILED_DELIVERY', tone: 'danger',
          confirm: 'Mark the delivery as failed? The stock goes back on the shelf.' },
      );
      break;
    default: break;
  }
  return out;
}

/** Orders still moving, shown by default. */
export const OPEN_STATUSES: WebOrderStatus[] = ['PENDING_PAYMENT', 'PLACED', 'CONFIRMED', 'PACKING', 'READY', 'DISPATCHED'];
