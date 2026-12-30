import React from 'react';
import { createRoot } from 'react-dom/client';
import './style.css';
import Accounting from '../components/Accounting';
import Dashboard from '../components/Dashboard';
import SalesHistory from '../components/SalesHistory';
import EditSaleModal from '../components/Dashboard/EditSaleModal';
import { sales } from './data';

const view = new URLSearchParams(location.search).get('view') ?? 'dashboard';
const Banner = () => <p style={{ position: 'fixed', bottom: 0, right: 0, zIndex: 100 }} className="bg-amber-100 px-2 py-1 text-[10px] text-amber-900">Test page · sample data · nothing is saved</p>;
class Boundary extends React.Component<any, { err?: Error }> {
  state: { err?: Error } = {};
  static getDerivedStateFromError(err: Error) { return { err }; }
  render() { return this.state.err ? <pre className="p-6 text-xs text-red-700 whitespace-pre-wrap">{String(this.state.err?.stack || this.state.err)}</pre> : this.props.children; }
}
const App = () => {
  if (view === 'edit' || view === 'edit-offer') {
    const sale = view === 'edit' ? sales.find(s => !(s.offerDiscount ?? 0) && s.items.length === 2)! : sales.find(s => (s.offerDiscount ?? 0) > 0)!;
    return <div className="h-screen bg-slate-100"><EditSaleModal sale={sale} onClose={() => {}} onSave={async () => {}} /><Banner /></div>;
  }
  const C = view === 'accounting' ? Accounting : view === 'history' ? SalesHistory : Dashboard;
  return <div className="flex h-screen bg-slate-50"><C /><Banner /></div>;
};
createRoot(document.getElementById('root')!).render(<Boundary><App /></Boundary>);
