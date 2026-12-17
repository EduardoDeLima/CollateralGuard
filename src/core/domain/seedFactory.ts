import type { AlertConfig, AlertLog, BorrowPosition, WatchedWallet } from './entities';

function roundToNearest500(val: number): number {
  return Math.max(500, Math.round(val / 500) * 500);
}

export function buildSeedDataForBtcPrice(btcPriceUsd: number): {
  positions: BorrowPosition[];
  wallets: WatchedWallet[];
  alertLogs: AlertLog[];
} {
  const spot = Math.max(10_000, btcPriceUsd);

  const morphoDebt = roundToNearest500(1.15 * spot * 0.71);
  const morphoLiqPrice = Math.round(morphoDebt / (1.15 * 0.86));
  const aaveDebt = roundToNearest500(2.4 * spot * 0.52);
  const lednDebt = roundToNearest500(1.8 * spot * 0.4);

  const positions: BorrowPosition[] = [
    {
      id: 'pos_aave_eth_main',
      ownerId: 'local_demo',
      name: 'Aave v3 WBTC Main Vault',
      protocol: 'aave_v3',
      network: 'ethereum',
      walletAddress: '0x71C7656EC7ab88b098defB751B7401B5f6d8976F',
      collateralBtc: 2.4,
      borrowedUsd: aaveDebt,
      liquidationLtvPct: 78,
      marginCallLtvPct: 68,
      alertBufferPct: 12,
      borrowApyPct: 5.4,
      alertsEnabled: true,
      source: 'wallet_sync',
      createdAt: '2026-12-01T10:00:00.000Z',
      updatedAt: '2026-12-17T08:00:00.000Z',
    },
    {
      id: 'pos_morpho_base',
      ownerId: 'local_demo',
      name: 'Morpho cbBTC / USDC Line',
      protocol: 'morpho',
      network: 'base',
      walletAddress: '0x3fC91A3afd70395Cd496C647d5a6CC9D4B2b7FAD',
      collateralBtc: 1.15,
      borrowedUsd: morphoDebt,
      liquidationLtvPct: 86,
      marginCallLtvPct: 75,
      alertBufferPct: 22,
      borrowApyPct: 6.1,
      alertsEnabled: true,
      source: 'wallet_sync',
      createdAt: '2026-12-05T14:30:00.000Z',
      updatedAt: '2026-12-17T08:00:00.000Z',
    },
    {
      id: 'pos_ledn_custody',
      ownerId: 'local_demo',
      name: 'Ledn Standard BTC Loan',
      protocol: 'ledn',
      network: 'cefi',
      walletAddress: 'bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh',
      collateralBtc: 1.8,
      borrowedUsd: lednDebt,
      liquidationLtvPct: 80,
      marginCallLtvPct: 70,
      alertBufferPct: 10,
      borrowApyPct: 11.4,
      alertsEnabled: true,
      source: 'manual',
      createdAt: '2026-11-20T09:15:00.000Z',
      updatedAt: '2026-12-17T08:00:00.000Z',
    },
  ];

  const wallets: WatchedWallet[] = [
    {
      id: 'wal_eth_aave',
      ownerId: 'local_demo',
      label: 'Primary Aave Treasury',
      address: '0x71C7656EC7ab88b098defB751B7401B5f6d8976F',
      network: 'ethereum',
      autoSync: true,
      lastCollateralBtc: 2.4,
      lastDebtUsd: aaveDebt,
      lastHealthFactor: Number(((2.4 * spot * 0.78) / aaveDebt).toFixed(2)),
      lastLiquidationLtvPct: 78,
      lastSyncedAt: '2026-12-17T08:00:00.000Z',
      dataSource: 'live_rpc',
      tokenBreakdown: [{ symbol: 'aEthWBTC', balanceBtc: 2.4 }],
    },
    {
      id: 'wal_base_morpho',
      ownerId: 'local_demo',
      label: 'Base cbBTC Collateral',
      address: '0x3fC91A3afd70395Cd496C647d5a6CC9D4B2b7FAD',
      network: 'base',
      autoSync: true,
      lastCollateralBtc: 1.15,
      lastDebtUsd: morphoDebt,
      lastHealthFactor: Number(((1.15 * spot * 0.86) / morphoDebt).toFixed(2)),
      lastLiquidationLtvPct: 86,
      lastSyncedAt: '2026-12-17T08:00:00.000Z',
      dataSource: 'live_rpc',
      tokenBreakdown: [{ symbol: 'cbBTC', balanceBtc: 1.15 }],
    },
    {
      id: 'wal_btc_cold',
      ownerId: 'local_demo',
      label: 'Bitcoin Collateral Reserve',
      address: 'bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh',
      network: 'bitcoin',
      autoSync: false,
      lastCollateralBtc: 1.8,
      lastDebtUsd: lednDebt,
      lastHealthFactor: Number(((1.8 * spot * 0.8) / lednDebt).toFixed(2)),
      lastLiquidationLtvPct: 80,
      lastSyncedAt: '2026-12-17T08:00:00.000Z',
      dataSource: 'mempool_api',
      tokenBreakdown: [{ symbol: 'BTC', balanceBtc: 1.8 }],
    },
  ];

  const alertLogs: AlertLog[] = [
    {
      id: 'log_seed_1',
      ownerId: 'local_demo',
      positionName: 'Morpho cbBTC / USDC Line',
      severity: 'warning',
      channel: 'both',
      deliveryMode: 'simulated',
      btcPriceUsd: Math.round(spot),
      liquidationPriceUsd: morphoLiqPrice,
      message: `Morpho cbBTC / USDC Line entered proximity warning buffer near exact liquidation price $${morphoLiqPrice.toLocaleString('en-US')}.`,
      createdAt: '2026-12-17T06:42:00.000Z',
    },
  ];

  return { positions, wallets, alertLogs };
}

export const DEFAULT_ALERT_CONFIG: AlertConfig = {
  ownerId: 'local_demo',
  telegramEnabled: true,
  telegramChatId: '',
  emailEnabled: true,
  emailAddress: '',
  globalBufferPct: 12,
  cooldownMinutes: 30,
  autoNotifyOnBreach: true,
};
