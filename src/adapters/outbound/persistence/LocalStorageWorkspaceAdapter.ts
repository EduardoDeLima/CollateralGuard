import type {
  AlertConfig,
  AlertLog,
  AlertLogDraft,
  BorrowPosition,
  BorrowPositionDraft,
  WatchedWallet,
} from '../../../core/domain/entities';
import { buildSeedDataForBtcPrice, DEFAULT_ALERT_CONFIG } from '../../../core/domain/seedFactory';
import type {
  ClockPort,
  WatchedWalletDraft,
  WatchedWalletSnapshot,
  WorkspaceRepositoryPort,
} from '../../../core/ports/outbound';

const LOCAL_KEYS = {
  positions: 'cg_local_positions_v1',
  wallets: 'cg_local_wallets_v1',
  alertConfig: 'cg_local_alert_config_v1',
  alertLogs: 'cg_local_alert_logs_v1',
} as const;

function loadJson<T>(key: string): T | null {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function saveJson<T>(key: string, value: T): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors in sandboxed iframes
  }
}

export class LocalStorageWorkspaceAdapter implements WorkspaceRepositoryPort {
  private positions: BorrowPosition[];
  private wallets: WatchedWallet[];
  private alertConfig: AlertConfig;
  private alertLogs: AlertLog[];
  private hasUserEdits: boolean;

  private readonly positionListeners = new Set<(items: BorrowPosition[]) => void>();
  private readonly walletListeners = new Set<(items: WatchedWallet[]) => void>();
  private readonly logListeners = new Set<(items: AlertLog[]) => void>();

  constructor(private readonly clock: ClockPort, initialSpotPriceUsd = 92_450) {
    const savedPositions = loadJson<BorrowPosition[]>(LOCAL_KEYS.positions);
    const savedWallets = loadJson<WatchedWallet[]>(LOCAL_KEYS.wallets);
    const savedConfig = loadJson<AlertConfig>(LOCAL_KEYS.alertConfig);
    const savedLogs = loadJson<AlertLog[]>(LOCAL_KEYS.alertLogs);

    this.hasUserEdits = Boolean(savedPositions || savedWallets);
    const seed = buildSeedDataForBtcPrice(initialSpotPriceUsd);

    this.positions = savedPositions ?? seed.positions;
    this.wallets = savedWallets ?? seed.wallets;
    this.alertConfig = savedConfig ?? { ...DEFAULT_ALERT_CONFIG };
    this.alertLogs = savedLogs ?? seed.alertLogs;
  }

  /**
   * Calibrates untouched local demo positions to live BTC spot price once on startup
   * so users immediately see realistic warning/safe states at any BTC price.
   */
  calibrateSeedIfUntouched(liveSpotPriceUsd: number): void {
    if (this.hasUserEdits || liveSpotPriceUsd <= 0) return;
    const seed = buildSeedDataForBtcPrice(liveSpotPriceUsd);
    this.positions = seed.positions;
    this.wallets = seed.wallets;
    this.alertLogs = seed.alertLogs;
    this.emitPositions();
    this.emitWallets();
    this.emitLogs();
  }

  private emitPositions(): void {
    const snapshot = [...this.positions];
    this.positionListeners.forEach((cb) => cb(snapshot));
  }

  private emitWallets(): void {
    const snapshot = [...this.wallets];
    this.walletListeners.forEach((cb) => cb(snapshot));
  }

  private emitLogs(): void {
    const snapshot = [...this.alertLogs];
    this.logListeners.forEach((cb) => cb(snapshot));
  }

  subscribePositions(onData: (positions: BorrowPosition[]) => void): () => void {
    this.positionListeners.add(onData);
    onData([...this.positions]);
    return () => {
      this.positionListeners.delete(onData);
    };
  }

  async createPosition(draft: BorrowPositionDraft): Promise<string> {
    this.hasUserEdits = true;
    const now = this.clock.nowIso();
    const id = `local_pos_${this.clock.nowMs()}`;
    const next: BorrowPosition = {
      ...draft,
      id,
      ownerId: 'local',
      createdAt: now,
      updatedAt: now,
    };
    this.positions = [next, ...this.positions];
    saveJson(LOCAL_KEYS.positions, this.positions);
    this.emitPositions();
    return id;
  }

  async updatePosition(positionId: string, draft: BorrowPositionDraft): Promise<void> {
    this.hasUserEdits = true;
    const now = this.clock.nowIso();
    this.positions = this.positions.map((p) =>
      p.id === positionId ? { ...p, ...draft, updatedAt: now } : p
    );
    saveJson(LOCAL_KEYS.positions, this.positions);
    this.emitPositions();
  }

  async deletePosition(positionId: string): Promise<void> {
    this.hasUserEdits = true;
    this.positions = this.positions.filter((p) => p.id !== positionId);
    saveJson(LOCAL_KEYS.positions, this.positions);
    this.emitPositions();
  }

  subscribeWallets(onData: (wallets: WatchedWallet[]) => void): () => void {
    this.walletListeners.add(onData);
    onData([...this.wallets]);
    return () => {
      this.walletListeners.delete(onData);
    };
  }

  async createWallet(draft: WatchedWalletDraft): Promise<string> {
    this.hasUserEdits = true;
    const now = this.clock.nowIso();
    const id = `local_wal_${this.clock.nowMs()}`;
    const next: WatchedWallet = {
      ...draft,
      id,
      ownerId: 'local',
      createdAt: now,
      updatedAt: now,
    };
    this.wallets = [next, ...this.wallets];
    saveJson(LOCAL_KEYS.wallets, this.wallets);
    this.emitWallets();
    return id;
  }

  async updateWalletSnapshot(walletId: string, snapshot: WatchedWalletSnapshot): Promise<void> {
    this.hasUserEdits = true;
    const now = this.clock.nowIso();
    this.wallets = this.wallets.map((w) =>
      w.id === walletId
        ? {
            ...w,
            ...snapshot,
            updatedAt: now,
          }
        : w
    );
    saveJson(LOCAL_KEYS.wallets, this.wallets);
    this.emitWallets();
  }

  async deleteWallet(walletId: string): Promise<void> {
    this.hasUserEdits = true;
    this.wallets = this.wallets.filter((w) => w.id !== walletId);
    saveJson(LOCAL_KEYS.wallets, this.wallets);
    this.emitWallets();
  }

  async loadAlertConfig(): Promise<AlertConfig | null> {
    return { ...this.alertConfig };
  }

  async saveAlertConfig(config: AlertConfig): Promise<void> {
    this.alertConfig = { ...config };
    saveJson(LOCAL_KEYS.alertConfig, this.alertConfig);
  }

  subscribeAlertLogs(onData: (logs: AlertLog[]) => void): () => void {
    this.logListeners.add(onData);
    onData([...this.alertLogs]);
    return () => {
      this.logListeners.delete(onData);
    };
  }

  async createAlertLog(draft: AlertLogDraft): Promise<string> {
    const id = `local_log_${this.clock.nowMs()}`;
    const entry: AlertLog = {
      ...draft,
      id,
      ownerId: 'local',
      createdAt: this.clock.nowIso(),
    };
    this.alertLogs = [entry, ...this.alertLogs].slice(0, 30);
    saveJson(LOCAL_KEYS.alertLogs, this.alertLogs);
    this.emitLogs();
    return id;
  }
}
