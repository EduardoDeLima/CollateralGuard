import type {
  AlertConfig,
  AlertLog,
  AlertLogDraft,
  BorrowPosition,
  BorrowPositionDraft,
  BtcMarketData,
  ChannelServerStatus,
  WalletNetwork,
  WalletScanResult,
  WatchedWallet,
} from '../../core/domain/entities';
import type {
  AuthTokenVerifierPort,
  BackendGatewayPort,
  BtcPriceFeedPort,
  ChannelDeliveryOutcome,
  ClockPort,
  EmailDeliveryPort,
  OnChainWalletPort,
  RateLimiterPort,
  TelegramDeliveryPort,
  VerifiedUser,
  WatchedWalletDraft,
  WatchedWalletSnapshot,
  WorkspaceRepositoryPort,
} from '../../core/ports/outbound';

export class FakeAuthTokenVerifier implements AuthTokenVerifierPort {
  constructor(private readonly validTokens: Record<string, VerifiedUser> = {}) {}

  async verifyIdToken(idToken: string): Promise<VerifiedUser | null> {
    return this.validTokens[idToken] ?? null;
  }
}

export class FakeClock implements ClockPort {
  constructor(private currentMs = 1_765_970_000_000) {}

  advanceBy(ms: number): void {
    this.currentMs += ms;
  }

  nowMs(): number {
    return this.currentMs;
  }

  nowIso(): string {
    return new Date(this.currentMs).toISOString();
  }

  nowUtcString(): string {
    return new Date(this.currentMs).toUTCString();
  }
}

export class FakeRateLimiter implements RateLimiterPort {
  public allowNext = true;
  public calls: { key: string; maxRequests: number; windowMs: number }[] = [];

  isAllowed(key: string, maxRequests: number, windowMs: number): boolean {
    this.calls.push({ key, maxRequests, windowMs });
    return this.allowNext;
  }
}

export class FakePriceFeed implements BtcPriceFeedPort {
  public calls = 0;

  constructor(private readonly handler: () => Promise<BtcMarketData | null>) {}

  async fetchSpotPrice(): Promise<BtcMarketData | null> {
    this.calls += 1;
    return this.handler();
  }
}

export class FakeOnChainWalletPort implements OnChainWalletPort {
  public calls: { address: string; network: WalletNetwork; btcPriceUsd: number }[] = [];

  constructor(
    private readonly handler: (
      address: string,
      network: WalletNetwork,
      btcPriceUsd: number
    ) => Promise<WalletScanResult>
  ) {}

  async inspectWallet(
    address: string,
    network: WalletNetwork,
    btcPriceUsd: number
  ): Promise<WalletScanResult> {
    this.calls.push({ address, network, btcPriceUsd });
    return this.handler(address, network, btcPriceUsd);
  }
}

export class FakeTelegramPort implements TelegramDeliveryPort {
  public sent: { chatId: string; text: string }[] = [];

  constructor(
    private readonly configured: boolean,
    private readonly outcome?: ChannelDeliveryOutcome
  ) {}

  isConfigured(): boolean {
    return this.configured;
  }

  async send(chatId: string, text: string): Promise<ChannelDeliveryOutcome> {
    this.sent.push({ chatId, text });
    if (this.outcome) return this.outcome;
    return this.configured
      ? { delivered: true, mode: 'live', detail: `Sent to ${chatId}` }
      : { delivered: false, mode: 'simulated', detail: 'Simulated Telegram delivery' };
  }
}

export class FakeEmailPort implements EmailDeliveryPort {
  public sent: { to: string; subject: string; text: string; html: string }[] = [];

  constructor(
    private readonly provider: 'resend' | 'smtp' | 'none',
    private readonly outcome?: ChannelDeliveryOutcome
  ) {}

  isConfigured(): boolean {
    return this.provider !== 'none';
  }

  providerName(): 'resend' | 'smtp' | 'none' {
    return this.provider;
  }

  async send(params: {
    to: string;
    subject: string;
    text: string;
    html: string;
  }): Promise<ChannelDeliveryOutcome> {
    this.sent.push(params);
    if (this.outcome) return this.outcome;
    return this.isConfigured()
      ? { delivered: true, mode: 'live', detail: `Emailed ${params.to}` }
      : { delivered: false, mode: 'simulated', detail: 'Simulated Email delivery' };
  }
}

