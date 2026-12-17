export type ProtocolId =
  | 'aave_v3'
  | 'morpho'
  | 'compound_v3'
  | 'ledn'
  | 'coinbase'
  | 'strike'
  | 'custom';

export type PositionNetwork =
  | 'ethereum'
  | 'arbitrum'
  | 'base'
  | 'polygon'
  | 'bitcoin'
  | 'cefi';

export type WalletNetwork = 'ethereum' | 'arbitrum' | 'base' | 'polygon' | 'bitcoin';

export type RiskStatus = 'safe' | 'warning' | 'margin_call' | 'liquidated';
export type AlertSeverity = 'warning' | 'margin_call' | 'liquidated' | 'test';
export type AlertChannel = 'telegram' | 'email' | 'both';
export type AlertDeliveryMode = 'live' | 'simulated' | 'failed';

export interface BorrowPosition {
  id: string;
  ownerId: string;
  name: string;
  protocol: ProtocolId;
  network: PositionNetwork;
  walletAddress: string;
  collateralBtc: number;
  borrowedUsd: number;
  liquidationLtvPct: number;
  marginCallLtvPct: number;
  alertBufferPct: number;
  borrowApyPct: number;
  alertsEnabled: boolean;
  source: 'manual' | 'wallet_sync';
  createdAt?: string;
  updatedAt?: string;
}

export type BorrowPositionDraft = Omit<
  BorrowPosition,
  'id' | 'ownerId' | 'createdAt' | 'updatedAt'
>;

export interface WatchedWallet {
  id: string;
  ownerId: string;
  label: string;
  address: string;
  network: WalletNetwork;
  autoSync: boolean;
  lastCollateralBtc: number;
  lastDebtUsd: number;
  lastHealthFactor: number;
  lastLiquidationLtvPct: number;
  lastSyncedAt: string;
  dataSource?: 'live_rpc' | 'mempool_api' | 'simulated_fallback';
  tokenBreakdown?: {
    symbol: string;
    balanceBtc: number;
  }[];
  createdAt?: string;
  updatedAt?: string;
}

export interface WalletScanResult {
  address: string;
  network: WalletNetwork;
  collateralBtc: number;
  collateralUsd: number;
  debtUsd: number;
  liquidationLtvPct: number;
  healthFactor: number;
  txCount?: number;
  tokenBreakdown: { symbol: string; balanceBtc: number }[];
  dataSource: 'live_rpc' | 'mempool_api' | 'simulated_fallback';
  syncedAt: string;
  note?: string;
}

export interface AlertConfig {
  ownerId: string;
  telegramEnabled: boolean;
  telegramChatId: string;
  emailEnabled: boolean;
  emailAddress: string;
  globalBufferPct: number;
  cooldownMinutes: number;
  autoNotifyOnBreach: boolean;
}

export interface AlertLog {
  id: string;
  ownerId: string;
  positionName: string;
  severity: AlertSeverity;
  channel: AlertChannel;
  deliveryMode: AlertDeliveryMode;
  btcPriceUsd: number;
  liquidationPriceUsd: number;
  message: string;
  createdAt: string;
}

export type AlertLogDraft = Omit<AlertLog, 'id' | 'ownerId' | 'createdAt'>;

export interface BtcMarketData {
  priceUsd: number;
  change24hPct: number;
  high24hUsd: number;
  low24hUsd: number;
  updatedAt: string;
  source: string;
  sparkline: number[];
}

export interface ChannelServerStatus {
  telegramConfigured: boolean;
  emailConfigured: boolean;
  emailProvider: 'resend' | 'smtp' | 'none';
}

export interface ProtocolPreset {
  id: ProtocolId;
  label: string;
  defaultNetwork: PositionNetwork;
  defaultLiquidationLtvPct: number;
  defaultMarginCallLtvPct: number;
  defaultBorrowApyPct: number;
  notes: string;
}

export const ALLOWED_PROTOCOLS: readonly ProtocolId[] = [
  'aave_v3',
  'morpho',
  'compound_v3',
  'ledn',
  'coinbase',
  'strike',
  'custom',
] as const;

export const ALLOWED_POSITION_NETWORKS: readonly PositionNetwork[] = [
  'ethereum',
  'arbitrum',
  'base',
  'polygon',
  'bitcoin',
  'cefi',
] as const;

export const ALLOWED_WALLET_NETWORKS: readonly WalletNetwork[] = [
  'ethereum',
  'arbitrum',
  'base',
  'polygon',
  'bitcoin',
] as const;

export const PROTOCOL_PRESETS: ProtocolPreset[] = [
  {
    id: 'aave_v3',
    label: 'Aave v3 (WBTC / cbBTC)',
    defaultNetwork: 'ethereum',
    defaultLiquidationLtvPct: 78,
    defaultMarginCallLtvPct: 68,
    defaultBorrowApyPct: 5.4,
    notes: 'Liquidation threshold 78% on Ethereum mainnet WBTC pool; health factor < 1.0 triggers liquidation.',
  },
  {
    id: 'morpho',
    label: 'Morpho Blue (cbBTC / USDC)',
    defaultNetwork: 'base',
    defaultLiquidationLtvPct: 86,
    defaultMarginCallLtvPct: 75,
    defaultBorrowApyPct: 6.1,
    notes: 'Isolated cbBTC/USDC market with 86% LLTV on Base and Ethereum.',
  },
  {
    id: 'compound_v3',
    label: 'Compound v3 (WBTC)',
    defaultNetwork: 'ethereum',
    defaultLiquidationLtvPct: 77,
    defaultMarginCallLtvPct: 67,
    defaultBorrowApyPct: 5.8,
    notes: 'Comet USDC market with 77% WBTC liquidation collateral factor.',
  },
  {
    id: 'ledn',
    label: 'Ledn B2X / Standard Loan',
    defaultNetwork: 'cefi',
    defaultLiquidationLtvPct: 80,
    defaultMarginCallLtvPct: 70,
    defaultBorrowApyPct: 11.4,
    notes: 'Margin call at 70% LTV; automatic collateral liquidation at 80% LTV.',
  },
  {
    id: 'coinbase',
    label: 'Coinbase BTC-Backed Loan',
    defaultNetwork: 'base',
    defaultLiquidationLtvPct: 86,
    defaultMarginCallLtvPct: 75,
    defaultBorrowApyPct: 6.5,
    notes: 'Powered by Morpho on Base using cbBTC collateral; liquidation at 86% LTV.',
  },
  {
    id: 'strike',
    label: 'Strike Lending',
    defaultNetwork: 'cefi',
    defaultLiquidationLtvPct: 75,
    defaultMarginCallLtvPct: 60,
    defaultBorrowApyPct: 12.0,
    notes: 'Bitcoin-backed credit line with 60% margin call notice and 75% liquidation threshold.',
  },
  {
    id: 'custom',
    label: 'Custom Lender / Vault',
    defaultNetwork: 'bitcoin',
    defaultLiquidationLtvPct: 80,
    defaultMarginCallLtvPct: 70,
    defaultBorrowApyPct: 8.0,
    notes: 'Configure custom LTV, margin call threshold, and APY terms.',
  },
];

export const PROTOCOL_LABELS: Record<ProtocolId, string> = Object.fromEntries(
  PROTOCOL_PRESETS.map((p) => [p.id, p.label])
) as Record<ProtocolId, string>;

export const NETWORK_LABELS: Record<PositionNetwork, string> = {
  ethereum: 'Ethereum',
  arbitrum: 'Arbitrum',
  base: 'Base',
  polygon: 'Polygon',
  bitcoin: 'Bitcoin',
  cefi: 'Custodial / CeFi',
};
