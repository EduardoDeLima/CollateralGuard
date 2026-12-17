import { useState } from 'react';
import {
  Activity,
  Bell,
  Calculator,
  LogIn,
  LogOut,
  Menu,
  Plus,
  Wallet,
  X,
} from 'lucide-react';
import type { BorrowPosition } from './core/domain/entities';
import { useCollateralGuardWorkspace } from './presentation/hooks/useCollateralGuardWorkspace';
import { OverviewView } from './components/OverviewView';
import { WalletWatcherView } from './components/WalletWatcherView';
import { CalculatorView } from './components/CalculatorView';
import { AlertsView } from './components/AlertsView';
import { PositionModal } from './components/PositionModal';

type NavTab = 'overview' | 'wallets' | 'calculator' | 'alerts';

const NAV_ITEMS: { id: NavTab; label: string; icon: typeof Activity }[] = [
  { id: 'overview', label: 'Overview', icon: Activity },
  { id: 'wallets', label: 'Wallet Watcher', icon: Wallet },
  { id: 'calculator', label: 'Calculator', icon: Calculator },
  { id: 'alerts', label: 'Alert Rules', icon: Bell },
];

const PAGE_TITLES: Record<NavTab, string> = {
  overview: 'Overview',
  wallets: 'Wallet Watcher',
  calculator: 'Liquidation Calculator',
  alerts: 'Alert Rules & Logs',
};

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingPosition, setEditingPosition] = useState<BorrowPosition | null>(null);

  const ws = useCollateralGuardWorkspace();

  const openAddModal = () => {
    setEditingPosition(null);
    setModalOpen(true);
  };

  const openEditModal = (pos: BorrowPosition) => {
    setEditingPosition(pos);
    setModalOpen(true);
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col w-64 shrink-0 bg-white border-r border-slate-200 sticky top-0 h-screen">
        <div className="h-16 px-6 flex items-center border-b border-slate-200">
          <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap">
            CollateralGuard
          </span>
        </div>

        <nav aria-label="Main navigation" className="flex-1 p-4 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Account & Sync Footer */}
        <div className="p-4 border-t border-slate-200 space-y-2.5">
          {ws.authError && (
            <p className="text-xs text-red-700 leading-snug">{ws.authError}</p>
          )}
          {ws.user ? (
            <div className="space-y-2">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-slate-900 truncate">
                  {ws.user.displayName || 'Signed In'}
                </div>
                <div className="text-[11px] text-slate-500 truncate">{ws.user.email}</div>
              </div>
              <button
                type="button"
                onClick={ws.signOutUser}
                className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign Out
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              <p className="text-xs text-slate-500 leading-relaxed">
                Local workspace active. Sign in to sync positions and alert rules to the cloud.
              </p>
              <button
                type="button"
                onClick={ws.signInWithGoogle}
                className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-900 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap"
              >
                <LogIn className="w-3.5 h-3.5" />
                Sign In with Google
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileNavOpen(false)}
          />
          <div className="relative z-10 w-64 max-w-[80vw] bg-white h-full flex flex-col border-r border-slate-200">
            <div className="h-14 px-5 flex items-center justify-between border-b border-slate-200">
              <span className="font-display text-base font-bold text-slate-900">
                CollateralGuard
              </span>
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                aria-label="Close navigation menu"
                className="p-2 text-slate-500 hover:text-slate-900"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <nav aria-label="Mobile navigation" className="flex-1 p-3 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileNavOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-md transition-colors ${
                      active
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    {item.label}
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-slate-200">
              {ws.user ? (
                <button
                  type="button"
                  onClick={ws.signOutUser}
                  className="w-full px-3 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-md"
                >
                  Sign Out ({ws.user.email})
                </button>
              ) : (
                <button
                  type="button"
                  onClick={ws.signInWithGoogle}
                  className="w-full px-3 py-2 text-xs font-medium text-slate-900 border border-slate-300 rounded-md"
                >
                  Sign In with Google
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Main Workspace Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-14 lg:h-16 bg-white border-b border-slate-200 px-4 lg:px-8 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 rounded-md"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-400 hidden sm:inline">CollateralGuard</span>
              <span className="text-slate-300 hidden sm:inline" aria-hidden="true">/</span>
              <h1 className="font-semibold text-slate-900 truncate">{PAGE_TITLES[activeTab]}</h1>
            </div>
          </div>

          <div className="shrink-0">
            <button
              type="button"
              onClick={openAddModal}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Position
            </button>
          </div>
        </header>

        {ws.bannerNotice && (
          <div className="px-4 lg:px-8 pt-4">
            <div
              role="status"
              className="max-w-7xl mx-auto px-4 py-2.5 text-xs text-slate-800 bg-amber-50 border border-amber-200 rounded-md flex items-center justify-between gap-4"
            >
              <span>{ws.bannerNotice}</span>
              <button
                type="button"
                onClick={() => ws.setBannerNotice(null)}
                aria-label="Dismiss notice"
                className="text-slate-500 hover:text-slate-900 shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        <main className="flex-1 px-4 lg:px-8 py-6">
          <div className="max-w-7xl mx-auto">
            {activeTab === 'overview' && (
              <OverviewView
                btcMarket={ws.btcMarket}
                loadingPrice={ws.loadingPrice}
                simulatedBtcPrice={ws.simulatedBtcPrice}
                onChangeSimulatedPrice={ws.setSimulatedBtcPrice}
                onRefreshPrice={ws.refreshBtcPrice}
                positions={ws.positions}
                onAddPosition={openAddModal}
                onEditPosition={openEditModal}
                onDeletePosition={ws.deletePosition}
                onSendManualAlert={(pos) => ws.sendManualAlert(pos, () => setActiveTab('alerts'))}
                sendingAlertPositionId={ws.sendingAlertPositionId}
              />
            )}

            {activeTab === 'wallets' && (
              <WalletWatcherView
                wallets={ws.wallets}
                btcPriceUsd={ws.btcMarket.priceUsd}
                isAuthenticated={Boolean(ws.user)}
                onSignIn={ws.signInWithGoogle}
                onAddWallet={ws.followWallet}
                onSyncWallet={ws.syncWallet}
                onDeleteWallet={ws.deleteWallet}
                onPromoteWalletToPosition={(wallet) =>
                  ws.promoteWalletToPosition(wallet, () => setActiveTab('overview'))
                }
                syncingWalletId={ws.syncingWalletId}
              />
            )}

            {activeTab === 'calculator' && (
              <CalculatorView
                liveBtcPriceUsd={ws.btcMarket.priceUsd}
                onSaveAsPosition={async (data) => {
                  await ws.savePosition(data);
                }}
              />
            )}

            {activeTab === 'alerts' && (
              <AlertsView
                alertConfig={ws.alertConfig}
                channelStatus={ws.channelStatus}
                positions={ws.positions}
                alertLogs={ws.alertLogs}
                isAuthenticated={Boolean(ws.user)}
                onSignIn={ws.signInWithGoogle}
                onSaveConfig={ws.saveAlertConfig}
                onDispatchTestAlert={ws.dispatchTestAlert}
              />
            )}
          </div>
        </main>
      </div>

      <PositionModal
        isOpen={modalOpen}
        editingPosition={editingPosition}
        btcPriceUsd={ws.simulatedBtcPrice ?? ws.btcMarket.priceUsd}
        onClose={() => {
          setModalOpen(false);
          setEditingPosition(null);
        }}
        onSave={ws.savePosition}
      />
    </div>
  );
}