export class InMemoryWorkspaceRepository implements WorkspaceRepositoryPort {
  public positions: BorrowPosition[] = [];
  public wallets: WatchedWallet[] = [];
  public alertConfig: AlertConfig | null = null;
  public alertLogs: AlertLog[] = [];
  private idSeq = 1;

  subscribePositions(onData: (positions: BorrowPosition[]) => void): () => void {
    onData([...this.positions]);
    return () => {};
  }

  async createPosition(draft: BorrowPositionDraft): Promise<string> {
    const id = `pos_${this.idSeq++}`;
    this.positions.unshift({ id, ownerId: 'test_user', ...draft });
    return id;
  }

  async updatePosition(positionId: string, draft: BorrowPositionDraft): Promise<void> {
    this.positions = this.positions.map((p) =>
      p.id === positionId ? { ...p, ...draft } : p
    );
  }

  async deletePosition(positionId: string): Promise<void> {
    this.positions = this.positions.filter((p) => p.id !== positionId);
  }

  subscribeWallets(onData: (wallets: WatchedWallet[]) => void): () => void {
    onData([...this.wallets]);
    return () => {};
  }

  async createWallet(draft: WatchedWalletDraft): Promise<string> {
    const id = `wal_${this.idSeq++}`;
    this.wallets.unshift({ id, ownerId: 'test_user', ...draft });
    return id;
  }

  async updateWalletSnapshot(
    walletId: string,
    snapshot: WatchedWalletSnapshot
  ): Promise<void> {
    this.wallets = this.wallets.map((w) =>
      w.id === walletId ? { ...w, ...snapshot } : w
    );
  }

  async deleteWallet(walletId: string): Promise<void> {
    this.wallets = this.wallets.filter((w) => w.id !== walletId);
  }

  async loadAlertConfig(): Promise<AlertConfig | null> {
    return this.alertConfig;
  }

  async saveAlertConfig(config: AlertConfig): Promise<void> {
    this.alertConfig = { ...config };
  }

  subscribeAlertLogs(onData: (logs: AlertLog[]) => void): () => void {
    onData([...this.alertLogs]);
    return () => {};
  }

  async createAlertLog(draft: AlertLogDraft): Promise<string> {
    const id = `log_${this.idSeq++}`;
    this.alertLogs.unshift({
      id,
      ownerId: 'test_user',
      ...draft,
      createdAt: new Date().toISOString(),
    });
    return id;
  }
}

export class FakeBackendGateway implements BackendGatewayPort {
  public dispatchedAlerts: Parameters<BackendGatewayPort['dispatchAlert']>[0][] = [];
  public scanResponse: WalletScanResult = {
    address: '0x71C7656EC7ab88b098defB751B7401B5f6d8976F',
    network: 'ethereum',
    collateralBtc: 2.0,
    collateralUsd: 100_000,
    debtUsd: 50_000,
    liquidationLtvPct: 78,
    healthFactor: 1.56,
    tokenBreakdown: [{ symbol: 'WBTC', balanceBtc: 2.0 }],
    dataSource: 'live_rpc',
    syncedAt: '2026-12-17T12:00:00.000Z',
  };

  async fetchBtcPrice(): Promise<BtcMarketData> {
    return {
      priceUsd: 50_000,
      change24hPct: 2.1,
      high24hUsd: 51_000,
      low24hUsd: 48_500,
      updatedAt: '2026-12-17T12:00:00.000Z',
      source: 'Fake Spot',
      sparkline: [49000, 49500, 50000],
    };
  }

  async fetchChannelStatus(): Promise<ChannelServerStatus> {
    return { telegramConfigured: true, emailConfigured: true, emailProvider: 'resend' };
  }

  async inspectWallet(address: string, network: WalletNetwork): Promise<WalletScanResult> {
    return { ...this.scanResponse, address, network };
  }

  async dispatchAlert(
    request: Parameters<BackendGatewayPort['dispatchAlert']>[0]
  ): Promise<{ deliveryMode: 'live' | 'simulated' | 'failed'; message: string; detail: string }> {
    this.dispatchedAlerts.push(request);
    return {
      deliveryMode: 'live',
      message: `Alert for ${request.positionName}`,
      detail: `Delivered via ${request.channel}`,
    };
  }
}
