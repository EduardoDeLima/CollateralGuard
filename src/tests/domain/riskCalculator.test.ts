import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateInterestDrift,
  calculatePositionRisk,
  calculateRemediation,
  formatUsd,
  summarizePortfolio,
} from '../../core/domain/riskCalculator';
import { buildSeedDataForBtcPrice } from '../../core/domain/seedFactory';
import type { BorrowPosition } from '../../core/domain/entities';

test('calculates exact liquidation price, margin call price, LTV, and health factor', () => {
  const metrics = calculatePositionRisk(
    {
      collateralBtc: 2,
      borrowedUsd: 100_000,
      liquidationLtvPct: 80,
      marginCallLtvPct: 70,
      alertBufferPct: 10,
    },
    90_000
  );

  assert.equal(Math.round(metrics.liquidationPriceUsd), 62_500);
  assert.equal(Math.round(metrics.marginCallPriceUsd), 71_429);
  assert.equal(Math.round(metrics.alertTriggerPriceUsd), 71_429);
  assert.equal(Number(metrics.healthFactor.toFixed(2)), 1.44);
  assert.equal(Number(metrics.currentLtvPct.toFixed(2)), 55.56);
  assert.equal(metrics.status, 'safe');
});

test('handles zero-debt unencumbered collateral without NaN or Infinity bugs', () => {
  const metrics = calculatePositionRisk(
    {
      collateralBtc: 3,
      borrowedUsd: 0,
      liquidationLtvPct: 78,
      marginCallLtvPct: 68,
      alertBufferPct: 10,
    },
    50_000
  );

  assert.equal(metrics.status, 'safe');
  assert.equal(metrics.liquidationPriceUsd, 0);
  assert.equal(metrics.healthFactor, Infinity);
  assert.equal(metrics.currentLtvPct, 0);
});

test('classifies safe, warning, margin_call, and liquidated transitions accurately', () => {
  const pos = {
    collateralBtc: 1,
    borrowedUsd: 60_000,
    liquidationLtvPct: 80,
    marginCallLtvPct: 75,
    alertBufferPct: 15,
  };

  assert.equal(calculatePositionRisk(pos, 95_000).status, 'safe');
  assert.equal(calculatePositionRisk(pos, 84_000).status, 'warning');
  assert.equal(calculatePositionRisk(pos, 78_000).status, 'margin_call');
  assert.equal(calculatePositionRisk(pos, 75_000).status, 'liquidated');
  assert.equal(calculatePositionRisk(pos, 70_000).status, 'liquidated');
});

test('calculates remediation debt repayment and extra BTC collateral accurately', () => {
  const plan = calculateRemediation(2, 100_000, 80, 50_000, 90_000);
  assert.equal(Math.round(plan.repayDebtUsd), 20_000);
  assert.equal(Number(plan.addCollateralBtc.toFixed(4)), 0.5);
  assert.equal(Math.round(plan.addCollateralUsd), 45_000);
});

test('projects borrow APY compounding drift over 365 days', () => {
  const drift = calculateInterestDrift(2, 100_000, 80, 70, 10, 365);
  assert.ok(drift.projectedDebtUsd > 110_000 && drift.projectedDebtUsd < 110_600);
  assert.ok(drift.projectedLiquidationPriceUsd > 68_750);
  assert.ok(drift.liquidationPriceIncreaseUsd > 6_250);
});

test('buildSeedDataForBtcPrice calibrates realistic safe and warning positions at any spot price', () => {
  for (const spot of [45_000, 92_000, 140_000]) {
    const seed = buildSeedDataForBtcPrice(spot);
    const summary = summarizePortfolio(seed.positions, spot);
    assert.equal(summary.countsByStatus.liquidated, 0);
    assert.equal(summary.countsByStatus.warning, 1);
    assert.equal(summary.countsByStatus.safe, 2);
  }
});

test('summarizes portfolio nearest liquidation and formats USD cleanly', () => {
  const positions: BorrowPosition[] = [
    {
      id: '1',
      ownerId: 'demo',
      name: 'Conservative Vault',
      protocol: 'aave_v3',
      network: 'ethereum',
      walletAddress: '',
      collateralBtc: 2,
      borrowedUsd: 60_000,
      liquidationLtvPct: 78,
      marginCallLtvPct: 68,
      alertBufferPct: 10,
      borrowApyPct: 5,
      alertsEnabled: true,
      source: 'manual',
    },
    {
      id: '2',
      ownerId: 'demo',
      name: 'Aggressive Morpho',
      protocol: 'morpho',
      network: 'base',
      walletAddress: '',
      collateralBtc: 1,
      borrowedUsd: 65_000,
      liquidationLtvPct: 86,
      marginCallLtvPct: 75,
      alertBufferPct: 22,
      borrowApyPct: 6,
      alertsEnabled: true,
      source: 'manual',
    },
  ];

  const summary = summarizePortfolio(positions, 90_000);
  assert.equal(summary.nearestLiquidationPositionName, 'Aggressive Morpho');
  assert.equal(Math.round(summary.nearestLiquidationPriceUsd ?? 0), 75_581);
  assert.equal(formatUsd(0), '$0');
  assert.equal(formatUsd(45_762), '$45,762');
});
