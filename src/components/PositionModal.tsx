import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import {
  PROTOCOL_PRESETS,
  type BorrowPosition,
  type PositionNetwork,
  type ProtocolId,
} from '../core/domain/entities';
import { calculatePositionRisk, formatPct, formatUsd } from '../core/domain/riskCalculator';
import { isValidAnyWalletAddress } from '../core/domain/validators';

interface Props {
  isOpen: boolean;
  editingPosition: BorrowPosition | null;
  btcPriceUsd: number;
  onClose: () => void;
  onSave: (
    data: Omit<BorrowPosition, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>,
    existingId?: string
  ) => Promise<void>;
}

export function PositionModal({
  isOpen,
  editingPosition,
  btcPriceUsd,
  onClose,
  onSave,
}: Props) {
  const [name, setName] = useState('');
  const [protocol, setProtocol] = useState<ProtocolId>('aave_v3');
  const [network, setNetwork] = useState<PositionNetwork>('ethereum');
  const [walletAddress, setWalletAddress] = useState('');
  const [collateralBtc, setCollateralBtc] = useState('1.5');
  const [borrowedUsd, setBorrowedUsd] = useState('70000');
  const [liquidationLtvPct, setLiquidationLtvPct] = useState('78');
  const [marginCallLtvPct, setMarginCallLtvPct] = useState('68');
  const [alertBufferPct, setAlertBufferPct] = useState('10');
  const [borrowApyPct, setBorrowApyPct] = useState('5.4');
  const [alertsEnabled, setAlertsEnabled] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    if (editingPosition) {
      setName(editingPosition.name);
      setProtocol(editingPosition.protocol);
      setNetwork(editingPosition.network);
      setWalletAddress(editingPosition.walletAddress);
      setCollateralBtc(String(editingPosition.collateralBtc));
      setBorrowedUsd(String(editingPosition.borrowedUsd));
      setLiquidationLtvPct(String(editingPosition.liquidationLtvPct));
      setMarginCallLtvPct(String(editingPosition.marginCallLtvPct));
      setAlertBufferPct(String(editingPosition.alertBufferPct));
      setBorrowApyPct(String(editingPosition.borrowApyPct));
      setAlertsEnabled(editingPosition.alertsEnabled);
    } else {
      const defaultDebt = Math.max(5_000, Math.round((1.5 * btcPriceUsd * 0.5) / 500) * 500);
      setName('');
      setProtocol('aave_v3');
      setNetwork('ethereum');
      setWalletAddress('');
      setCollateralBtc('1.5');
      setBorrowedUsd(String(defaultDebt));
      setLiquidationLtvPct('78');
      setMarginCallLtvPct('68');
      setAlertBufferPct('10');
      setBorrowApyPct('5.4');
      setAlertsEnabled(true);
    }
  }, [isOpen, editingPosition]);

  if (!isOpen) return null;

  const handleProtocolChange = (nextProtocol: ProtocolId) => {
    setProtocol(nextProtocol);
    const preset = PROTOCOL_PRESETS.find((p) => p.id === nextProtocol);
    if (preset && !editingPosition) {
      setNetwork(preset.defaultNetwork);
      setLiquidationLtvPct(String(preset.defaultLiquidationLtvPct));
      setMarginCallLtvPct(String(preset.defaultMarginCallLtvPct));
      setBorrowApyPct(String(preset.defaultBorrowApyPct));
    }
  };

  const parsedCollateral = Number(collateralBtc);
  const parsedDebt = Number(borrowedUsd);
  const parsedLiqLtv = Number(liquidationLtvPct);
  const parsedMcLtv = Number(marginCallLtvPct);
  const parsedBuffer = Number(alertBufferPct);
  const parsedApy = Number(borrowApyPct);

  const preview =
    Number.isFinite(parsedCollateral) &&
    parsedCollateral > 0 &&
    Number.isFinite(parsedDebt) &&
    parsedDebt >= 0 &&
    Number.isFinite(parsedLiqLtv) &&
    parsedLiqLtv > 1 &&
    Number.isFinite(parsedMcLtv) &&
    parsedMcLtv > 1
      ? calculatePositionRisk(
          {
            collateralBtc: parsedCollateral,
            borrowedUsd: parsedDebt,
            liquidationLtvPct: parsedLiqLtv,
            marginCallLtvPct: Math.min(parsedMcLtv, parsedLiqLtv),
            alertBufferPct: Number.isFinite(parsedBuffer) ? parsedBuffer : 10,
          },
          btcPriceUsd
        )
      : null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedName = name.trim();
    if (!trimmedName || trimmedName.length > 80) {
      setError('Enter a position name (1 to 80 characters).');
      return;
    }
    if (!Number.isFinite(parsedCollateral) || parsedCollateral <= 0) {
      setError('Collateral BTC must be greater than 0.');
      return;
    }
    if (!Number.isFinite(parsedDebt) || parsedDebt < 0) {
      setError('Borrowed USD must be 0 or greater.');
      return;
    }
    if (!Number.isFinite(parsedLiqLtv) || parsedLiqLtv <= 1 || parsedLiqLtv > 99.5) {
      setError('Liquidation LTV must be between 2% and 99.5%.');
      return;
    }
    if (!Number.isFinite(parsedMcLtv) || parsedMcLtv <= 1 || parsedMcLtv > parsedLiqLtv) {
      setError('Margin Call LTV must be greater than 1% and less than or equal to Liquidation LTV.');
      return;
    }
    if (!Number.isFinite(parsedBuffer) || parsedBuffer < 0 || parsedBuffer > 50) {
      setError('Alert Buffer must be between 0% and 50%.');
      return;
    }
    if (!Number.isFinite(parsedApy) || parsedApy < 0 || parsedApy > 200) {
      setError('Borrow APY must be between 0% and 200%.');
      return;
    }
    const trimmedWallet = walletAddress.trim();
    if (trimmedWallet && !isValidAnyWalletAddress(trimmedWallet)) {
      setError('Wallet address must be a valid EVM (0x...) or Bitcoin (bc1.../1.../3...) address.');
      return;
    }

    setSubmitting(true);
    try {
      await onSave(
        {
          name: trimmedName,
          protocol,
          network,
          walletAddress: trimmedWallet,
          collateralBtc: parsedCollateral,
          borrowedUsd: parsedDebt,
          liquidationLtvPct: parsedLiqLtv,
          marginCallLtvPct: parsedMcLtv,
          alertBufferPct: parsedBuffer,
          borrowApyPct: parsedApy,
          alertsEnabled,
          source: editingPosition?.source ?? 'manual',
        },
        editingPosition?.id
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save position.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="position-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-lg w-full max-w-2xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <h2 id="position-modal-title" className="text-base font-semibold text-slate-900">
            {editingPosition ? 'Edit Borrowing Position' : 'Add Borrowing Position'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          {error && (
            <div role="alert" className="px-3.5 py-2.5 text-sm text-red-700 bg-red-50 border border-red-200 rounded-md">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label htmlFor="pos-name" className="block text-xs font-medium text-slate-700 mb-1.5">
                Position Label
              </label>
              <input
                id="pos-name"
                type="text"
                required
                maxLength={80}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Ledn Vault #2 or Aave v3 WBTC"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-600/30 focus:border-amber-700"
              />
            </div>

            <div>
              <label htmlFor="pos-protocol" className="block text-xs font-medium text-slate-700 mb-1.5">
                Protocol / Lender Preset
              </label>
              <select
                id="pos-protocol"
                value={protocol}
                onChange={(e) => handleProtocolChange(e.target.value as ProtocolId)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-600/30 focus:border-amber-700"
              >
                {PROTOCOL_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="pos-network" className="block text-xs font-medium text-slate-700 mb-1.5">
                Network / Custody
              </label>
              <select
                id="pos-network"
                value={network}
                onChange={(e) => setNetwork(e.target.value as PositionNetwork)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-600/30 focus:border-amber-700"
              >
                <option value="ethereum">Ethereum</option>
                <option value="arbitrum">Arbitrum</option>
                <option value="base">Base</option>
                <option value="polygon">Polygon</option>
                <option value="bitcoin">Bitcoin</option>
                <option value="cefi">Custodial / CeFi</option>
              </select>
            </div>

            <div>
              <label htmlFor="pos-collateral" className="block text-xs font-medium text-slate-700 mb-1.5">
                Bitcoin Collateral (BTC)
              </label>
              <input
                id="pos-collateral"
                type="number"
                step="any"
                min="0.0001"
                required
                value={collateralBtc}
                onChange={(e) => setCollateralBtc(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-600/30 focus:border-amber-700"
              />
            </div>

            <div>
              <label htmlFor="pos-borrowed" className="block text-xs font-medium text-slate-700 mb-1.5">
                Borrowed Amount (USD / Stablecoin)
              </label>
              <input
                id="pos-borrowed"
                type="number"
                step="any"
                min="0"
                required
                value={borrowedUsd}
                onChange={(e) => setBorrowedUsd(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-600/30 focus:border-amber-700"
              />
            </div>

            <div>
              <label htmlFor="pos-liq-ltv" className="block text-xs font-medium text-slate-700 mb-1.5">
                Liquidation Threshold LTV (%)
              </label>
              <input
                id="pos-liq-ltv"
                type="number"
                step="0.1"
                min="2"
                max="99.5"
                required
                value={liquidationLtvPct}
                onChange={(e) => setLiquidationLtvPct(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-600/30 focus:border-amber-700"
              />
            </div>

            <div>
              <label htmlFor="pos-mc-ltv" className="block text-xs font-medium text-slate-700 mb-1.5">
                Margin Call Warning LTV (%)
              </label>
              <input
                id="pos-mc-ltv"
                type="number"
                step="0.1"
                min="2"
                max="99"
                required
                value={marginCallLtvPct}
                onChange={(e) => setMarginCallLtvPct(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-600/30 focus:border-amber-700"
              />
            </div>

            <div>
              <label htmlFor="pos-buffer" className="block text-xs font-medium text-slate-700 mb-1.5">
                Alert Proximity Buffer (% above Liq)
              </label>
              <input
                id="pos-buffer"
                type="number"
                step="0.5"
                min="0"
                max="50"
                required
                value={alertBufferPct}
                onChange={(e) => setAlertBufferPct(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-600/30 focus:border-amber-700"
              />
            </div>

            <div>
              <label htmlFor="pos-apy" className="block text-xs font-medium text-slate-700 mb-1.5">
                Borrow Interest Rate (% APY)
              </label>
              <input
                id="pos-apy"
                type="number"
                step="0.1"
                min="0"
                max="200"
                value={borrowApyPct}
                onChange={(e) => setBorrowApyPct(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-600/30 focus:border-amber-700"
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="pos-wallet" className="block text-xs font-medium text-slate-700 mb-1.5">
                Linked Wallet Address (Optional)
              </label>
              <input
                id="pos-wallet"
                type="text"
                value={walletAddress}
                onChange={(e) => setWalletAddress(e.target.value)}
                placeholder="0x... or bc1..."
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-600/30 focus:border-amber-700"
              />
            </div>
          </div>

          {/* Instant Calculation Preview */}
          {preview && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-4 border-t border-slate-200">
              <div>
                <div className="text-xs text-slate-500">Exact Liquidation</div>
                <div className="text-sm font-mono font-semibold text-red-700 mt-0.5">
                  {formatUsd(preview.liquidationPriceUsd)}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Margin Call Price</div>
                <div className="text-sm font-mono font-semibold text-amber-700 mt-0.5">
                  {formatUsd(preview.marginCallPriceUsd)}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Current LTV</div>
                <div className="text-sm font-mono font-semibold text-slate-900 mt-0.5">
                  {formatPct(preview.currentLtvPct)}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Health Factor</div>
                <div className="text-sm font-mono font-semibold text-slate-900 mt-0.5">
                  {Number.isFinite(preview.healthFactor) ? preview.healthFactor.toFixed(2) : '∞'}
                </div>
              </div>
            </div>
          )}

          <label className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={alertsEnabled}
              onChange={(e) => setAlertsEnabled(e.target.checked)}
              className="w-4 h-4 rounded border-slate-300 accent-amber-700"
            />
            Enable Telegram and Email proximity alerts for this position
          </label>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              {submitting ? 'Saving...' : editingPosition ? 'Save Changes' : 'Save Position'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
