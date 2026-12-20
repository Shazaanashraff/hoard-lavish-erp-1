import React, { useState, useEffect, useCallback } from 'react';
import { Truck, Plus, Phone, Mail, MapPin, Edit2, Trash2, X, Calendar, FileText, Search, Package, ShieldAlert, RefreshCw } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { fetchSupplierTransactions } from '../services/db/suppliers';
import { Supplier, SupplierTransaction, DamagedGood, Product } from '../types';
import { parseBusinessDate } from '../utils/dateTime';
import { fmtCurrency } from '../utils/formatters';
import { makeUuid } from '../utils/ids';
import { CUR } from '../constants';
import ConfirmDialog from './shared/ConfirmDialog';
import ProductScanSearch from './shared/ProductScanSearch';
import TabButton from './shared/TabButton';

const renderTransactionNotes = (notes: string) => {
  const normalized = (notes || '').replace(/\r\n/g, '\n').trim();
  if (!normalized) return <span className="text-slate-400">-</span>;

  const detailLines = normalized
    .split('\n')
    .flatMap(line => line.split(' | '))
    .map(line => line.trim())
    .filter(Boolean);

  const renderLine = (line: string, index: number) => {
    if (/^Items Added:/i.test(line) || /^Items:/i.test(line)) {
      return (
        <div key={`${line}-${index}`} className="inline-flex items-center rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700">
          {line}
        </div>
      );
    }

    const [label, ...rest] = line.split(':');
    if (rest.length > 0 && label.length < 24 && !line.includes(' @ ') && !line.includes(' = ')) {
      return (
        <div key={`${line}-${index}`} className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-semibold text-slate-500">{label}:</span>
          <span className="text-slate-600">{rest.join(':').trim()}</span>
        </div>
      );
    }

    return (
      <div key={`${line}-${index}`} className="rounded-lg border border-slate-100 bg-slate-50/80 px-3 py-2 text-xs leading-5 text-slate-600">
        {line}
      </div>
    );
  };

  const previewLines = detailLines.slice(0, 2);
  const hiddenLines = detailLines.slice(2);

  return (
    <div className="space-y-1.5 text-slate-600">
      {previewLines.map((line, index) => renderLine(line, index))}
      {hiddenLines.length > 0 && (
        <details className="group rounded-lg border border-slate-200 bg-white p-2">
          <summary className="cursor-pointer list-none text-xs font-medium text-slate-500">
            <span className="group-open:hidden">More details ({hiddenLines.length})</span>
            <span className="hidden group-open:inline">Hide details</span>
          </summary>
          <div className="mt-2 space-y-1.5 text-slate-600">
            {hiddenLines.map((line, index) => renderLine(line, previewLines.length + index))}
          </div>
        </details>
      )}
    </div>
  );
};

// Inventory line item for supplier purchases
interface InventoryLineItem {
  productId: string;
  productName: string;
  sku?: string;
  size?: string;
  color?: string;
  quantity: number;
  unitPrice: number;
}

type SupplierTab = 'LIST' | 'EXPENSE' | 'HISTORY' | 'DAMAGED';

const TX_PAGE_SIZE = 50;

