import { useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import {
  PROTOCOL_PRESETS,
  type BorrowPosition,
  type ProtocolId,
} from '../core/domain/entities';
import {
  calculateInterestDrift,
  calculatePositionRisk,
  calculateRemediation,
  formatBtc,
  formatPct,
  formatUsd,
} from '../core/domain/riskCalculator';

interface Props {
  liveBtcPriceUsd: number;
  onSaveAsPosition: (
    data: Omit<BorrowPosition, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
  ) => Promise<void>;
}

export function CalculatorView({ liveBtcPriceUsd, onSaveAsPosition }: Props) {
  const defaultDebt = Math.max(5_000, Math.round((2.0 * liveBtcPriceUsd * 0.5) / 1000) * 1000);
  const defaultTargetLiq = Math.max(5_000, Math.round((liveBtcPriceUsd * 0.55) / 1000) * 1000);

  const [protocol, setProtocol] = useState<ProtocolId>('aave_v3');
  const [collateralBtc, setCollateralBtc] = useState(2.0);
  const [borrowedUsd, setBorrowedUsd] = useState(defaultDebt);
  const [liquidationLtvPct, setLiquidationLtvPct] = useState(78);
  const [marginCallLtvPct, setMarginCallLtvPct] = useState(68);
  const [borrowApyPct, setBorrowApyPct] = useState(5.4);
  const [modelBtcPrice, setModelBtcPrice] = useState(Math.round(liveBtcPriceUsd));
  const [targetLiqPrice, setTargetLiqPrice] = useState(defaultTargetLiq);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const selectedPreset = PROTOCOL_PRESETS.find((p) => p.id === protocol) ?? PROTOCOL_PRESETS[0];

  const handlePresetSelect = (id: ProtocolId) => {
    setProtocol(id);
    const preset = PROTOCOL_PRESETS.find((p) => p.id === id);
    if (preset) {
      setLiquidationLtvPct(preset.defaultLiquidationLtvPct);
      setMarginCallLtvPct(preset.defaultMarginCallLtvPct);
      setBorrowApyPct(preset.defaultBorrowApyPct);
    }
  };

  const risk = useMemo(
    () =>
      calculatePositionRisk(
        {
          collateralBtc,
          borrowedUsd,
          liquidationLtvPct,
          marginCallLtvPct: Math.min(marginCallLtvPct, liquidationLtvPct),
          alertBufferPct: 10,
        },
        modelBtcPrice
      ),
    [collateralBtc, borrowedUsd, liquidationLtvPct, marginCallLtvPct, modelBtcPrice]
  );

  const remediation = useMemo(
    () =>
      calculateRemediation(
        collateralBtc,
        borrowedUsd,
        liquidationLtvPct,
        targetLiqPrice,
        modelBtcPrice
      ),
    [collateralBtc, borrowedUsd, liquidationLtvPct, targetLiqPrice, modelBtcPrice]
  );

  const driftSchedule = useMemo(
    () =>
      [30, 90, 180, 365].map((days) =>
        calculateInterestDrift(
          collateralBtc,
          borrowedUsd,
          liquidationLtvPct,
          Math.min(marginCallLtvPct, liquidationLtvPct),
          borrowApyPct,
          days
        )
      ),
    [collateralBtc, borrowedUsd, liquidationLtvPct, marginCallLtvPct, borrowApyPct]
  );

  const handleSave = async () => {
    setSaving(true);
    setSavedNotice(null);
    try {
      await onSaveAsPosition({
        name: `${selectedPreset.label.split(' ')[0]} ${collateralBtc} BTC Loan`,
        protocol,
        network: selectedPreset.defaultNetwork,
        walletAddress: '',
        collateralBtc,
        borrowedUsd,
        liquidationLtvPct,
        marginCallLtvPct: Math.min(marginCallLtvPct, liquidationLtvPct),
        alertBufferPct: 10,
        borrowApyPct,
        alertsEnabled: true,
        source: 'manual',
      });
      setSavedNotice('Position added to your Monitored Positions dashboard.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Inputs Column */}
        <section
          aria-label="Loan Parameters"
          className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-6 space-y-5"
        >
          <div>
            <h2 className="text-base font-semibold text-slate-900">Borrowing Parameters</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Choose a lender preset or customize LTV thresholds and APY.
            </p>
          </div>

          <div>
            <label htmlFor="calc-protocol" className="block text-xs font-medium text-slate-700 mb-1.5">
              Lender / Protocol Preset
            </label>
            <select
              id="calc-protocol"
              value={protocol}
              onChange={(e) => handlePresetSelect(e.target.value as ProtocolId)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-600/30 focus:border-amber-700"
            >
              {PROTOCOL_PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
            <p className="text-xs text-slate-500 mt-1.5 leading-relaxed">{selectedPreset.notes}</p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="calc-btc" className="block text-xs font-medium text-slate-700 mb-1.5">
                Collateral (BTC)
              </label>
              <input
                id="calc-btc"
                type="number"
                step="0.05"
                min="0.01"
                value={collateralBtc}
                onChange={(e) => setCollateralBtc(Math.max(0.01, Number(e.target.value) || 0.01))}
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-600/30 focus:border-amber-700"
              />
            </div>

            <div>
              <label htmlFor="calc-debt" className="block text-xs font-medium text-slate-700 mb-1.5">
                Borrowed Debt (USD)
              </label>
              <input
                id="calc-debt"
                type="number"
                step="1000"
                min="0"
                value={borrowedUsd}
                onChange={(e) => setBorrowedUsd(Math.max(0, Number(e.target.value) || 0))}
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-600/30 focus:border-amber-700"
              />
            </div>

            <div>
              <label htmlFor="calc-liq-ltv" className="block text-xs font-medium text-slate-700 mb-1.5">
                Liquidation LTV (%)
              </label>
              <input
                id="calc-liq-ltv"
                type="number"
                step="0.5"
                min="5"
                max="99"
                value={liquidationLtvPct}
                onChange={(e) => setLiquidationLtvPct(Math.min(99, Math.max(5, Number(e.target.value) || 78)))}
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-600/30 focus:border-amber-700"
              />
            </div>

            <div>
              <label htmlFor="calc-mc-ltv" className="block text-xs font-medium text-slate-700 mb-1.5">
                Margin Call LTV (%)
              </label>
              <input
                id="calc-mc-ltv"
                type="number"
                step="0.5"
                min="5"
                max={liquidationLtvPct}
                value={marginCallLtvPct}
                onChange={(e) =>
                  setMarginCallLtvPct(Math.min(liquidationLtvPct, Math.max(5, Number(e.target.value) || 68)))
                }
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-600/30 focus:border-amber-700"
              />
            </div>

            <div>
              <label htmlFor="calc-apy" className="block text-xs font-medium text-slate-700 mb-1.5">
                Borrow APY (%)
              </label>
              <input
                id="calc-apy"
                type="number"
                step="0.1"
                min="0"
                max="100"
                value={borrowApyPct}
                onChange={(e) => setBorrowApyPct(Math.max(0, Number(e.target.value) || 0))}
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-600/30 focus:border-amber-700"
              />
            </div>

            <div>
              <label htmlFor="calc-spot" className="block text-xs font-medium text-slate-700 mb-1.5">
                Reference BTC Price ($)
              </label>
              <input
                id="calc-spot"
                type="number"
                step="500"
                min="1000"
                value={modelBtcPrice}
                onChange={(e) => setModelBtcPrice(Math.max(1000, Number(e.target.value) || liveBtcPriceUsd))}
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-600/30 focus:border-amber-700"
              />
            </div>
          </div>

          {savedNotice && (
            <div role="status" className="px-3.5 py-2.5 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md">
              {savedNotice}
            </div>
          )}

          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-50 transition-colors"
          >
            <Plus className="w-4 h-4" />
            {saving ? 'Saving...' : 'Save to Monitored Positions'}
          </button>
        </section>

        {/* Right Computed Output Column */}
        <div className="lg:col-span-7 space-y-6">
          {/* Exact Calculated Thresholds */}
          <section
            aria-label="Calculated Liquidation Outputs"
            className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-200"
          >
            <div className="p-6 grid grid-cols-1 sm:grid-cols-2 gap-6">
              <div>
                <div className="text-xs font-medium text-slate-500">Exact Liquidation BTC Price</div>
                <div
                  data-testid="calc-liquidation-price"
                  className="mt-1.5 text-3xl font-mono font-bold text-red-700"
                >
                  {formatUsd(risk.liquidationPriceUsd)}
                </div>
                <div className="mt-1 text-xs font-mono text-slate-500">
                  {risk.distanceToLiquidationPct >= 0
                    ? `${formatPct(risk.distanceToLiquidationPct)} drop (${formatUsd(risk.distanceToLiquidationUsd)}) from reference`
                    : 'Currently below liquidation price'}
                </div>
              </div>

              <div>
                <div className="text-xs font-medium text-slate-500">Exact Margin Call BTC Price</div>
                <div
                  data-testid="calc-margin-call-price"
                  className="mt-1.5 text-3xl font-mono font-bold text-amber-800"
                >
                  {formatUsd(risk.marginCallPriceUsd)}
                </div>
                <div className="mt-1 text-xs font-mono text-slate-500">
                  Triggers at {Math.min(marginCallLtvPct, liquidationLtvPct)}% LTV
                </div>
              </div>
            </div>

            <div className="px-6 py-4 grid grid-cols-3 gap-4 bg-slate-50/50">
              <div>
                <div className="text-xs text-slate-500">Current LTV</div>
                <div className="text-sm font-mono font-semibold text-slate-900 mt-0.5">
                  {formatPct(risk.currentLtvPct)}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Health Factor</div>
                <div className="text-sm font-mono font-semibold text-slate-900 mt-0.5">
                  {Number.isFinite(risk.healthFactor) ? risk.healthFactor.toFixed(2) : '∞'}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Net Equity</div>
                <div className="text-sm font-mono font-semibold text-slate-900 mt-0.5">
                  {formatUsd(risk.equityUsd)}
                </div>
              </div>
            </div>
          </section>

          {/* Safety Remediation Planner */}
          <section aria-label="Safety Remediation Planner" className="bg-white border border-slate-200 rounded-lg p-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">Safety Remediation Planner</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Choose a safer target liquidation price to see exact debt repayment or collateral top-up needed.
                </p>
              </div>
              <div className="w-40 shrink-0">
                <label htmlFor="calc-target-liq" className="block text-[11px] font-medium text-slate-500 mb-1">
                  Target Liq Price ($)
                </label>
                <input
                  id="calc-target-liq"
                  type="number"
                  step="1000"
                  min="5000"
                  value={targetLiqPrice}
                  onChange={(e) => setTargetLiqPrice(Math.max(1000, Number(e.target.value) || 1000))}
                  className="w-full px-3 py-1.5 text-sm font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-600/30 focus:border-amber-700"
                />
              </div>
            </div>

            <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-6">
              <div>
                <div className="text-xs font-medium text-slate-500">Option A: Repay USD Debt</div>
                <div data-testid="remediation-repay-usd" className="mt-1 text-xl font-mono font-bold text-slate-900">
                  {formatUsd(remediation.repayDebtUsd)}
                </div>
                <p className="text-xs text-slate-500 mt-1">
                  {remediation.repayDebtUsd > 0
                    ? `Reduces debt to ${formatUsd(Math.max(0, borrowedUsd - remediation.repayDebtUsd))} while keeping ${formatBtc(collateralBtc)}.`
                    : 'Current liquidation price is already at or below your target.'}
                </p>
              </div>

              <div className="sm:pl-6 sm:border-l sm:border-slate-200">
                <div className="text-xs font-medium text-slate-500">Option B: Deposit Additional BTC</div>
                <div data-testid="remediation-add-btc" className="mt-1 text-xl font-mono font-bold text-slate-900">
                  +{formatBtc(remediation.addCollateralBtc)}
                </div>
                <p className="text-xs text-slate-500 mt-1">
                  {remediation.addCollateralBtc > 0
                    ? `Approx. ${formatUsd(remediation.addCollateralUsd)} at reference BTC price.`
                    : 'No additional BTC collateral required for this target.'}
                </p>
              </div>
            </div>
          </section>

          {/* Interest Accrual Drift Schedule */}
          <section aria-label="Interest Accrual Drift" className="bg-white border border-slate-200 rounded-lg">
            <div className="p-5 border-b border-slate-200">
              <h3 className="text-sm font-semibold text-slate-900">
                Interest Accrual Drift ({borrowApyPct.toFixed(1)}% APY)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Compounding borrow interest gradually raises your exact margin call and liquidation BTC prices.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-[11px] font-semibold text-slate-500 bg-slate-50/70">
                    <th className="py-2.5 pl-5 pr-3">Horizon</th>
                    <th className="py-2.5 px-3 text-right">Accrued Interest</th>
                    <th className="py-2.5 px-3 text-right">Projected Debt</th>
                    <th className="py-2.5 px-3 text-right">Projected Margin Call</th>
                    <th className="py-2.5 pl-3 pr-5 text-right">Projected Liquidation</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs font-mono">
                  {driftSchedule.map((row) => (
                    <tr key={row.days}>
                      <td className="py-3 pl-5 pr-3 font-sans font-medium text-slate-800">
                        {row.days} days
                      </td>
                      <td className="py-3 px-3 text-right text-slate-600">
                        +{formatUsd(row.accruedInterestUsd)}
                      </td>
                      <td className="py-3 px-3 text-right text-slate-900 font-medium">
                        {formatUsd(row.projectedDebtUsd)}
                      </td>
                      <td className="py-3 px-3 text-right text-amber-800 font-medium">
                        {formatUsd(row.projectedMarginCallPriceUsd)}
                      </td>
                      <td className="py-3 pl-3 pr-5 text-right text-red-700 font-semibold">
                        {formatUsd(row.projectedLiquidationPriceUsd)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
