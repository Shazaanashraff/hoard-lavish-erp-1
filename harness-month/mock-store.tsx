// Stand-in for context/StoreContext: sample state; updateSale uses the real edit maths.
import { useState } from 'react';
import { BRANCH, PRODUCTS, sales, exchanges } from './data';
import { buildEditedSale } from '../utils/saleEdit';
export const useStore = () => {
  const [, force] = useState(0);
  return {
    products: PRODUCTS, stockTransfers: [], exchangeHistory: exchanges, currentUser: { id: 'u1', name: 'Admin', role: 'ADMIN' },
    currentBranch: BRANCH, branches: [BRANCH], assignedBranchId: 'b1', assignedBranchLoaded: true, setAssignedBranch: async () => {},
    loadExchangesForPeriod: async () => {}, refreshRecentExchanges: async () => ({ success: true }), exchangeRefreshCooldownUntil: 0,
    addExpense: () => {}, deleteExpense: () => {}, deleteSale: async () => {},
    updateSale: async (orig: any, edit: any) => {
      await new Promise(r => setTimeout(r, 300));
      const next = buildEditedSale(orig, edit, []);
      const i = sales.findIndex(s => s.id === orig.id);
      sales[i] = next; force(x => x + 1);
      (window as any).__edited = next;
      return next;
    },
  };
};
export const StoreProvider = ({ children }: any) => children;
