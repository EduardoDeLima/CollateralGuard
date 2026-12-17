import React, { useState } from 'react';
import { ArrowUpRight, Plus, RefreshCw, Trash2 } from 'lucide-react';
import {
  NETWORK_LABELS,
  type WalletNetwork,
  type WatchedWallet,
} from '../core/domain/entities';
import {
  calculatePositionRisk,
  formatBtc,
  formatUsd,
  shortenAddress,
} from '../core/domain/riskCalculator';
import { isValidWalletAddressForNetwork } from '../core/domain/validators';

interface Props {
  wallets: WatchedWallet[];
  btcPriceUsd: number;
  isAuthenticated: boolean;
  onSignIn: () => void;
  onAddWallet: (input: {
    label: string;
    address: string;
    network: WalletNetwork;
    autoSync: boolean;
  }) => Promise<void>;
  onSyncWallet: (wallet: WatchedWallet) => Promise<void>;
  onDeleteWallet: (wallet: WatchedWallet) => Promise<void>;
  onPromoteWalletToPosition: (wallet: WatchedWallet) => Promise<void>;
  syncingWalletId: string | null;
}

const SAMPLE_WALLETS: { label: string; address: string; network: WalletNetwork }[] = [
  {
    label: 'Ethereum Aave WBTC Sample',
    address: '0x464C71f6c2F760DdA6093dCB91C24c39e5d6e18c',
    network: 'ethereum',
  },
  {
    label: 'Base cbBTC Sample',
    address: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913',
    network: 'base',
  },
  {
    label: 'Bitcoin Mainnet Cold Vault',
    address: 'bc1qgdjqv0av3q56jvd82tkdjpy7gdp9ut8tlqmgrpmv24sq90ecnvqqjwvw97',
    network: 'bitcoin',
  },
];

