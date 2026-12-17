import type { BorrowPosition, RiskStatus } from './entities';

export interface PositionRiskMetrics {
  collateralValueUsd: number;
  currentLtvPct: number;
  liquidationPriceUsd: number;
  marginCallPriceUsd: number;
  alertTriggerPriceUsd: number;
  healthFactor: number;
  distanceToLiquidationUsd: number;
  distanceToLiquidationPct: number;
  distanceToMarginCallUsd: number;
  distanceToMarginCallPct: number;
  equityUsd: number;
  status: RiskStatus;
}

export interface RemediationPlan {
  targetLiquidationPriceUsd: number;
  repayDebtUsd: number;
  addCollateralBtc: number;
  addCollateralUsd: number;
}

export interface InterestDriftProjection {
  days: number;
  projectedDebtUsd: number;
  accruedInterestUsd: number;
  projectedLiquidationPriceUsd: number;
  projectedMarginCallPriceUsd: number;
  liquidationPriceIncreaseUsd: number;
}

export interface PortfolioSummary {
  totalCollateralBtc: number;
  totalCollateralUsd: number;
  totalBorrowedUsd: number;
  netEquityUsd: number;
  weightedLtvPct: number;
  nearestLiquidationPriceUsd: number | null;
  nearestLiquidationPositionName: string | null;
  lowestHealthFactor: number | null;
  countsByStatus: Record<RiskStatus, number>;
}

export function calculatePositionRisk(
  position: Pick<
    BorrowPosition,
    'collateralBtc' | 'borrowedUsd' | 'liquidationLtvPct' | 'marginCallLtvPct' | 'alertBufferPct'
  >,
  btcPriceUsd: number,
  globalBufferOverridePct?: number
): PositionRiskMetrics {
  const safePrice = Math.max(0.01, btcPriceUsd);
  const safeCollateral = Math.max(0, position.collateralBtc);
  const safeDebt = Math.max(0, position.borrowedUsd);
  const liqLtvFrac = Math.min(0.995, Math.max(0.01, position.liquidationLtvPct / 100));
  const mcLtvFrac = Math.min(liqLtvFrac, Math.max(0.01, position.marginCallLtvPct / 100));
  const effectiveBufferPct = Math.max(0, globalBufferOverridePct ?? position.alertBufferPct);

  const collateralValueUsd = safeCollateral * safePrice;
  const equityUsd = collateralValueUsd - safeDebt;
  const currentLtvPct =
    collateralValueUsd > 0 ? (safeDebt / collateralValueUsd) * 100 : safeDebt > 0 ? 100 : 0;

  if (safeDebt === 0 || safeCollateral === 0) {
    const isZeroCollateralWithDebt = safeCollateral === 0 && safeDebt > 0;
    return {
      collateralValueUsd,
      currentLtvPct,
      liquidationPriceUsd: isZeroCollateralWithDebt ? Infinity : 0,
      marginCallPriceUsd: isZeroCollateralWithDebt ? Infinity : 0,
      alertTriggerPriceUsd: isZeroCollateralWithDebt ? Infinity : 0,
      healthFactor: isZeroCollateralWithDebt ? 0 : Infinity,
      distanceToLiquidationUsd: isZeroCollateralWithDebt ? -safePrice : safePrice,
      distanceToLiquidationPct: isZeroCollateralWithDebt ? -100 : 100,
      distanceToMarginCallUsd: isZeroCollateralWithDebt ? -safePrice : safePrice,
      distanceToMarginCallPct: isZeroCollateralWithDebt ? -100 : 100,
      equityUsd,
      status: isZeroCollateralWithDebt ? 'liquidated' : 'safe',
    };
  }

  const liquidationPriceUsd = safeDebt / (safeCollateral * liqLtvFrac);
  const marginCallPriceUsd = safeDebt / (safeCollateral * mcLtvFrac);
  const bufferTriggerPriceUsd = liquidationPriceUsd * (1 + effectiveBufferPct / 100);
  const alertTriggerPriceUsd = Math.max(marginCallPriceUsd, bufferTriggerPriceUsd);

  const healthFactor = (collateralValueUsd * liqLtvFrac) / safeDebt;

  const distanceToLiquidationUsd = safePrice - liquidationPriceUsd;
  const distanceToLiquidationPct = ((safePrice - liquidationPriceUsd) / safePrice) * 100;

  const distanceToMarginCallUsd = safePrice - marginCallPriceUsd;
  const distanceToMarginCallPct = ((safePrice - marginCallPriceUsd) / safePrice) * 100;

  let status: RiskStatus = 'safe';
  if (safePrice <= liquidationPriceUsd || healthFactor <= 1.0) {
    status = 'liquidated';
  } else if (safePrice <= marginCallPriceUsd) {
    status = 'margin_call';
  } else if (safePrice <= alertTriggerPriceUsd) {
    status = 'warning';
  }

  return {
    collateralValueUsd,
    currentLtvPct,
    liquidationPriceUsd,
    marginCallPriceUsd,
    alertTriggerPriceUsd,
    healthFactor,
    distanceToLiquidationUsd,
    distanceToLiquidationPct,
    distanceToMarginCallUsd,
    distanceToMarginCallPct,
    equityUsd,
    status,
  };
}