const Suppliers: React.FC = () => {
  const { suppliers, products, refreshSuppliers, refreshDamagedGoods, addSupplier, updateSupplier, deleteSupplier, recordSupplierExpense, updateSupplierTransaction, deleteSupplierTransaction, damagedGoods, addDamagedGood, deleteDamagedGood, currentUser, currentBranch } = useStore();
  const [isRefreshing, setIsRefreshing] = useState(false);

  useEffect(() => {
    void refreshSuppliers();
    void refreshDamagedGoods();
  }, []);

  const handleRefresh = async () => {
    setIsRefreshing(true);
    try { await Promise.all([refreshSuppliers(), refreshDamagedGoods()]); } finally { setIsRefreshing(false); }
  };
  const isAdmin = currentUser?.role === 'ADMIN';
  const [activeTab, setActiveTab] = useState<SupplierTab>('LIST');
  const [searchTerm, setSearchTerm] = useState('');

  // Lazy-loaded transaction state
  const [txPage, setTxPage] = useState<SupplierTransaction[]>([]);
  const [txSearch, setTxSearch] = useState('');
  const [txOffset, setTxOffset] = useState(0);
  const [txHasMore, setTxHasMore] = useState(false);
  const [txLoading, setTxLoading] = useState(false);

  const loadTransactions = useCallback(async (search: string, offset: number, append = false) => {
    setTxLoading(true);
    try {
      const rows = await fetchSupplierTransactions({ search: search || undefined, limit: TX_PAGE_SIZE + 1, offset });
      const hasMore = rows.length > TX_PAGE_SIZE;
      const pageRows = rows.slice(0, TX_PAGE_SIZE);
      setTxPage(prev => append ? [...prev, ...pageRows] : pageRows);
      setTxHasMore(hasMore);
      setTxOffset(offset);
    } catch (e) {
      console.error('Failed to load transactions', e);
    } finally {
      setTxLoading(false);
    }
  }, []);

  useEffect(() => {
    if (activeTab === 'HISTORY') {
      loadTransactions(txSearch, 0);
    }
  }, [activeTab]);

  // Modal State for Add/Edit Supplier
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState<Partial<Supplier>>({});

  // Delete confirmation
  const [deleteConfirm, setDeleteConfirm] = useState<{ id: string; name: string } | null>(null);
  const [transactionDeleteConfirm, setTransactionDeleteConfirm] = useState<{ id: string; label: string } | null>(null);
  const [editingTransactionId, setEditingTransactionId] = useState<string | null>(null);
  const [editingTransactionForm, setEditingTransactionForm] = useState({
    supplierId: '',
    amount: '',
    reference: '',
    notes: '',
    date: new Date().toISOString().split('T')[0]
  });

  // 1. Inventory line items for the expense form
  const [inventoryItems, setInventoryItems] = useState<InventoryLineItem[]>([]);

  // Form State for Expenses
  const [expenseForm, setExpenseForm] = useState({
    supplierId: '',
    amount: '',
    reference: '',
    notes: '',
    date: new Date().toISOString().split('T')[0]
  });

  // Damaged Goods form state
  const [damagedForm, setDamagedForm] = useState({
    productId: '',
    supplierId: '',
    quantity: 1,
    unitPrice: 0,
    reason: '',
    date: new Date().toISOString().split('T')[0]
  });

  // Derived State
  const filteredSuppliers = suppliers.filter(s =>
    s.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    s.contactPerson.toLowerCase().includes(searchTerm.toLowerCase())
  );

  // Handlers
  const handleSaveSupplier = () => {
    if (editingSupplier.name && editingSupplier.contactPerson) {
      if (editingSupplier.id) {
        updateSupplier(editingSupplier.id, editingSupplier);
      } else {
        addSupplier({
          ...editingSupplier,
          id: Math.random().toString(36).substr(2, 9),
        } as Supplier);
      }
      setIsModalOpen(false);
      setEditingSupplier({});
    }
  };

  const handleDeleteRequest = (id: string, name: string) => {
    setDeleteConfirm({ id, name });
  };

  const handleDeleteConfirm = () => {
    if (deleteConfirm) {
      deleteSupplier(deleteConfirm.id);
      setDeleteConfirm(null);
    }
  };

  const handleStartEditTransaction = (transaction: SupplierTransaction) => {
    const parsedDate = parseBusinessDate(transaction.date);
    setEditingTransactionId(transaction.id);
    setEditingTransactionForm({
      supplierId: transaction.supplierId,
      amount: String(transaction.amount),
      reference: transaction.reference || '',
      notes: transaction.notes || '',
      date: parsedDate.toISOString().split('T')[0]
    });
  };

  const handleCancelEditTransaction = () => {
    setEditingTransactionId(null);
  };

  const handleSaveEditTransaction = () => {
    if (!editingTransactionId || !editingTransactionForm.supplierId || !editingTransactionForm.amount) return;
    const supplier = suppliers.find(s => s.id === editingTransactionForm.supplierId);
    const amount = Number(editingTransactionForm.amount);
    if (!supplier || Number.isNaN(amount) || amount <= 0) return;

    updateSupplierTransaction(editingTransactionId, {
      supplierId: supplier.id,
      supplierName: supplier.name,
      amount,
      reference: editingTransactionForm.reference,
      notes: editingTransactionForm.notes,
      date: new Date(editingTransactionForm.date).toISOString()
    });
    setTxPage(prev => prev.map(t => t.id === editingTransactionId ? {
      ...t,
      supplierId: supplier.id,
      supplierName: supplier.name,
      amount,
      reference: editingTransactionForm.reference,
      notes: editingTransactionForm.notes,
      date: new Date(editingTransactionForm.date).toISOString()
    } : t));
    setEditingTransactionId(null);
  };

  const handleDeleteTransaction = () => {
    if (!transactionDeleteConfirm) return;
    deleteSupplierTransaction(transactionDeleteConfirm.id);
    setTxPage(prev => prev.filter(t => t.id !== transactionDeleteConfirm.id));
    if (editingTransactionId === transactionDeleteConfirm.id) {
      setEditingTransactionId(null);
    }
    setTransactionDeleteConfirm(null);
  };

  // 1. Inventory line item helpers
  const handleAddInventoryItem = () => {
    setInventoryItems(prev => [...prev, { productId: '', productName: '', sku: '', size: '', color: '', quantity: 1, unitPrice: 0 }]);
  };

  const handleUpdateInventoryItem = (idx: number, field: keyof InventoryLineItem, value: string | number) => {
    setInventoryItems(prev => prev.map((item, i) => {
      if (i !== idx) return item;
      if (field === 'productId') {
        const prod = products.find(p => p.id === value);
        return {
          ...item,
          productId: value as string,
          productName: prod?.name || '',
          sku: prod?.sku || '',
          size: prod?.size || '',
          color: prod?.color || '',
          unitPrice: prod?.costPrice || 0
        };
      }
      return { ...item, [field]: value };
    }));
  };

  // Scan/search adds the product as a line, or bumps its quantity if it's already listed.
  const handleScanInventoryProduct = (prod: Product) => {
    setInventoryItems(prev => {
      const existing = prev.findIndex(i => i.productId === prod.id);
      if (existing >= 0) {
        return prev.map((item, i) => i === existing ? { ...item, quantity: item.quantity + 1 } : item);
      }
      // Reuse a blank row the user already opened before appending a new one.
      const blank = prev.findIndex(i => !i.productId);
      const line: InventoryLineItem = {
        productId: prod.id,
        productName: prod.name,
        sku: prod.sku || '',
        size: prod.size || '',
        color: prod.color || '',
        quantity: 1,
        unitPrice: prod.costPrice || 0,
      };
      return blank >= 0 ? prev.map((item, i) => i === blank ? line : item) : [...prev, line];
    });
  };

  const handleRemoveInventoryItem = (idx: number) => {
    setInventoryItems(prev => prev.filter((_, i) => i !== idx));
  };

  const inventoryTotal = inventoryItems.reduce((sum, item) => sum + (item.quantity * item.unitPrice), 0);

  const handleSubmitExpense = (e: React.FormEvent) => {
    e.preventDefault();
    const supplier = suppliers.find(s => s.id === expenseForm.supplierId);
    if (supplier && expenseForm.amount) {
      // Build notes with inventory items if any
      let notesWithInventory = expenseForm.notes;
      if (inventoryItems.length > 0) {
        const itemLines = inventoryItems
          .filter(i => i.productName)
          .map(i => {
            const variationParts = [
              i.sku ? `SKU: ${i.sku}` : '',
              i.size ? `Size: ${i.size}` : '',
              i.color ? `Color: ${i.color}` : ''
            ].filter(Boolean);
            const variationText = variationParts.length ? ` (${variationParts.join(', ')})` : '';
            return `- ${i.productName}${variationText} | Qty: ${i.quantity} | Stock In: +${i.quantity} | Unit: ${fmtCurrency(i.unitPrice)} | Line: ${fmtCurrency(i.quantity * i.unitPrice)}`;
          })
          .join('\n');

        const detailsBlock = `Items Added:\n${itemLines}`;
        notesWithInventory = notesWithInventory ? `${notesWithInventory}\n${detailsBlock}` : detailsBlock;
      }

      const transaction: SupplierTransaction = {
        id: makeUuid(),
        supplierId: supplier.id,
        supplierName: supplier.name,
        amount: Number(expenseForm.amount),
        date: new Date(expenseForm.date).toISOString(),
        type: 'PAYMENT',
        reference: expenseForm.reference,
        notes: notesWithInventory,
        affectsAccounting: false // Supplier expenses are notes only, don't reduce profits
      };

      const stockAdjustments = inventoryItems
        .filter(item => item.productId && item.quantity > 0)
        .map(item => ({
          productId: item.productId,
          quantity: item.quantity,
          reason: `Supplier purchase${expenseForm.reference ? ` #${expenseForm.reference}` : ''}${item.size || item.color ? ` (${[item.size ? `Size: ${item.size}` : '', item.color ? `Color: ${item.color}` : ''].filter(Boolean).join(', ')})` : ''}`,
        }));

      recordSupplierExpense(transaction, stockAdjustments);
      setTxPage(prev => [transaction, ...prev]);

      setExpenseForm({
        supplierId: '',
        amount: '',
        reference: '',
        notes: '',
        date: new Date().toISOString().split('T')[0]
      });
      setInventoryItems([]);
      setActiveTab('HISTORY');
    }
  };

  // 2. Damaged goods handler
  const handleSubmitDamaged = (e: React.FormEvent) => {
    e.preventDefault();
    const product = products.find(p => p.id === damagedForm.productId);
    const supplier = suppliers.find(s => s.id === damagedForm.supplierId);
    if (product && supplier && damagedForm.quantity > 0) {
      const record: DamagedGood = {
        id: Math.random().toString(36).substr(2, 9),
        productId: product.id,
        productName: product.name,
        supplierId: supplier.id,
        supplierName: supplier.name,
        branchId: currentBranch.id,
        branchName: currentBranch.name,
        quantity: damagedForm.quantity,
        unitPrice: damagedForm.unitPrice,
        totalLoss: damagedForm.quantity * damagedForm.unitPrice,
        reason: damagedForm.reason || 'Damaged on arrival',
        date: new Date(damagedForm.date).toISOString()
      };
      addDamagedGood(record);
      setDamagedForm({
        productId: '',
        supplierId: '',
        quantity: 1,
        unitPrice: 0,
        reason: '',
        date: new Date().toISOString().split('T')[0]
      });
    }
  };

  const handleDeleteDamaged = (id: string) => {
    deleteDamagedGood(id);
  };

  return (
    <div className="flex-1 bg-slate-50 flex flex-col h-full overflow-hidden">
      {/* Header */}
      <div className="bg-white border-b border-slate-200 px-4 sm:px-6 py-3 sm:py-4 flex-shrink-0">
        <div className="flex flex-col gap-3 sm:flex-row sm:justify-between sm:items-center mb-4">
          <div>
            <h1 className="text-lg sm:text-xl font-bold text-slate-900">Supplier Management</h1>
            <p className="text-xs sm:text-sm text-slate-500">Manage vendor profiles, purchase expenses, and damaged goods.</p>
          </div>
          <div className="flex gap-2 flex-shrink-0">
            <button
              onClick={handleRefresh}
              disabled={isRefreshing}
              className="px-3 py-2 border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-50 transition-colors text-sm font-medium flex items-center gap-2 disabled:opacity-50"
            >
              <RefreshCw size={14} className={isRefreshing ? 'animate-spin' : ''} /> Refresh
            </button>
            {isAdmin && (
            <button
              onClick={() => { setEditingSupplier({}); setIsModalOpen(true); }}
              className="bg-slate-900 text-white px-4 py-2 rounded-lg flex items-center gap-2 hover:bg-slate-800 transition-colors shadow-sm text-sm font-medium"
            >
              <Plus size={16} /> Add Supplier
            </button>
            )}
          </div>
        </div>

        <div className="flex gap-4 overflow-x-auto">
          <TabButton id="LIST" label="Suppliers List" activeTab={activeTab} onSelect={(id) => setActiveTab(id)} />
          <TabButton id="EXPENSE" label="Record Expense" activeTab={activeTab} onSelect={(id) => setActiveTab(id)} />
          <TabButton id="HISTORY" label="Expense History" activeTab={activeTab} onSelect={(id) => setActiveTab(id)} />
          <TabButton id="DAMAGED" label="Damaged Goods" activeTab={activeTab} onSelect={(id) => setActiveTab(id)} />
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-6">

        {/* VIEW: LIST */}
        {activeTab === 'LIST' && (
          <>
            <div className="relative max-w-md mb-6">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
              <input
                type="text"
                placeholder="Search suppliers..."
                className="w-full pl-10 pr-4 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-200"
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6">
              {filteredSuppliers.map(supplier => (
                <div key={supplier.id} className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 hover:shadow-md transition-shadow">
                  <div className="flex justify-between items-start mb-4">
                    <div className="w-10 h-10 bg-blue-50 rounded-full flex items-center justify-center text-blue-600">
                      <Truck size={20} />
                    </div>
                    <div className="flex gap-1">
                      {isAdmin && (
                      <>
                      <button
                        onClick={() => { setEditingSupplier(supplier); setIsModalOpen(true); }}
                        className="p-1.5 text-slate-400 hover:text-amber-600 hover:bg-amber-50 rounded"
                      >
                        <Edit2 size={16} />
                      </button>
                      <button
                        onClick={() => handleDeleteRequest(supplier.id, supplier.name)}
                        className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded"
                      >
                        <Trash2 size={16} />
                      </button>
                      </>
                      )}
                    </div>
                  </div>

                  <h3 className="font-bold text-slate-900 text-lg mb-1">{supplier.name}</h3>
                  <p className="text-sm text-slate-500 mb-4">{supplier.contactPerson}</p>

                  <div className="space-y-2 text-sm text-slate-600">
                    <div className="flex items-center gap-2"><Phone size={14} className="text-slate-400" /> {supplier.phone}</div>
                    <div className="flex items-center gap-2"><Mail size={14} className="text-slate-400" /> {supplier.email}</div>
                    <div className="flex items-center gap-2"><MapPin size={14} className="text-slate-400" /> {supplier.address}</div>
                  </div>
                </div>
              ))}
              {filteredSuppliers.length === 0 && (
                <div className="col-span-full text-center py-12 text-slate-400">
                  No suppliers found. Add one to get started.
                </div>
              )}
            </div>
          </>
        )}

        {/* VIEW: EXPENSE ENTRY — 1. with inventory items section */}
        {activeTab === 'EXPENSE' && (
          <div className="max-w-2xl mx-auto">
            <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
              <div className="p-6 border-b border-slate-100 bg-slate-50">
                <h3 className="font-bold text-lg text-slate-800">Record Supplier Payment</h3>
                <p className="text-slate-500 text-sm">Log payments for stock purchases or services.</p>
              </div>
              <form onSubmit={handleSubmitExpense} className="p-6 space-y-6">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                  <div className="col-span-2">
                    <label className="block text-sm font-medium text-slate-700 mb-1">Select Supplier</label>
                    <select
                      required
                      className="w-full p-2.5 border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-slate-900 bg-white"
                      value={expenseForm.supplierId}
                      onChange={e => setExpenseForm({ ...expenseForm, supplierId: e.target.value })}
                    >
                      <option value="">-- Choose Supplier --</option>
                      {suppliers.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                    </select>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Amount ({CUR})</label>
                    <input
                      required
                      type="number"
                      min="0.01"
                      step="0.01"
                      placeholder="0.00"
                      className="w-full p-2 border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-slate-900"
                      value={expenseForm.amount}
                      onChange={e => setExpenseForm({ ...expenseForm, amount: e.target.value })}
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Date</label>
                    <input
                      required
                      type="date"
                      className="w-full p-2 border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-slate-900"
                      value={expenseForm.date}
                      onChange={e => setExpenseForm({ ...expenseForm, date: e.target.value })}
                    />
                  </div>

                  <div className="col-span-2">
                    <label className="block text-sm font-medium text-slate-700 mb-1">Reference (Invoice #)</label>
                    <input
                      type="text"
                      className="w-full p-2 border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-slate-900"
                      placeholder="e.g. INV-2024-001"
                      value={expenseForm.reference}
                      onChange={e => setExpenseForm({ ...expenseForm, reference: e.target.value })}
                    />
                  </div>

                  <div className="col-span-2">
                    <label className="block text-sm font-medium text-slate-700 mb-1">Notes</label>
                    <textarea
                      className="w-full p-2 border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-slate-900 h-20 resize-none"
                      placeholder="Additional details..."
                      value={expenseForm.notes}
                      onChange={e => setExpenseForm({ ...expenseForm, notes: e.target.value })}
                    />
                  </div>
                </div>

                {/* 1. Inventory Items Section (Optional) */}
                <div className="border-t border-slate-200 pt-5">
                  <div className="flex items-center justify-between mb-3">
                    <div>
                      <h4 className="text-sm font-bold text-slate-700 flex items-center gap-2">
                        <Package size={14} className="text-indigo-500" />
                        Stock Being Purchased
                        <span className="text-xs text-slate-400 font-normal">(optional)</span>
                      </h4>
                    </div>
                    <button
                      type="button"
                      onClick={handleAddInventoryItem}
                      className="text-xs text-indigo-600 hover:text-indigo-800 font-medium flex items-center gap-1"
                    >
                      <Plus size={12} /> Add Item
                    </button>
                  </div>

                  <div className="mb-3">
                    <ProductScanSearch products={products} onSelect={handleScanInventoryProduct} />
                  </div>

                  {inventoryItems.length > 0 && (
                    <div className="space-y-2">
                      {/* Header */}
                      <div className="grid grid-cols-12 gap-2 text-xs font-bold text-slate-400 uppercase px-1">
                        <span className="col-span-5">Product</span>
                        <span className="col-span-2">Qty</span>
                        <span className="col-span-2">Unit Price</span>
                        <span className="col-span-2">Line Total</span>
                        <span className="col-span-1"></span>
                      </div>

                      {inventoryItems.map((item, idx) => (
                        <div key={idx} className="grid grid-cols-12 gap-2 items-center bg-slate-50 p-2 rounded-lg border border-slate-100">
                          <select
                            className="col-span-5 p-1.5 border border-slate-200 rounded text-xs bg-white"
                            value={item.productId}
                            onChange={e => handleUpdateInventoryItem(idx, 'productId', e.target.value)}
                          >
                            <option value="">-- Select Product --</option>
                            {products.map(p => <option key={p.id} value={p.id}>{p.name} ({p.sku})</option>)}
                          </select>
                          <input
                            type="number"
                            min="1"
                            className="col-span-2 p-1.5 border border-slate-200 rounded text-xs"
                            value={item.quantity}
                            onChange={e => handleUpdateInventoryItem(idx, 'quantity', Number(e.target.value))}
                          />
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            className="col-span-2 p-1.5 border border-slate-200 rounded text-xs"
                            value={item.unitPrice}
                            onChange={e => handleUpdateInventoryItem(idx, 'unitPrice', Number(e.target.value))}
                          />
                          <span className="col-span-2 text-xs font-bold text-slate-700 text-right">
                            {fmtCurrency(item.quantity * item.unitPrice)}
                          </span>
                          <div className="col-span-1 flex justify-center">
                            <button type="button" onClick={() => handleRemoveInventoryItem(idx)} className="p-1 text-red-400 hover:text-red-600 rounded">
                              <X size={14} />
                            </button>
                          </div>
                        </div>
                      ))}

                      <div className="flex justify-end pt-2 pr-8">
                        <span className="text-sm font-bold text-slate-700">
                          Inventory Total: <span className="text-indigo-600">{fmtCurrency(inventoryTotal)}</span>
                        </span>
                      </div>
                    </div>
                  )}

                  {inventoryItems.length === 0 && (
                    <button
                      type="button"
                      onClick={handleAddInventoryItem}
                      className="w-full py-3 border-2 border-dashed border-slate-200 rounded-lg text-sm text-slate-400 hover:border-slate-300 hover:text-slate-500 transition-colors flex items-center justify-center gap-2"
                    >
                      <Package size={14} /> Click to add stock items being purchased
                    </button>
                  )}
                </div>

                <div className="flex justify-end pt-4">
                  <button type="submit" className="bg-slate-900 text-white px-8 py-2.5 rounded-lg font-medium hover:bg-slate-800 transition-colors shadow-lg">
                    Record Payment
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* VIEW: EXPENSE HISTORY */}
        {activeTab === 'HISTORY' && (
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="p-4 border-b border-slate-100 flex items-center justify-between gap-3">
              <h3 className="font-bold text-slate-800 shrink-0">Transaction History</h3>
              <div className="flex items-center gap-2 ml-auto">
                <div className="relative max-w-xs">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={14} />
                  <input
                    type="text"
                    placeholder="Search transactions..."
                    className="w-full pl-9 pr-4 py-1.5 text-sm border border-slate-200 rounded-lg focus:outline-none"
                    value={txSearch}
                    onChange={e => {
                      const val = e.target.value;
                      setTxSearch(val);
                      loadTransactions(val, 0);
                    }}
                  />
                </div>
                <button
                  onClick={() => loadTransactions(txSearch, 0)}
                  disabled={txLoading}
                  className="px-3 py-1.5 text-sm border border-slate-200 text-slate-600 rounded-lg hover:bg-slate-100 shrink-0"
                >
                  {txLoading ? 'Loading...' : 'Refresh'}
                </button>
              </div>
            </div>
            {/* Card list — below `md`. The desktop table edits rows in place;
                on mobile the same fields stack inside the card being edited. */}
            <div className="md:hidden divide-y divide-slate-100">
              {txPage.map(t => (
                <div key={t.id} className="p-4">
                  {editingTransactionId === t.id ? (
                    <div className="space-y-2">
                      <input
                        type="date"
                        className="w-full p-2 border border-slate-200 rounded-lg outline-none text-sm"
                        value={editingTransactionForm.date}
                        onChange={e => setEditingTransactionForm(prev => ({ ...prev, date: e.target.value }))}
                      />
                      <select
                        className="w-full p-2 border border-slate-200 rounded-lg outline-none bg-white text-sm"
                        value={editingTransactionForm.supplierId}
                        onChange={e => setEditingTransactionForm(prev => ({ ...prev, supplierId: e.target.value }))}
                      >
                        <option value="">-- Choose Supplier --</option>
                        {suppliers.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                      </select>
                      <input
                        type="text"
                        placeholder="Reference"
                        className="w-full p-2 border border-slate-200 rounded-lg outline-none text-sm"
                        value={editingTransactionForm.reference}
                        onChange={e => setEditingTransactionForm(prev => ({ ...prev, reference: e.target.value }))}
                      />
                      <input
                        type="number"
                        min="0.01"
                        step="0.01"
                        placeholder="Amount"
                        className="w-full p-2 border border-slate-200 rounded-lg outline-none text-sm"
                        value={editingTransactionForm.amount}
                        onChange={e => setEditingTransactionForm(prev => ({ ...prev, amount: e.target.value }))}
                      />
                      <textarea
                        placeholder="Notes"
                        className="w-full p-2 border border-slate-200 rounded-lg outline-none min-h-20 resize-y text-sm"
                        value={editingTransactionForm.notes}
                        onChange={e => setEditingTransactionForm(prev => ({ ...prev, notes: e.target.value }))}
                      />
                      <div className="flex gap-2 pt-1">
                        <button onClick={handleSaveEditTransaction} className="flex-1 px-3 py-2 text-sm rounded-lg bg-slate-900 text-white">Save</button>
                        <button onClick={handleCancelEditTransaction} className="flex-1 px-3 py-2 text-sm rounded-lg border border-slate-200 text-slate-600">Cancel</button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="flex justify-between items-start gap-3">
                        <div className="min-w-0">
                          <p className="font-medium text-slate-900 text-sm break-words">{t.supplierName}</p>
                          <p className="text-xs text-slate-500 mt-0.5">
                            {parseBusinessDate(t.date).toLocaleDateString()}
                            {t.reference ? ` · ${t.reference}` : ''}
                          </p>
                        </div>
                        <p className="font-bold text-slate-900 text-sm flex-shrink-0">{fmtCurrency(t.amount)}</p>
                      </div>
                      {t.notes && (
                        <div className="text-xs text-slate-500 mt-2 break-words">{renderTransactionNotes(t.notes)}</div>
                      )}
                      {isAdmin && (
                        <div className="flex gap-2 mt-3">
                          <button
                            onClick={() => handleStartEditTransaction(t)}
                            className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 text-slate-600 flex items-center gap-1.5"
                          >
                            <Edit2 size={13} /> Edit
                          </button>
                          <button
                            onClick={() => setTransactionDeleteConfirm({ id: t.id, label: t.reference || t.supplierName })}
                            className="px-3 py-1.5 text-xs rounded-lg border border-red-100 text-red-600 bg-red-50 flex items-center gap-1.5"
                          >
                            <Trash2 size={13} /> Delete
                          </button>
                        </div>
                      )}
                    </>
                  )}
                </div>
              ))}
              {txPage.length === 0 && (
                <p className="p-8 text-center text-slate-400 text-sm">{txLoading ? 'Loading...' : 'No transactions found.'}</p>
              )}
            </div>

            <table className="hidden md:table w-full text-left text-sm">
              <thead className="bg-slate-50 text-slate-500 uppercase text-xs">
                <tr>
                  <th className="p-4">Date</th>
                  <th className="p-4">Supplier</th>
                  <th className="p-4">Reference</th>
                  <th className="p-4">Amount</th>
                  <th className="p-4">Notes</th>
                  {isAdmin && <th className="p-4 text-center">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {txPage.map(t => (
                  <tr key={t.id} className="hover:bg-slate-50">
                    <td className="p-4 text-slate-500">
                      {editingTransactionId === t.id ? (
                        <input
                          type="date"
                          className="w-full min-w-36 p-1.5 border border-slate-200 rounded-lg outline-none"
                          value={editingTransactionForm.date}
                          onChange={e => setEditingTransactionForm(prev => ({ ...prev, date: e.target.value }))}
                        />
                      ) : parseBusinessDate(t.date).toLocaleDateString()}
                    </td>
                    <td className="p-4 font-medium text-slate-900">
                      {editingTransactionId === t.id ? (
                        <select
                          className="w-full min-w-40 p-1.5 border border-slate-200 rounded-lg outline-none bg-white"
                          value={editingTransactionForm.supplierId}
                          onChange={e => setEditingTransactionForm(prev => ({ ...prev, supplierId: e.target.value }))}
                        >
                          <option value="">-- Choose Supplier --</option>
                          {suppliers.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                        </select>
                      ) : t.supplierName}
                    </td>
                    <td className="p-4 text-slate-600 font-mono">
                      {editingTransactionId === t.id ? (
                        <input
                          type="text"
                          className="w-full min-w-36 p-1.5 border border-slate-200 rounded-lg outline-none"
                          value={editingTransactionForm.reference}
                          onChange={e => setEditingTransactionForm(prev => ({ ...prev, reference: e.target.value }))}
                        />
                      ) : (t.reference || '-')}
                    </td>
                    <td className="p-4 font-bold text-slate-900">
                      {editingTransactionId === t.id ? (
                        <input
                          type="number"
                          min="0.01"
                          step="0.01"
                          className="w-full min-w-28 p-1.5 border border-slate-200 rounded-lg outline-none"
                          value={editingTransactionForm.amount}
                          onChange={e => setEditingTransactionForm(prev => ({ ...prev, amount: e.target.value }))}
                        />
                      ) : fmtCurrency(t.amount)}
                    </td>
                    <td className="p-4 text-slate-500 max-w-md align-top">
                      {editingTransactionId === t.id ? (
                        <textarea
                          className="w-full min-w-52 p-1.5 border border-slate-200 rounded-lg outline-none min-h-20 resize-y"
                          value={editingTransactionForm.notes}
                          onChange={e => setEditingTransactionForm(prev => ({ ...prev, notes: e.target.value }))}
                        />
                      ) : renderTransactionNotes(t.notes)}
                    </td>
                    {isAdmin && (
                      <td className="p-4">
                        <div className="flex items-center justify-center gap-1">
                          {editingTransactionId === t.id ? (
                            <>
                              <button
                                onClick={handleSaveEditTransaction}
                                className="px-2.5 py-1 text-xs rounded-md bg-slate-900 text-white hover:bg-slate-800"
                              >
                                Save
                              </button>
                              <button
                                onClick={handleCancelEditTransaction}
                                className="px-2.5 py-1 text-xs rounded-md border border-slate-200 text-slate-600 hover:bg-slate-100"
                              >
                                Cancel
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                onClick={() => handleStartEditTransaction(t)}
                                className="p-1.5 text-slate-400 hover:text-amber-600 hover:bg-amber-50 rounded"
                                title="Edit transaction"
                              >
                                <Edit2 size={14} />
                              </button>
                              <button
                                onClick={() => setTransactionDeleteConfirm({ id: t.id, label: t.reference || t.supplierName })}
                                className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded"
                                title="Delete transaction"
                              >
                                <Trash2 size={14} />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
                {txPage.length === 0 && !txLoading && (
                  <tr>
                    <td colSpan={isAdmin ? 6 : 5} className="p-8 text-center text-slate-400">No transactions found.</td>
                  </tr>
                )}
                {txPage.length === 0 && txLoading && (
                  <tr>
                    <td colSpan={isAdmin ? 6 : 5} className="p-8 text-center text-slate-400">Loading...</td>
                  </tr>
                )}
              </tbody>
            </table>
            {txHasMore && (
              <div className="p-4 text-center border-t border-slate-100">
                <button
                  onClick={() => loadTransactions(txSearch, txOffset + TX_PAGE_SIZE, true)}
                  disabled={txLoading}
                  className="px-4 py-2 text-sm text-slate-600 hover:bg-slate-100 rounded-lg"
                >
                  {txLoading ? 'Loading...' : 'Show more'}
                </button>
              </div>
            )}
          </div>
        )}

        {/* 2. VIEW: DAMAGED GOODS TAB */}
        {activeTab === 'DAMAGED' && (
          <div className="space-y-6">
            {/* Record New Damaged Goods */}
            <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden max-w-2xl mx-auto">
              <div className="p-5 border-b border-slate-100 bg-red-50 flex items-center gap-3">
                <div className="p-2 rounded-full bg-red-100 text-red-600"><ShieldAlert size={18} /></div>
                <div>
                  <h3 className="font-bold text-slate-800">Record Damaged Goods</h3>
                  <p className="text-slate-500 text-xs">Log stock that arrived damaged or was found defective.</p>
                </div>
              </div>
              <form onSubmit={handleSubmitDamaged} className="p-6 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Select Product</label>
                    <div className="mb-2">
                      <ProductScanSearch
                        products={products}
                        placeholder="Search or scan QR / barcode…"
                        onSelect={p => setDamagedForm(f => ({ ...f, productId: p.id, unitPrice: p.costPrice || 0 }))}
                      />
                    </div>
                    <select
                      required
                      className="w-full p-2 border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-slate-900 bg-white text-sm"
                      value={damagedForm.productId}
                      onChange={e => {
                        const p = products.find(pr => pr.id === e.target.value);
                        setDamagedForm({ ...damagedForm, productId: e.target.value, unitPrice: p?.costPrice || 0 });
                      }}
                    >
                      <option value="">-- Choose Product --</option>
                      {products.map(p => <option key={p.id} value={p.id}>{p.name} ({p.sku})</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Related Supplier</label>
                    <select
                      required
                      className="w-full p-2 border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-slate-900 bg-white text-sm"
                      value={damagedForm.supplierId}
                      onChange={e => setDamagedForm({ ...damagedForm, supplierId: e.target.value })}
                    >
                      <option value="">-- Choose Supplier --</option>
                      {suppliers.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Quantity</label>
                    <input
                      required
                      type="number"
                      min="1"
                      className="w-full p-2 border border-slate-200 rounded-lg outline-none text-sm"
                      value={damagedForm.quantity}
                      onChange={e => setDamagedForm({ ...damagedForm, quantity: Number(e.target.value) })}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Unit Price ({CUR})</label>
                    <input
                      required
                      type="number"
                      min="0"
                      step="0.01"
                      className="w-full p-2 border border-slate-200 rounded-lg outline-none text-sm"
                      value={damagedForm.unitPrice}
                      onChange={e => setDamagedForm({ ...damagedForm, unitPrice: Number(e.target.value) })}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Date</label>
                    <input
                      required
                      type="date"
                      className="w-full p-2 border border-slate-200 rounded-lg outline-none text-sm"
                      value={damagedForm.date}
                      onChange={e => setDamagedForm({ ...damagedForm, date: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Total Loss</label>
                    <div className="w-full p-2 border border-slate-200 rounded-lg bg-red-50 text-red-700 font-bold text-sm">
                      {fmtCurrency(damagedForm.quantity * damagedForm.unitPrice)}
                    </div>
                  </div>
                  <div className="col-span-2">
                    <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Reason / Description</label>
                    <input
                      type="text"
                      placeholder="e.g. Arrived with torn packaging, water damage"
                      className="w-full p-2 border border-slate-200 rounded-lg outline-none text-sm"
                      value={damagedForm.reason}
                      onChange={e => setDamagedForm({ ...damagedForm, reason: e.target.value })}
                    />
                  </div>
                </div>
                <div className="flex justify-end pt-2">
                  <button type="submit" className="bg-red-600 text-white px-6 py-2 rounded-lg font-medium hover:bg-red-700 transition-colors text-sm">
                    Record Damaged Item
                  </button>
                </div>
              </form>
            </div>

            {/* Damaged Goods History */}
            {damagedGoods.length > 0 && (
              <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="p-4 border-b border-slate-100">
                  <h3 className="font-bold text-slate-800 flex items-center gap-2">
                    <ShieldAlert size={16} className="text-red-500" /> Damaged Goods Records
                    <span className="text-xs text-slate-400 font-normal ml-2">({damagedGoods.length} records)</span>
                  </h3>
                </div>
                {/* Card list — below `md`. Qty, unit price and total loss fold
                    into one line; reason gets its own, since it's free text. */}
                <div className="md:hidden divide-y divide-slate-100">
                  {damagedGoods.map(d => (
                    <div key={d.id} className="p-4">
                      <div className="flex justify-between items-start gap-3">
                        <div className="min-w-0">
                          <p className="font-medium text-slate-900 text-sm break-words">{d.productName}</p>
                          <p className="text-xs text-slate-500 mt-0.5">
                            {parseBusinessDate(d.date).toLocaleDateString()}
                            {d.supplierName ? ` · ${d.supplierName}` : ''}
                          </p>
                        </div>
                        <button
                          onClick={() => handleDeleteDamaged(d.id)}
                          aria-label={`Delete damaged record for ${d.productName}`}
                          className="p-2 text-red-400 hover:text-red-600 hover:bg-red-50 rounded flex-shrink-0"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                      <div className="flex items-baseline gap-2 mt-2 text-xs">
                        <span className="font-mono text-slate-600">{d.quantity} ×</span>
                        <span className="text-slate-600">{fmtCurrency(d.unitPrice)}</span>
                        <span className="ml-auto font-bold text-red-600 text-sm">{fmtCurrency(d.totalLoss)}</span>
                      </div>
                      {d.reason && <p className="text-xs text-slate-500 mt-1.5 break-words">{d.reason}</p>}
                    </div>
                  ))}
                </div>

                <table className="hidden md:table w-full text-left text-sm">
                  <thead className="bg-slate-50 text-slate-500 uppercase text-xs">
                    <tr>
                      <th className="p-4">Date</th>
                      <th className="p-4">Product</th>
                      <th className="p-4">Supplier</th>
                      <th className="p-4 text-center">Qty</th>
                      <th className="p-4 text-right">Unit Price</th>
                      <th className="p-4 text-right">Total Loss</th>
                      <th className="p-4">Reason</th>
                      <th className="p-4 text-center">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {damagedGoods.map(d => (
                      <tr key={d.id} className="hover:bg-slate-50">
                        <td className="p-4 text-slate-500 whitespace-nowrap">{parseBusinessDate(d.date).toLocaleDateString()}</td>
                        <td className="p-4 font-medium text-slate-900">{d.productName}</td>
                        <td className="p-4 text-slate-600">{d.supplierName}</td>
                        <td className="p-4 text-center font-mono">{d.quantity}</td>
                        <td className="p-4 text-right text-slate-600">{fmtCurrency(d.unitPrice)}</td>
                        <td className="p-4 text-right font-bold text-red-600">{fmtCurrency(d.totalLoss)}</td>
                        <td className="p-4 text-slate-500 max-w-xs truncate">{d.reason}</td>
                        <td className="p-4 text-center">
                          <button onClick={() => handleDeleteDamaged(d.id)} className="p-1.5 text-red-400 hover:text-red-600 hover:bg-red-50 rounded">
                            <Trash2 size={14} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div className="p-4 bg-red-50 border-t border-red-100 flex justify-end">
                  <span className="text-sm font-bold text-red-700">
                    Total Losses: {fmtCurrency(damagedGoods.reduce((s, d) => s + d.totalLoss, 0))}
                  </span>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Modal: Add/Edit Supplier */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl w-full max-w-md shadow-2xl p-4 sm:p-6 max-h-[90dvh] overflow-y-auto animate-in fade-in zoom-in duration-200">
            <div className="flex justify-between items-center mb-6 border-b border-slate-100 pb-4">
              <h3 className="font-bold text-lg text-slate-800">{editingSupplier.id ? 'Edit Supplier' : 'New Supplier'}</h3>
              <button onClick={() => setIsModalOpen(false)} className="text-slate-400 hover:text-slate-600"><X size={20} /></button>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Company Name <span className="text-red-400">*</span></label>
                <input
                  type="text"
                  placeholder="e.g. Lanka Textiles Pvt Ltd"
                  className="w-full p-2 border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-slate-900"
                  value={editingSupplier.name || ''}
                  onChange={e => setEditingSupplier({ ...editingSupplier, name: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Contact Person <span className="text-red-400">*</span></label>
                <input
                  type="text"
                  placeholder="e.g. Amal Fernando"
                  className="w-full p-2 border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-slate-900"
                  value={editingSupplier.contactPerson || ''}
                  onChange={e => setEditingSupplier({ ...editingSupplier, contactPerson: e.target.value })}
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Phone</label>
                  <input
                    type="text"
                    placeholder="e.g. 011 234 5678"
                    className="w-full p-2 border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-slate-900"
                    value={editingSupplier.phone || ''}
                    onChange={e => setEditingSupplier({ ...editingSupplier, phone: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Email</label>
                  <input
                    type="email"
                    placeholder="(optional)"
                    className="w-full p-2 border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-slate-900"
                    value={editingSupplier.email || ''}
                    onChange={e => setEditingSupplier({ ...editingSupplier, email: e.target.value })}
                  />
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Address</label>
                <input
                  type="text"
                  placeholder="e.g. No. 45, Galle Road, Colombo 03"
                  className="w-full p-2 border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-slate-900"
                  value={editingSupplier.address || ''}
                  onChange={e => setEditingSupplier({ ...editingSupplier, address: e.target.value })}
                />
              </div>
            </div>

            <div className="mt-8 flex justify-end gap-3">
              <button onClick={() => setIsModalOpen(false)} className="px-4 py-2 text-slate-600 hover:bg-slate-100 rounded-lg font-medium">Cancel</button>
              <button onClick={handleSaveSupplier} className="px-6 py-2 bg-slate-900 text-white rounded-lg hover:bg-slate-800 font-medium shadow-md">Save Supplier</button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation */}
      {deleteConfirm && (
        <ConfirmDialog
          title="Delete Supplier"
          message={`Are you sure you want to delete "${deleteConfirm.name}"? This action cannot be undone.`}
          onConfirm={handleDeleteConfirm}
          onCancel={() => setDeleteConfirm(null)}
        />
      )}

      {transactionDeleteConfirm && (
        <ConfirmDialog
          title="Delete Transaction"
          message={`Are you sure you want to delete this transaction (${transactionDeleteConfirm.label})? This action cannot be undone.`}
          onConfirm={handleDeleteTransaction}
          onCancel={() => setTransactionDeleteConfirm(null)}
        />
      )}
    </div>
  );
};

export default Suppliers;
