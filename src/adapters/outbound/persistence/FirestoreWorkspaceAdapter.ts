import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Timestamp,
} from 'firebase/firestore';
import type {
  AlertConfig,
  AlertLog,
  AlertLogDraft,
  BorrowPosition,
  BorrowPositionDraft,
  WatchedWallet,
} from '../../../core/domain/entities';
import type {
  WatchedWalletDraft,
  WatchedWalletSnapshot,
  WorkspaceRepositoryPort,
} from '../../../core/ports/outbound';
import { db, handleFirestoreError, OperationType } from '../../../lib/firebase';

function makeSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

function timestampToIso(val: unknown): string {
  if (!val) return new Date().toISOString();
  if (typeof val === 'string') return val;
  if (typeof (val as Timestamp).toDate === 'function') {
    return (val as Timestamp).toDate().toISOString();
  }
  return new Date().toISOString();
}

export class FirestoreWorkspaceAdapter implements WorkspaceRepositoryPort {
  constructor(private readonly userId: string) {}

  subscribePositions(onData: (positions: BorrowPosition[]) => void): () => void {
    const path = `users/${this.userId}/positions`;
    const q = query(collection(db, path), where('ownerId', '==', this.userId), limit(50));
    return onSnapshot(
      q,
      (snap) => {
        const items: BorrowPosition[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            ownerId: String(data.ownerId ?? this.userId),
            name: String(data.name ?? ''),
            protocol: data.protocol,
            network: data.network,
            walletAddress: String(data.walletAddress ?? ''),
            collateralBtc: Number(data.collateralBtc ?? 0),
            borrowedUsd: Number(data.borrowedUsd ?? 0),
            liquidationLtvPct: Number(data.liquidationLtvPct ?? 78),
            marginCallLtvPct: Number(data.marginCallLtvPct ?? 68),
            alertBufferPct: Number(data.alertBufferPct ?? 10),
            borrowApyPct: Number(data.borrowApyPct ?? 0),
            alertsEnabled: Boolean(data.alertsEnabled),
            source: data.source === 'wallet_sync' ? 'wallet_sync' : 'manual',
            createdAt: timestampToIso(data.createdAt),
            updatedAt: timestampToIso(data.updatedAt),
          };
        });
        onData(items);
      },
      (error) => handleFirestoreError(error, OperationType.LIST, path)
    );
  }

  async createPosition(input: BorrowPositionDraft): Promise<string> {
    const id = makeSafeId('pos');
    const path = `users/${this.userId}/positions/${id}`;
    const liqLtv = Math.min(99.5, Math.max(2, Number(input.liquidationLtvPct)));
    const mcLtv = Math.min(liqLtv, Math.max(2, Number(input.marginCallLtvPct)));

    try {
      await setDoc(doc(db, path), {
        ownerId: this.userId,
        name: input.name.trim().slice(0, 80),
        protocol: input.protocol,
        network: input.network,
        walletAddress: input.walletAddress.trim().slice(0, 100),
        collateralBtc: Math.min(1_000_000, Math.max(0.000001, Number(input.collateralBtc))),
        borrowedUsd: Math.min(10_000_000_000, Math.max(0, Number(input.borrowedUsd))),
        liquidationLtvPct: liqLtv,
        marginCallLtvPct: mcLtv,
        alertBufferPct: Math.min(50, Math.max(0, Number(input.alertBufferPct))),
        borrowApyPct: Math.min(200, Math.max(0, Number(input.borrowApyPct))),
        alertsEnabled: Boolean(input.alertsEnabled),
        source: input.source,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return id;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  }

  async updatePosition(positionId: string, input: BorrowPositionDraft): Promise<void> {
    const path = `users/${this.userId}/positions/${positionId}`;
    const liqLtv = Math.min(99.5, Math.max(2, Number(input.liquidationLtvPct)));
    const mcLtv = Math.min(liqLtv, Math.max(2, Number(input.marginCallLtvPct)));

    try {
      await updateDoc(doc(db, path), {
        name: input.name.trim().slice(0, 80),
        protocol: input.protocol,
        network: input.network,
        walletAddress: input.walletAddress.trim().slice(0, 100),
        collateralBtc: Math.min(1_000_000, Math.max(0.000001, Number(input.collateralBtc))),
        borrowedUsd: Math.min(10_000_000_000, Math.max(0, Number(input.borrowedUsd))),
        liquidationLtvPct: liqLtv,
        marginCallLtvPct: mcLtv,
        alertBufferPct: Math.min(50, Math.max(0, Number(input.alertBufferPct))),
        borrowApyPct: Math.min(200, Math.max(0, Number(input.borrowApyPct))),
        alertsEnabled: Boolean(input.alertsEnabled),
        source: input.source,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }

  async deletePosition(positionId: string): Promise<void> {
    const path = `users/${this.userId}/positions/${positionId}`;
    try {
      await deleteDoc(doc(db, path));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  }

  subscribeWallets(onData: (wallets: WatchedWallet[]) => void): () => void {
    const path = `users/${this.userId}/wallets`;
    const q = query(collection(db, path), where('ownerId', '==', this.userId), limit(30));
    return onSnapshot(
      q,
      (snap) => {
        const items: WatchedWallet[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            ownerId: String(data.ownerId ?? this.userId),
            label: String(data.label ?? ''),
            address: String(data.address ?? ''),
            network: data.network,
            autoSync: Boolean(data.autoSync),
            lastCollateralBtc: Number(data.lastCollateralBtc ?? 0),
            lastDebtUsd: Number(data.lastDebtUsd ?? 0),
            lastHealthFactor: Number(data.lastHealthFactor ?? 0),
            lastLiquidationLtvPct: Number(data.lastLiquidationLtvPct ?? 78),
            lastSyncedAt: String(data.lastSyncedAt ?? ''),
            createdAt: timestampToIso(data.createdAt),
            updatedAt: timestampToIso(data.updatedAt),
          };
        });
        onData(items);
      },
      (error) => handleFirestoreError(error, OperationType.LIST, path)
    );
  }

  async createWallet(input: WatchedWalletDraft): Promise<string> {
    const id = makeSafeId('wal');
    const path = `users/${this.userId}/wallets/${id}`;
    try {
      await setDoc(doc(db, path), {
        ownerId: this.userId,
        label: input.label.trim().slice(0, 60),
        address: input.address.trim().slice(0, 100),
        network: input.network,
        autoSync: Boolean(input.autoSync),
        lastCollateralBtc: Math.max(0, Number(input.lastCollateralBtc)),
        lastDebtUsd: Math.max(0, Number(input.lastDebtUsd)),
        lastHealthFactor: Math.min(1_000_000, Math.max(0, Number(input.lastHealthFactor))),
        lastLiquidationLtvPct: Math.min(100, Math.max(0, Number(input.lastLiquidationLtvPct))),
        lastSyncedAt: input.lastSyncedAt.slice(0, 40),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return id;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  }

  async updateWalletSnapshot(walletId: string, snapshot: WatchedWalletSnapshot): Promise<void> {
    const path = `users/${this.userId}/wallets/${walletId}`;
    try {
      await updateDoc(doc(db, path), {
        lastCollateralBtc: Math.max(0, Number(snapshot.lastCollateralBtc)),
        lastDebtUsd: Math.max(0, Number(snapshot.lastDebtUsd)),
        lastHealthFactor: Math.min(1_000_000, Math.max(0, Number(snapshot.lastHealthFactor))),
        lastLiquidationLtvPct: Math.min(100, Math.max(0, Number(snapshot.lastLiquidationLtvPct))),
        lastSyncedAt: snapshot.lastSyncedAt.slice(0, 40),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }

  async deleteWallet(walletId: string): Promise<void> {
    const path = `users/${this.userId}/wallets/${walletId}`;
    try {
      await deleteDoc(doc(db, path));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  }

  async loadAlertConfig(): Promise<AlertConfig | null> {
    const path = `users/${this.userId}/alertConfig/settings`;
    try {
      const snap = await getDoc(doc(db, path));
      if (!snap.exists()) return null;
      const data = snap.data();
      return {
        ownerId: this.userId,
        telegramEnabled: Boolean(data.telegramEnabled),
        telegramChatId: String(data.telegramChatId ?? ''),
        emailEnabled: Boolean(data.emailEnabled),
        emailAddress: String(data.emailAddress ?? ''),
        globalBufferPct: Number(data.globalBufferPct ?? 12),
        cooldownMinutes: Number(data.cooldownMinutes ?? 30),
        autoNotifyOnBreach: Boolean(data.autoNotifyOnBreach),
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, path);
    }
  }

  async saveAlertConfig(config: AlertConfig): Promise<void> {
    const path = `users/${this.userId}/alertConfig/settings`;
    const ref = doc(db, path);
    try {
      const existingSnap = await getDoc(ref);
      const payload = {
        telegramEnabled: Boolean(config.telegramEnabled),
        telegramChatId: config.telegramChatId.trim().slice(0, 64),
        emailEnabled: Boolean(config.emailEnabled),
        emailAddress: config.emailAddress.trim().slice(0, 120),
        globalBufferPct: Math.min(50, Math.max(1, Number(config.globalBufferPct))),
        cooldownMinutes: Math.min(1440, Math.max(1, Number(config.cooldownMinutes))),
        autoNotifyOnBreach: Boolean(config.autoNotifyOnBreach),
        updatedAt: serverTimestamp(),
      };
      if (existingSnap.exists()) {
        await updateDoc(ref, payload);
      } else {
        await setDoc(ref, {
          ownerId: this.userId,
          ...payload,
          createdAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }

  subscribeAlertLogs(onData: (logs: AlertLog[]) => void): () => void {
    const path = `users/${this.userId}/alertLogs`;
    const q = query(collection(db, path), where('ownerId', '==', this.userId), limit(30));
    return onSnapshot(
      q,
      (snap) => {
        const items: AlertLog[] = snap.docs
          .map((d) => {
            const data = d.data();
            return {
              id: d.id,
              ownerId: String(data.ownerId ?? this.userId),
              positionName: String(data.positionName ?? ''),
              severity: data.severity,
              channel: data.channel,
              deliveryMode: data.deliveryMode,
              btcPriceUsd: Number(data.btcPriceUsd ?? 0),
              liquidationPriceUsd: Number(data.liquidationPriceUsd ?? 0),
              message: String(data.message ?? ''),
              createdAt: timestampToIso(data.createdAt),
            };
          })
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        onData(items);
      },
      (error) => handleFirestoreError(error, OperationType.LIST, path)
    );
  }

  async createAlertLog(input: AlertLogDraft): Promise<string> {
    const id = makeSafeId('log');
    const path = `users/${this.userId}/alertLogs/${id}`;
    try {
      await setDoc(doc(db, path), {
        ownerId: this.userId,
        positionName: input.positionName.trim().slice(0, 80),
        severity: input.severity,
        channel: input.channel,
        deliveryMode: input.deliveryMode,
        btcPriceUsd: Math.max(1, Number(input.btcPriceUsd)),
        liquidationPriceUsd: Math.max(0, Number(input.liquidationPriceUsd)),
        message: input.message.trim().slice(0, 600),
        createdAt: serverTimestamp(),
      });
      return id;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  }
}