export function calculateRemediation(
  collateralBtc: number,
  borrowedUsd: number,
  liquidationLtvPct: number,
  targetLiquidationPriceUsd: number,
  btcPriceUsd: number
): RemediationPlan {
  const safeTarget = Math.max(1, targetLiquidationPriceUsd);
  const liqLtvFrac = Math.min(0.995, Math.max(0.01, liquidationLtvPct / 100));

  const maxDebtAtTarget = safeTarget * collateralBtc * liqLtvFrac;
  const repayDebtUsd = Math.max(0, borrowedUsd - maxDebtAtTarget);

  const requiredCollateralBtc = borrowedUsd / (safeTarget * liqLtvFrac);
  const addCollateralBtc = Math.max(0, requiredCollateralBtc - collateralBtc);
  const addCollateralUsd = addCollateralBtc * Math.max(0, btcPriceUsd);

  return {
    targetLiquidationPriceUsd: safeTarget,
    repayDebtUsd,
    addCollateralBtc,
    addCollateralUsd,
  };
}

export function calculateInterestDrift(
  collateralBtc: number,
  borrowedUsd: number,
  liquidationLtvPct: number,
  marginCallLtvPct: number,
  borrowApyPct: number,
  days: number
): InterestDriftProjection {
  const dailyRate = Math.max(0, borrowApyPct) / 100 / 365;
  const projectedDebtUsd = borrowedUsd * Math.pow(1 + dailyRate, Math.max(0, days));
  const accruedInterestUsd = projectedDebtUsd - borrowedUsd;

  const liqLtvFrac = Math.min(0.995, Math.max(0.01, liquidationLtvPct / 100));
  const mcLtvFrac = Math.min(liqLtvFrac, Math.max(0.01, marginCallLtvPct / 100));

  const currentLiqPrice = collateralBtc > 0 ? borrowedUsd / (collateralBtc * liqLtvFrac) : 0;
  const projectedLiquidationPriceUsd =
    collateralBtc > 0 ? projectedDebtUsd / (collateralBtc * liqLtvFrac) : 0;
  const projectedMarginCallPriceUsd =
    collateralBtc > 0 ? projectedDebtUsd / (collateralBtc * mcLtvFrac) : 0;

  return {
    days,
    projectedDebtUsd,
    accruedInterestUsd,
    projectedLiquidationPriceUsd,
    projectedMarginCallPriceUsd,
    liquidationPriceIncreaseUsd: projectedLiquidationPriceUsd - currentLiqPrice,
  };
}

export function summarizePortfolio(
  positions: BorrowPosition[],
  btcPriceUsd: number
): PortfolioSummary {
  let totalCollateralBtc = 0;
  let totalBorrowedUsd = 0;
  let nearestLiquidationPriceUsd: number | null = null;
  let nearestLiquidationPositionName: string | null = null;
  let lowestHealthFactor: number | null = null;

  const countsByStatus: Record<RiskStatus, number> = {
    safe: 0,
    warning: 0,
    margin_call: 0,
    liquidated: 0,
  };

  for (const pos of positions) {
    const metrics = calculatePositionRisk(pos, btcPriceUsd);
    totalCollateralBtc += pos.collateralBtc;
    totalBorrowedUsd += pos.borrowedUsd;
    countsByStatus[metrics.status] += 1;

    if (pos.borrowedUsd > 0 && Number.isFinite(metrics.liquidationPriceUsd)) {
      if (
        nearestLiquidationPriceUsd === null ||
        metrics.liquidationPriceUsd > nearestLiquidationPriceUsd
      ) {
        nearestLiquidationPriceUsd = metrics.liquidationPriceUsd;
        nearestLiquidationPositionName = pos.name;
      }
      if (lowestHealthFactor === null || metrics.healthFactor < lowestHealthFactor) {
        lowestHealthFactor = metrics.healthFactor;
      }
    }
  }

  const totalCollateralUsd = totalCollateralBtc * Math.max(0, btcPriceUsd);
  const netEquityUsd = totalCollateralUsd - totalBorrowedUsd;
  const weightedLtvPct =
    totalCollateralUsd > 0 ? (totalBorrowedUsd / totalCollateralUsd) * 100 : 0;

  return {
    totalCollateralBtc,
    totalCollateralUsd,
    totalBorrowedUsd,
    netEquityUsd,
    weightedLtvPct,
    nearestLiquidationPriceUsd,
    nearestLiquidationPositionName,
    lowestHealthFactor,
    countsByStatus,
  };
}

export function formatUsd(value: number, compact = false): string {
  if (!Number.isFinite(value)) return '—';
  if (compact && Math.abs(value) >= 1_000_000) {
    return `$${(value / 1_000_000).toFixed(2)}M`;
  }
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: value === 0 || Math.abs(value) >= 100 ? 0 : 2,
  }).format(value);
}

export function formatBtc(value: number): string {
  if (!Number.isFinite(value)) return '—';
  return `${value.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  })} BTC`;
}

export function formatPct(value: number, signed = false): string {
  if (!Number.isFinite(value)) return '—';
  const sign = signed && value > 0 ? '+' : '';
  return `${sign}${value.toFixed(1)}%`;
}

export function shortenAddress(address: string): string {
  if (!address || address.length <= 14) return address;
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}
