import type { BorrowPosition } from '../core/domain/entities';
import { calculatePositionRisk, formatPct, formatUsd } from '../core/domain/riskCalculator';

interface Props {
  positions: BorrowPosition[];
  activeBtcPrice: number;
  liveBtcPrice: number;
  isSimulated: boolean;
}

export function LiquidationLadderChart({
  positions,
  activeBtcPrice,
  liveBtcPrice,
  isSimulated,
}: Props) {
  if (positions.length === 0) {
    return null;
  }

  const evaluated = positions
    .map((pos) => ({
      pos,
      risk: calculatePositionRisk(pos, activeBtcPrice),
    }))
    .filter((item) => item.pos.borrowedUsd > 0 && Number.isFinite(item.risk.liquidationPriceUsd))
    .sort((a, b) => b.risk.liquidationPriceUsd - a.risk.liquidationPriceUsd);

  if (evaluated.length === 0) {
    return null;
  }

  const maxPrice = Math.max(
    activeBtcPrice * 1.18,
    liveBtcPrice * 1.15,
    ...evaluated.map((e) => e.risk.marginCallPriceUsd * 1.12)
  );
  const minPrice = Math.max(
    0,
    Math.min(
      activeBtcPrice * 0.45,
      ...evaluated.map((e) => e.risk.liquidationPriceUsd * 0.72)
    )
  );
  const span = Math.max(1, maxPrice - minPrice);

  const toPct = (price: number) => Math.max(0, Math.min(100, ((price - minPrice) / span) * 100));
  const activePosPct = toPct(activeBtcPrice);
  const livePosPct = toPct(liveBtcPrice);

  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => minPrice + span * t);

  return (
    <section
      aria-label="Liquidation Price Ladder"
      className="bg-white border border-slate-200 rounded-lg p-4"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-4 pb-3 border-b border-slate-100">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Bitcoin Price Threshold Ladder
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Exact liquidation and margin call thresholds mapped against{' '}
            {isSimulated ? 'simulated stress-test price' : 'live BTC spot price'}.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600">
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-red-600 inline-block" aria-hidden="true" />
            Liquidation zone
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-amber-500 inline-block" aria-hidden="true" />
            Margin call zone
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-0.5 h-3.5 bg-slate-900 inline-block" aria-hidden="true" />
            {isSimulated ? 'Stress BTC' : 'Live BTC'} ({formatUsd(activeBtcPrice)})
          </span>
        </div>
      </div>

      <div className="mt-3.5 space-y-3">
        {evaluated.map(({ pos, risk }) => {
          const liqPct = toPct(risk.liquidationPriceUsd);
          const mcPct = toPct(risk.marginCallPriceUsd);
          const statusColor =
            risk.status === 'liquidated'
              ? 'text-red-700'
              : risk.status === 'margin_call'
              ? 'text-red-600'
              : risk.status === 'warning'
              ? 'text-amber-700'
              : 'text-emerald-700';

          const statusLabel =
            risk.status === 'liquidated'
              ? 'Liquidated'
              : risk.status === 'margin_call'
              ? 'Margin Call'
              : risk.status === 'warning'
              ? 'Warning'
              : 'Safe';

          return (
            <div key={pos.id} className="space-y-1.5">
              <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-medium text-slate-900 truncate">{pos.name}</span>
                  <span className="text-slate-400" aria-hidden="true">·</span>
                  <span className={`font-semibold ${statusLabel === 'Safe' ? 'text-emerald-700' : statusColor}`}>
                    {statusLabel}
                  </span>
                </div>
                <div className="flex items-center gap-3 font-mono text-slate-600 shrink-0">
                  <span>
                    Liq <strong className="text-red-700 font-semibold">{formatUsd(risk.liquidationPriceUsd)}</strong>
                  </span>
                  <span className="text-slate-300" aria-hidden="true">/</span>
                  <span>
                    MC <strong className="text-amber-700 font-semibold">{formatUsd(risk.marginCallPriceUsd)}</strong>
                  </span>
                  <span className="text-slate-300" aria-hidden="true">/</span>
                  <span className={risk.distanceToLiquidationPct <= 10 ? 'text-red-700 font-semibold' : 'text-slate-700'}>
                    {risk.distanceToLiquidationPct >= 0
                      ? `${formatPct(risk.distanceToLiquidationPct)} buffer`
                      : `${formatPct(risk.distanceToLiquidationPct)} breach`}
                  </span>
                </div>
              </div>

              <div className="relative h-6 bg-slate-100 rounded-sm overflow-hidden border border-slate-200/80">
                {/* Red Liquidation Zone: 0 -> liqPct */}
                <div
                  className="absolute inset-y-0 left-0 bg-red-500/20 border-r-2 border-red-600"
                  style={{ width: `${liqPct}%` }}
                  title={`Liquidation at ${formatUsd(risk.liquidationPriceUsd)}`}
                />
                {/* Amber Margin Call Zone: liqPct -> mcPct */}
                <div
                  className="absolute inset-y-0 bg-amber-400/25 border-r-2 border-amber-600"
                  style={{
                    left: `${liqPct}%`,
                    width: `${Math.max(0, mcPct - liqPct)}%`,
                  }}
                  title={`Margin Call at ${formatUsd(risk.marginCallPriceUsd)}`}
                />
                {/* Reference Live Spot Marker when simulating */}
                {isSimulated && (
                  <div
                    className="absolute inset-y-0 w-px bg-slate-400 border-l border-dashed border-slate-500"
                    style={{ left: `${livePosPct}%` }}
                    title={`Live BTC Spot: ${formatUsd(liveBtcPrice)}`}
                  />
                )}
                {/* Active BTC Price Marker */}
                <div
                  className="absolute inset-y-0 w-0.5 bg-slate-900 z-10"
                  style={{ left: `${activePosPct}%` }}
                  title={`Active BTC Price: ${formatUsd(activeBtcPrice)}`}
                />
              </div>
            </div>
          );
        })}

        {/* Horizontal Axis */}
        <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] font-mono text-slate-500">
          {ticks.map((tick, idx) => (
            <span key={idx}>{formatUsd(tick)}</span>
          ))}
        </div>
      </div>
    </section>
  );
}
