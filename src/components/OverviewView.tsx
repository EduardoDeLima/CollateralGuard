import { useMemo, useState } from 'react';
import {
  BellRing,
  Pencil,
  RefreshCw,
  Search,
  Trash2,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import {
  NETWORK_LABELS,
  PROTOCOL_LABELS,
  type BorrowPosition,
  type BtcMarketData,
  type RiskStatus,
} from '../core/domain/entities';
import {
  calculatePositionRisk,
  formatBtc,
  formatPct,
  formatUsd,
  shortenAddress,
  summarizePortfolio,
} from '../core/domain/riskCalculator';
import { LiquidationLadderChart } from './LiquidationLadderChart';

interface Props {
  btcMarket: BtcMarketData;
  loadingPrice: boolean;
  simulatedBtcPrice: number | null;
  onChangeSimulatedPrice: (price: number | null) => void;
  onRefreshPrice: () => void;
  positions: BorrowPosition[];
  onAddPosition: () => void;
  onEditPosition: (pos: BorrowPosition) => void;
  onDeletePosition: (pos: BorrowPosition) => void;
  onSendManualAlert: (pos: BorrowPosition) => void;
  sendingAlertPositionId: string | null;
}

function Sparkline({ data, positive }: { data: number[]; positive: boolean }) {
  if (!data || data.length < 2) return null;
  const min = Math.min(...data);
  const max = Math.max(...data);
  const range = Math.max(1, max - min);
  const width = 128;
  const height = 34;
  const points = data
    .map((v, i) => {
      const x = (i / (data.length - 1)) * width;
      const y = height - ((v - min) / range) * (height - 6) - 3;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className="overflow-visible shrink-0"
      aria-hidden="true"
    >
      <polyline
        fill="none"
        stroke={positive ? '#16A34A' : '#DC2626'}
        strokeWidth="1.75"
        strokeLinejoin="round"
        strokeLinecap="round"
        points={points}
      />
    </svg>
  );
}

const STATUS_META: Record<RiskStatus, { label: string; textClass: string }> = {
  safe: { label: 'Safe', textClass: 'text-emerald-700' },
  warning: { label: 'Warning', textClass: 'text-amber-700' },
  margin_call: { label: 'Margin Call', textClass: 'text-red-700' },
  liquidated: { label: 'Liquidated', textClass: 'text-red-800' },
};

export function OverviewView({
  btcMarket,
  loadingPrice,
  simulatedBtcPrice,
  onChangeSimulatedPrice,
  onRefreshPrice,
  positions,
  onAddPosition,
  onEditPosition,
  onDeletePosition,
  onSendManualAlert,
  sendingAlertPositionId,
}: Props) {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'at_risk' | 'safe'>('all');

  const activeBtcPrice = simulatedBtcPrice ?? btcMarket.priceUsd;
  const isSimulated = simulatedBtcPrice !== null;

  const summary = useMemo(
    () => summarizePortfolio(positions, activeBtcPrice),
    [positions, activeBtcPrice]
  );

  const evaluatedRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return positions
      .map((pos) => ({
        pos,
        risk: calculatePositionRisk(pos, activeBtcPrice),
      }))
      .filter(({ pos, risk }) => {
        if (statusFilter === 'at_risk' && risk.status === 'safe') return false;
        if (statusFilter === 'safe' && risk.status !== 'safe') return false;
        if (!q) return true;
        return (
          pos.name.toLowerCase().includes(q) ||
          PROTOCOL_LABELS[pos.protocol].toLowerCase().includes(q) ||
          pos.walletAddress.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.risk.healthFactor - b.risk.healthFactor);
  }, [positions, activeBtcPrice, searchQuery, statusFilter]);

  const atRiskCount =
    summary.countsByStatus.warning +
    summary.countsByStatus.margin_call +
    summary.countsByStatus.liquidated;

  const sliderMin = Math.max(10_000, Math.round((btcMarket.priceUsd * 0.45) / 500) * 500);
  const sliderMax = Math.round((btcMarket.priceUsd * 1.45) / 500) * 500;
  const simDeltaPct = ((activeBtcPrice - btcMarket.priceUsd) / btcMarket.priceUsd) * 100;

  return (
    <div className="space-y-4">
      {/* Live BTC Spot & Interactive Stress-Test Panel */}
      <section
        aria-label="Bitcoin Price & Stress Test"
        className="bg-white border border-slate-200 rounded-lg p-4"
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div className="flex flex-wrap items-center gap-6">
            <div>
              <div className="text-xs font-medium text-slate-500">
                Bitcoin Spot Price · {btcMarket.source}
              </div>
              <div className="mt-1 flex items-baseline gap-3">
                <span
                  data-testid="btc-spot-price"
                  className="text-3xl font-mono font-bold tracking-tight text-slate-900"
                >
                  {formatUsd(btcMarket.priceUsd)}
                </span>
                <span
                  className={`inline-flex items-center gap-1 text-xs font-mono font-semibold ${
                    btcMarket.change24hPct >= 0 ? 'text-emerald-700' : 'text-red-700'
                  }`}
                >
                  {btcMarket.change24hPct >= 0 ? (
                    <TrendingUp className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : (
                    <TrendingDown className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  {formatPct(btcMarket.change24hPct, true)} (24h)
                </span>
              </div>
              <div className="mt-1 text-xs text-slate-500 font-mono">
                24h Low {formatUsd(btcMarket.low24hUsd)} · High {formatUsd(btcMarket.high24hUsd)}
              </div>
            </div>

            <div className="hidden sm:block pl-4 border-l border-slate-200">
              <Sparkline data={btcMarket.sparkline} positive={btcMarket.change24hPct >= 0} />
            </div>
          </div>

          <div className="flex items-center gap-3 self-start lg:self-center">
            <button
              type="button"
              onClick={onRefreshPrice}
              disabled={loadingPrice}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingPrice ? 'animate-spin' : ''}`} />
              Refresh Spot
            </button>
          </div>
        </div>

        {/* Interactive BTC Price Stress-Test Bar */}
        <div className="pt-4 flex flex-col lg:flex-row lg:items-center gap-4">
          <div className="lg:w-64 shrink-0">
            <label
              htmlFor="btc-stress-slider"
              className="block text-xs font-semibold text-slate-800"
            >
              Price Stress-Test Simulator
            </label>
            <div className="text-xs text-slate-500 mt-0.5 font-mono">
              {isSimulated ? (
                <span className="text-amber-800 font-semibold">
                  Simulated {formatUsd(activeBtcPrice)} ({formatPct(simDeltaPct, true)})
                </span>
              ) : (
                <span>Tracking live market ({formatUsd(btcMarket.priceUsd)})</span>
              )}
            </div>
          </div>

          <div className="flex-1 flex items-center gap-3">
            <span className="text-xs font-mono text-slate-500 shrink-0">{formatUsd(sliderMin)}</span>
            <input
              id="btc-stress-slider"
              type="range"
              min={sliderMin}
              max={sliderMax}
              step={500}
              value={Math.min(sliderMax, Math.max(sliderMin, Math.round(activeBtcPrice)))}
              onChange={(e) => onChangeSimulatedPrice(Number(e.target.value))}
              aria-label="Simulate Bitcoin price"
              className="w-full h-2 cursor-pointer"
            />
            <span className="text-xs font-mono text-slate-500 shrink-0">{formatUsd(sliderMax)}</span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
            {([-30, -20, -10] as const).map((pct) => {
              const target = Math.round((btcMarket.priceUsd * (1 + pct / 100)) / 100) * 100;
              const isSelected = isSimulated && Math.abs(activeBtcPrice - target) <= 250;
              return (
                <button
                  key={pct}
                  type="button"
                  onClick={() => onChangeSimulatedPrice(target)}
                  className={`px-2.5 py-1.5 text-xs font-mono font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                    isSelected
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  {pct}%
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => onChangeSimulatedPrice(null)}
              disabled={!isSimulated}
              className={`px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                !isSimulated
                  ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-default'
                  : 'bg-amber-50 text-amber-900 border-amber-300 hover:bg-amber-100'
              }`}
            >
              Reset Live
            </button>
          </div>
        </div>
      </section>

      {/* 4-Column Flat KPI Strip */}
      <section
        aria-label="Portfolio Risk Summary"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-lg divide-y sm:divide-y-0 sm:divide-x divide-slate-200"
      >
        <div className="p-4">
          <div className="text-xs font-medium text-slate-500">Total Collateral</div>
          <div className="mt-1 text-xl font-mono font-bold text-slate-900">
            {formatBtc(summary.totalCollateralBtc)}
          </div>
          <div className="mt-0.5 text-xs font-mono text-slate-500">
            {formatUsd(summary.totalCollateralUsd)} value
          </div>
        </div>

        <div className="p-4">
          <div className="text-xs font-medium text-slate-500">Total Borrowed Debt</div>
          <div className="mt-1 text-xl font-mono font-bold text-slate-900">
            {formatUsd(summary.totalBorrowedUsd)}
          </div>
          <div className="mt-0.5 text-xs font-mono text-slate-500">
            Weighted LTV {formatPct(summary.weightedLtvPct)}
          </div>
        </div>

        <div className="p-4">
          <div className="text-xs font-medium text-slate-500">Nearest Liquidation Price</div>
          <div
            data-testid="nearest-liq-price"
            className={`mt-1 text-xl font-mono font-bold ${
              summary.nearestLiquidationPriceUsd !== null &&
              summary.nearestLiquidationPriceUsd >= activeBtcPrice * 0.85
                ? 'text-red-700'
                : 'text-slate-900'
            }`}
          >
            {summary.nearestLiquidationPriceUsd !== null
              ? formatUsd(summary.nearestLiquidationPriceUsd)
              : '—'}
          </div>
          <div className="mt-0.5 text-xs text-slate-500 truncate">
            {summary.nearestLiquidationPositionName ?? 'No active debt'}
          </div>
        </div>

        <div className="p-4">
          <div className="text-xs font-medium text-slate-500">Positions Requiring Action</div>
          <div
            data-testid="at-risk-count"
            className={`mt-1 text-xl font-mono font-bold ${
              atRiskCount > 0 ? 'text-red-700' : 'text-emerald-700'
            }`}
          >
            {atRiskCount} / {positions.length}
          </div>
          <div className="mt-0.5 text-xs text-slate-500 font-mono">
            {summary.lowestHealthFactor !== null
              ? `Lowest HF ${summary.lowestHealthFactor.toFixed(2)}`
              : 'All positions clear'}
          </div>
        </div>
      </section>

      {/* Visual Liquidation Ladder */}
      <LiquidationLadderChart
        positions={positions}
        activeBtcPrice={activeBtcPrice}
        liveBtcPrice={btcMarket.priceUsd}
        isSimulated={isSimulated}
      />

      {/* Monitored Positions Data Table */}
      <section aria-label="Monitored Borrowing Positions" className="bg-white border border-slate-200 rounded-lg">
        <div className="p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Monitored Borrowing Positions
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Sorted by lowest health factor first. Exact liquidation and margin call prices update live.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search position or wallet..."
                aria-label="Search positions"
                className="pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md w-52 focus:outline-none focus:ring-2 focus:ring-amber-600/30 focus:border-amber-700"
              />
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md" role="group" aria-label="Filter by risk status">
              {(
                [
                  { id: 'all', label: `All (${positions.length})` },
                  { id: 'at_risk', label: `At Risk (${atRiskCount})` },
                  { id: 'safe', label: `Safe (${summary.countsByStatus.safe})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-xs transition-colors whitespace-nowrap shrink-0 ${
                    statusFilter === tab.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {evaluatedRows.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm font-medium text-slate-800">
              {positions.length === 0
                ? 'No borrowing positions monitored yet'
                : 'No positions match your current filter'}
            </p>
            <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
              {positions.length === 0
                ? 'Add a manual BTC-backed loan or follow an EVM/Bitcoin wallet to monitor exact margin call and liquidation prices.'
                : 'Clear your search query or switch the status filter to inspect all monitored borrowings.'}
            </p>
            {positions.length === 0 && (
              <button
                type="button"
                onClick={onAddPosition}
                className="mt-4 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors"
              >
                Add First Position
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] font-semibold text-slate-500 bg-slate-50/70">
                  <th className="py-3 pl-5 pr-3">Position / Protocol</th>
                  <th className="py-3 px-3 text-right">Collateral</th>
                  <th className="py-3 px-3 text-right">Borrowed</th>
                  <th className="py-3 px-3 text-right">Current LTV</th>
                  <th className="py-3 px-3 text-right">Margin Call Price</th>
                  <th className="py-3 px-3 text-right">Exact Liquidation</th>
                  <th className="py-3 px-3 text-right">Buffer / HF</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 pl-3 pr-5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {evaluatedRows.map(({ pos, risk }) => {
                  const meta = STATUS_META[risk.status];
                  return (
                    <tr
                      key={pos.id}
                      className="hover:bg-slate-50/80 transition-colors"
                    >
                      <td className="py-3.5 pl-5 pr-3">
                        <div className="font-medium text-slate-900">{pos.name}</div>
                        <div className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-1.5">
                          <span>{PROTOCOL_LABELS[pos.protocol]}</span>
                          <span aria-hidden="true">·</span>
                          <span>{NETWORK_LABELS[pos.network]}</span>
                          {pos.walletAddress && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono">{shortenAddress(pos.walletAddress)}</span>
                            </>
                          )}
                        </div>
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono">
                        <div className="text-slate-900 font-medium">{formatBtc(pos.collateralBtc)}</div>
                        <div className="text-xs text-slate-500">{formatUsd(risk.collateralValueUsd)}</div>
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono">
                        <div className="text-slate-900 font-medium">{formatUsd(pos.borrowedUsd)}</div>
                        <div className="text-xs text-slate-500">{pos.borrowApyPct.toFixed(1)}% APY</div>
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono">
                        <div className="text-slate-900 font-medium">{formatPct(risk.currentLtvPct)}</div>
                        <div className="text-xs text-slate-500">Max {pos.liquidationLtvPct}%</div>
                      </td>
                      <td className="py-3 px-3 text-right font-mono">
                        <div className="text-amber-800 font-semibold">
                          {pos.borrowedUsd > 0 ? formatUsd(risk.marginCallPriceUsd) : '—'}
                        </div>
                        <div className="text-xs text-slate-500">
                          {pos.borrowedUsd > 0 ? `at ${pos.marginCallLtvPct}% LTV` : 'No debt'}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-right font-mono">
                        <div className="text-red-700 font-semibold">
                          {pos.borrowedUsd > 0 ? formatUsd(risk.liquidationPriceUsd) : '—'}
                        </div>
                        <div className="text-xs text-slate-500">
                          {pos.borrowedUsd === 0
                            ? 'Unencumbered'
                            : risk.distanceToLiquidationUsd >= 0
                            ? `-${formatUsd(risk.distanceToLiquidationUsd)}`
                            : 'Breached'}
                        </div>
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono">
                        <div
                          className={`font-semibold ${
                            risk.distanceToLiquidationPct <= 10
                              ? 'text-red-700'
                              : risk.distanceToLiquidationPct <= 20
                              ? 'text-amber-700'
                              : 'text-slate-900'
                          }`}
                        >
                          {formatPct(risk.distanceToLiquidationPct)}
                        </div>
                        <div className="text-xs text-slate-500">
                          HF {Number.isFinite(risk.healthFactor) ? risk.healthFactor.toFixed(2) : '∞'}
                        </div>
                      </td>
                      <td className="py-3.5 px-3">
                        <span className={`text-xs font-semibold whitespace-nowrap ${meta.textClass}`}>
                          {meta.label}
                        </span>
                      </td>
                      <td className="py-3.5 pl-3 pr-5 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onSendManualAlert(pos)}
                            disabled={sendingAlertPositionId === pos.id}
                            aria-label={`Send alert for ${pos.name}`}
                            title="Send Telegram / Email Alert"
                            className="p-2 text-slate-500 hover:text-amber-800 hover:bg-amber-50 rounded-md transition-colors disabled:opacity-40"
                          >
                            <BellRing className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onEditPosition(pos)}
                            aria-label={`Edit ${pos.name}`}
                            title="Edit Position"
                            className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeletePosition(pos)}
                            aria-label={`Delete ${pos.name}`}
                            title="Delete Position"
                            className="p-2 text-slate-500 hover:text-red-700 hover:bg-red-50 rounded-md transition-colors"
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