export function WalletWatcherView({
  wallets,
  btcPriceUsd,
  isAuthenticated,
  onSignIn,
  onAddWallet,
  onSyncWallet,
  onDeleteWallet,
  onPromoteWalletToPosition,
  syncingWalletId,
}: Props) {
  const [label, setLabel] = useState('');
  const [address, setAddress] = useState('');
  const [network, setNetwork] = useState<WalletNetwork>('ethereum');
  const [autoSync, setAutoSync] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setStatusNotice(null);

    const trimmedLabel = label.trim();
    const trimmedAddress = address.trim();

    if (!trimmedLabel || trimmedLabel.length > 60) {
      setError('Enter a wallet label (1 to 60 characters).');
      return;
    }
    if (!isValidWalletAddressForNetwork(trimmedAddress, network)) {
      setError(
        network === 'bitcoin'
          ? 'Enter a valid Bitcoin mainnet address starting with bc1, 1, or 3.'
          : 'Enter a valid 42-character EVM address starting with 0x.'
      );
      return;
    }

    setSubmitting(true);
    try {
      await onAddWallet({
        label: trimmedLabel,
        address: trimmedAddress,
        network,
        autoSync,
      });
      setLabel('');
      setAddress('');
      setStatusNotice(`Started following ${trimmedLabel} on ${NETWORK_LABELS[network]}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to scan wallet.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Add Wallet Address Form */}
      <section aria-label="Follow Wallet Address" className="bg-white border border-slate-200 rounded-lg p-6">
        <div className="max-w-3xl">
          <h2 className="text-base font-semibold text-slate-900">
            Follow On-Chain Wallet Address
          </h2>
          <p className="text-xs text-slate-500 mt-1 leading-relaxed">
            Monitor specific EVM wallets (Ethereum, Arbitrum, Base, Polygon) by reading live Aave v3 pool debt,
            liquidation thresholds, and WBTC/cbBTC collateral balances—or follow native Bitcoin addresses via Mempool.space.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {!isAuthenticated && (
            <div className="px-3.5 py-2.5 text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-md flex flex-wrap items-center justify-between gap-3">
              <span>Sign in with Google to run live on-chain RPC scans and sync followed wallets.</span>
              <button
                type="button"
                onClick={onSignIn}
                className="px-3 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors whitespace-nowrap"
              >
                Sign In with Google
              </button>
            </div>
          )}
          {error && (
            <div role="alert" className="px-3.5 py-2.5 text-sm text-red-700 bg-red-50 border border-red-200 rounded-md">
              {error}
            </div>
          )}
          {statusNotice && (
            <div role="status" className="px-3.5 py-2.5 text-sm text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md">
              {statusNotice}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
            <div className="md:col-span-3">
              <label htmlFor="wallet-label" className="block text-xs font-medium text-slate-700 mb-1.5">
                Wallet Label
              </label>
              <input
                id="wallet-label"
                type="text"
                maxLength={60}
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="e.g. Arbitrum Aave Vault"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-600/30 focus:border-amber-700"
              />
            </div>

            <div className="md:col-span-3">
              <label htmlFor="wallet-network" className="block text-xs font-medium text-slate-700 mb-1.5">
                Blockchain Network
              </label>
              <select
                id="wallet-network"
                value={network}
                onChange={(e) => setNetwork(e.target.value as WalletNetwork)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-600/30 focus:border-amber-700"
              >
                <option value="ethereum">Ethereum (Aave v3 / WBTC)</option>
                <option value="arbitrum">Arbitrum (Aave v3 / WBTC)</option>
                <option value="base">Base (Aave v3 / cbBTC)</option>
                <option value="polygon">Polygon (Aave v3 / WBTC)</option>
                <option value="bitcoin">Bitcoin Mainnet (BTC Vault)</option>
              </select>
            </div>

            <div className="md:col-span-6">
              <label htmlFor="wallet-address" className="block text-xs font-medium text-slate-700 mb-1.5">
                Wallet Address
              </label>
              <input
                id="wallet-address"
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder={network === 'bitcoin' ? 'bc1q...' : '0x...'}
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-600/30 focus:border-amber-700"
              />
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-1">
            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={autoSync}
                onChange={(e) => setAutoSync(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 accent-amber-700"
              />
              Auto-sync on-chain balances to Monitored Positions
            </label>

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              {submitting ? 'Scanning On-Chain...' : 'Watch & Scan Wallet'}
            </button>
          </div>
        </form>

        {/* Quick Sample Address Fillers */}
        <div className="mt-5 pt-4 border-t border-slate-100 flex flex-wrap items-center gap-2 text-xs text-slate-500">
          <span>Quick test addresses:</span>
          {SAMPLE_WALLETS.map((sample) => (
            <button
              key={sample.address}
              type="button"
              onClick={() => {
                setLabel(sample.label);
                setNetwork(sample.network);
                setAddress(sample.address);
                setError(null);
              }}
              className="px-2.5 py-1 text-xs text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap"
            >
              {sample.label}
            </button>
          ))}
        </div>
      </section>

      {/* Watched Wallets Table */}
      <section aria-label="Watched Wallets" className="bg-white border border-slate-200 rounded-lg">
        <div className="p-5 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Followed Wallets ({wallets.length})
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              On-chain collateral and debt snapshots fetched via public RPC and Mempool feeds.
            </p>
          </div>
        </div>

        {wallets.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm font-medium text-slate-800">No wallets followed yet</p>
            <p className="text-xs text-slate-500 mt-1">
              Add an Ethereum, Arbitrum, Base, Polygon, or Bitcoin address above to start automated on-chain tracking.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] font-semibold text-slate-500 bg-slate-50/70">
                  <th className="py-3 pl-5 pr-3">Wallet / Network</th>
                  <th className="py-3 px-3 text-right">Detected Collateral</th>
                  <th className="py-3 px-3 text-right">On-Chain Debt</th>
                  <th className="py-3 px-3 text-right">Est. Liquidation BTC</th>
                  <th className="py-3 px-3 text-right">Health Factor</th>
                  <th className="py-3 px-3">Last Synced</th>
                  <th className="py-3 pl-3 pr-5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {wallets.map((wallet) => {
                  const estRisk =
                    wallet.lastCollateralBtc > 0 && wallet.lastDebtUsd > 0
                      ? calculatePositionRisk(
                          {
                            collateralBtc: wallet.lastCollateralBtc,
                            borrowedUsd: wallet.lastDebtUsd,
                            liquidationLtvPct: wallet.lastLiquidationLtvPct || 78,
                            marginCallLtvPct: Math.max(50, (wallet.lastLiquidationLtvPct || 78) - 10),
                            alertBufferPct: 10,
                          },
                          btcPriceUsd
                        )
                      : null;

                  const syncedDate = wallet.lastSyncedAt
                    ? new Date(wallet.lastSyncedAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })
                    : 'Never';

                  return (
                    <tr key={wallet.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3.5 pl-5 pr-3">
                        <div className="font-medium text-slate-900">{wallet.label}</div>
                        <div className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-1.5">
                          <span className="font-mono">{shortenAddress(wallet.address)}</span>
                          <span aria-hidden="true">·</span>
                          <span>{NETWORK_LABELS[wallet.network]}</span>
                          {wallet.dataSource && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>
                                {wallet.dataSource === 'live_rpc'
                                  ? 'Live RPC'
                                  : wallet.dataSource === 'mempool_api'
                                  ? 'Mempool API'
                                  : 'Cached'}
                              </span>
                            </>
                          )}
                        </div>
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono">
                        <div className="font-medium text-slate-900">
                          {formatBtc(wallet.lastCollateralBtc)}
                        </div>
                        <div className="text-xs text-slate-500">
                          {formatUsd(wallet.lastCollateralBtc * btcPriceUsd)}
                        </div>
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono">
                        <div className="font-medium text-slate-900">
                          {formatUsd(wallet.lastDebtUsd)}
                        </div>
                        <div className="text-xs text-slate-500">
                          Liq LTV {wallet.lastLiquidationLtvPct || 78}%
                        </div>
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono">
                        <div className="font-semibold text-red-700">
                          {estRisk ? formatUsd(estRisk.liquidationPriceUsd) : '—'}
                        </div>
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono">
                        <div className="font-medium text-slate-900">
                          {estRisk && Number.isFinite(estRisk.healthFactor)
                            ? estRisk.healthFactor.toFixed(2)
                            : wallet.lastHealthFactor > 0
                            ? wallet.lastHealthFactor.toFixed(2)
                            : '—'}
                        </div>
                      </td>
                      <td className="py-3.5 px-3 text-xs font-mono text-slate-500">
                        {syncedDate}
                      </td>
                      <td className="py-3.5 pl-3 pr-5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onSyncWallet(wallet)}
                            disabled={syncingWalletId === wallet.id}
                            aria-label={`Sync ${wallet.label}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap"
                          >
                            <RefreshCw
                              className={`w-3.5 h-3.5 ${
                                syncingWalletId === wallet.id ? 'animate-spin' : ''
                              }`}
                            />
                            Sync
                          </button>
                          <button
                            type="button"
                            onClick={() => onPromoteWalletToPosition(wallet)}
                            aria-label={`Track ${wallet.label} as monitored position`}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-amber-900 bg-amber-50 border border-amber-300 rounded-md hover:bg-amber-100 transition-colors whitespace-nowrap"
                          >
                            Track
                            <ArrowUpRight className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteWallet(wallet)}
                            aria-label={`Remove wallet ${wallet.label}`}
                            className="p-1.5 text-slate-500 hover:text-red-700 hover:bg-red-50 rounded-md transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
