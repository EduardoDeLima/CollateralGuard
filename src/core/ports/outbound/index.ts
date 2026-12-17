import type {
  AlertChannel,
  AlertConfig,
  AlertDeliveryMode,
  AlertLog,
  AlertLogDraft,
  AlertSeverity,
  BorrowPosition,
  BorrowPositionDraft,
  BtcMarketData,
  ChannelServerStatus,
  WalletNetwork,
  WalletScanResult,
  WatchedWallet,
} from '../../domain/entities';

export interface ClockPort {
  nowMs(): number;
  nowIso(): string;
  nowUtcString(): string;
}

export interface RateLimiterPort {
  isAllowed(key: string, maxRequests: number, windowMs: number): boolean;
}

export interface VerifiedUser {
  uid: string;
  email?: string;
  emailVerified: boolean;
}

export interface AuthTokenVerifierPort {
  verifyIdToken(idToken: string): Promise<VerifiedUser | null>;
}

export interface BtcPriceFeedPort {
  fetchSpotPrice(): Promise<BtcMarketData | null>;
}

export interface OnChainWalletPort {
  inspectWallet(
    address: string,
    network: WalletNetwork,
    btcPriceUsd: number
  ): Promise<WalletScanResult>;
}

export interface ChannelDeliveryOutcome {
  delivered: boolean;
  mode: AlertDeliveryMode;
  detail: string;
}

export interface TelegramDeliveryPort {
  isConfigured(): boolean;
  send(chatId: string, text: string): Promise<ChannelDeliveryOutcome>;
}

export interface EmailDeliveryPort {
  isConfigured(): boolean;
  providerName(): 'resend' | 'smtp' | 'none';
  send(params: {
    to: string;
    subject: string;
    text: string;
    html: string;
  }): Promise<ChannelDeliveryOutcome>;
}

export interface BackendGatewayPort {
  fetchBtcPrice(): Promise<BtcMarketData>;
  fetchChannelStatus(): Promise<ChannelServerStatus>;
  inspectWallet(address: string, network: WalletNetwork): Promise<WalletScanResult>;
  dispatchAlert(request: {
    channel: AlertChannel;
    severity: AlertSeverity;
    positionName: string;
    telegramChatId: string;
    emailTo: string;
    btcPriceUsd: number;
    liquidationPriceUsd: number;
    marginCallPriceUsd: number;
    healthFactor: number;
  }): Promise<{
    deliveryMode: AlertDeliveryMode;
    message: string;
    detail: string;
  }>;
}

export interface WatchedWalletSnapshot {
  lastCollateralBtc: number;
  lastDebtUsd: number;
  lastHealthFactor: number;
  lastLiquidationLtvPct: number;
  lastSyncedAt: string;
  dataSource?: 'live_rpc' | 'mempool_api' | 'simulated_fallback';
  tokenBreakdown?: { symbol: string; balanceBtc: number }[];
}

export type WatchedWalletDraft = Omit<
  WatchedWallet,
  'id' | 'ownerId' | 'createdAt' | 'updatedAt'
>;

export interface WorkspaceRepositoryPort {
  subscribePositions(onData: (positions: BorrowPosition[]) => void): () => void;
  createPosition(draft: BorrowPositionDraft): Promise<string>;
  updatePosition(positionId: string, draft: BorrowPositionDraft): Promise<void>;
  deletePosition(positionId: string): Promise<void>;

  subscribeWallets(onData: (wallets: WatchedWallet[]) => void): () => void;
  createWallet(draft: WatchedWalletDraft): Promise<string>;
  updateWalletSnapshot(walletId: string, snapshot: WatchedWalletSnapshot): Promise<void>;
  deleteWallet(walletId: string): Promise<void>;

  loadAlertConfig(): Promise<AlertConfig | null>;
  saveAlertConfig(config: AlertConfig): Promise<void>;

  subscribeAlertLogs(onData: (logs: AlertLog[]) => void): () => void;
  createAlertLog(draft: AlertLogDraft): Promise<string>;
}
