import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { HttpBackendGatewayAdapter } from '../../adapters/outbound/http/HttpBackendGatewayAdapter';
import { FirestoreWorkspaceAdapter } from '../../adapters/outbound/persistence/FirestoreWorkspaceAdapter';
import { LocalStorageWorkspaceAdapter } from '../../adapters/outbound/persistence/LocalStorageWorkspaceAdapter';
import { SystemClockAdapter } from '../../adapters/outbound/system/SystemClockAdapter';
import { createWorkspaceUseCases } from '../../composition/clientContainer';
import type {
  AlertChannel,
  AlertConfig,
  AlertLog,
  BorrowPosition,
  BorrowPositionDraft,
  BtcMarketData,
  ChannelServerStatus,
  WalletNetwork,
  WatchedWallet,
} from '../../core/domain/entities';
import { buildSeedDataForBtcPrice, DEFAULT_ALERT_CONFIG } from '../../core/domain/seedFactory';
import type { WorkspaceRepositoryPort } from '../../core/ports/outbound';
import { auth, googleProvider } from '../../lib/firebase';

const BTC_PRICE_POLL_INTERVAL_MS = 30 * 60 * 1000; // 30 minutes (48 updates/day)

const DEFAULT_BTC_MARKET: BtcMarketData = {
  priceUsd: 92_450,
  change24hPct: -1.84,
  high24hUsd: 95_120,
  low24hUsd: 91_280,
  updatedAt: new Date().toISOString(),
  source: 'Loading spot...',
  sparkline: [94200, 93800, 94100, 93500, 92900, 92450],
};

export function useCollateralGuardWorkspace() {
  const clock = useMemo(() => new SystemClockAdapter(), []);
  const backend = useMemo(
    () =>
      new HttpBackendGatewayAdapter(async () =>
        auth.currentUser ? auth.currentUser.getIdToken() : null
      ),
    []
  );
  const localRepoRef = useRef<LocalStorageWorkspaceAdapter | null>(null);
  if (!localRepoRef.current) {
    localRepoRef.current = new LocalStorageWorkspaceAdapter(clock, DEFAULT_BTC_MARKET.priceUsd);
  }

  // Auth state
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  // Domain state projected from active WorkspaceRepositoryPort
  const [positions, setPositions] = useState<BorrowPosition[]>([]);
  const [wallets, setWallets] = useState<WatchedWallet[]>([]);
  const [alertConfig, setAlertConfig] = useState<AlertConfig>(DEFAULT_ALERT_CONFIG);
  const [alertLogs, setAlertLogs] = useState<AlertLog[]>([]);

  // Market & server channel status
  const [btcMarket, setBtcMarket] = useState<BtcMarketData>(DEFAULT_BTC_MARKET);
  const [loadingPrice, setLoadingPrice] = useState(false);
  const [simulatedBtcPrice, setSimulatedBtcPrice] = useState<number | null>(null);
  const [channelStatus, setChannelStatus] = useState<ChannelServerStatus>({
    telegramConfigured: false,
    emailConfigured: false,
    emailProvider: 'none',
  });

  // Action states
  const [syncingWalletId, setSyncingWalletId] = useState<string | null>(null);
  const [sendingAlertPositionId, setSendingAlertPositionId] = useState<string | null>(null);
  const [bannerNotice, setBannerNotice] = useState<string | null>(null);

  const uid = user?.uid ?? null;

  // Swap persistence adapter cleanly based on auth state
  const repository: WorkspaceRepositoryPort = useMemo(() => {
    if (uid) {
      return new FirestoreWorkspaceAdapter(uid);
    }
    return localRepoRef.current!;
  }, [uid]);

  const useCases = useMemo(
    () => createWorkspaceUseCases(repository, backend, clock),
    [repository, backend, clock]
  );

  // Subscribe to Firebase Auth
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  // Subscribe to active WorkspaceRepositoryPort
  useEffect(() => {
    if (uid && !authReady) return;

    const unsubPositions = repository.subscribePositions(setPositions);
    const unsubWallets = repository.subscribeWallets(setWallets);
    const unsubLogs = repository.subscribeAlertLogs(setAlertLogs);

    repository
      .loadAlertConfig()
      .then((cfg) => {
        if (cfg) {
          setAlertConfig(cfg);
        } else {
          setAlertConfig({
            ...DEFAULT_ALERT_CONFIG,
            ownerId: uid ?? 'local_demo',
            emailAddress: user?.email ?? '',
          });
        }
      })
      .catch(() => {
        // Structured errors are surfaced by FirestoreWorkspaceAdapter
      });

    return () => {
      unsubPositions();
      unsubWallets();
      unsubLogs();
    };
  }, [repository, uid, authReady, user?.email]);

  // Poll live BTC price and calibrate untouched local demo data
  const refreshBtcPrice = useCallback(async () => {
    setLoadingPrice(true);
    try {
      const data = await backend.fetchBtcPrice();
      setBtcMarket(data);
      if (!auth.currentUser && data.priceUsd > 0) {
        localRepoRef.current?.calibrateSeedIfUntouched(data.priceUsd);
      }
    } catch {
      // Preserve last known market price
    } finally {
      setLoadingPrice(false);
    }
  }, [backend]);

  useEffect(() => {
    refreshBtcPrice();
    backend
      .fetchChannelStatus()
      .then(setChannelStatus)
      .catch(() => {});

    const interval = window.setInterval(refreshBtcPrice, BTC_PRICE_POLL_INTERVAL_MS);
    return () => window.clearInterval(interval);
  }, [refreshBtcPrice, backend]);

  // Evaluate automatic live breach alerts via EvaluatePortfolioBreachesUseCase (authenticated users only)
  useEffect(() => {
    if (!uid) return;
    const candidates = useCases.breachEvaluator.evaluate(
      positions,
      btcMarket.priceUsd,
      alertConfig
    );
    for (const candidate of candidates) {
      const pos = positions.find((p) => p.id === candidate.positionId);
      if (!pos) continue;
      useCases.manageAlertRules
        .sendAlertForPosition({
          position: pos,
          btcPriceUsd: btcMarket.priceUsd,
          config: alertConfig,
          severityOverride: candidate.severity,
          channelOverride: candidate.channel,
        })
        .catch(() => {});
    }
  }, [btcMarket.priceUsd, positions, alertConfig, useCases]);

  // Auth handlers
  const signInWithGoogle = async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Google sign-in was cancelled.');
    }
  };

  const signOutUser = async () => {
    await signOut(auth);
  };

  // Position use-case actions
  const savePosition = async (draft: BorrowPositionDraft, existingId?: string) => {
    await useCases.managePosition.save(draft, existingId);
  };

  const deletePosition = async (pos: BorrowPosition) => {
    await useCases.managePosition.remove(pos.id);
    setBannerNotice(`Removed "${pos.name}" from monitored positions.`);
  };

  const sendManualAlert = async (
    pos: BorrowPosition,
    onMissingConfig: () => void
  ) => {
    setSendingAlertPositionId(pos.id);
    setBannerNotice(null);
    try {
      const activePrice = simulatedBtcPrice ?? btcMarket.priceUsd;
      const result = await useCases.manageAlertRules.sendAlertForPosition({
        position: pos,
        btcPriceUsd: activePrice,
        config: alertConfig,
      });
      setBannerNotice(`${pos.name}: ${result.detail}`);
    } catch (err) {
      setBannerNotice(
        err instanceof Error
          ? err.message
          : 'Configure Telegram or Email in Alert Rules first.'
      );
      onMissingConfig();
    } finally {
      setSendingAlertPositionId(null);
    }
  };

  // Wallet watcher use-case actions
  const followWallet = async (input: {
    label: string;
    address: string;
    network: WalletNetwork;
    autoSync: boolean;
  }) => {
    await useCases.followWallet.followAndScan(input);
  };

  const syncWallet = async (wallet: WatchedWallet) => {
    setSyncingWalletId(wallet.id);
    try {
      await useCases.followWallet.resync(wallet);
      setBannerNotice(`Synced on-chain balances for "${wallet.label}".`);
    } catch (err) {
      setBannerNotice(err instanceof Error ? err.message : 'Wallet sync failed.');
    } finally {
      setSyncingWalletId(null);
    }
  };

  const deleteWallet = async (wallet: WatchedWallet) => {
    await useCases.followWallet.remove(wallet.id);
  };

  const promoteWalletToPosition = async (
    wallet: WatchedWallet,
    onPromoted: () => void
  ) => {
    await useCases.followWallet.promoteToPosition(wallet, positions);
    setBannerNotice(`Linked "${wallet.label}" into your Monitored Positions dashboard.`);
    onPromoted();
  };

  // Alert rule use-case actions
  const saveAlertConfig = async (next: AlertConfig) => {
    const saved = await useCases.manageAlertRules.saveConfig(next);
    setAlertConfig(saved);
  };

  const dispatchTestAlert = async (params: {
    positionId: string;
    channel: AlertChannel;
    telegramChatId: string;
    emailAddress: string;
  }) => {
    const activePrice = simulatedBtcPrice ?? btcMarket.priceUsd;
    const pos =
      positions.find((p) => p.id === params.positionId) ??
      positions[0] ??
      buildSeedDataForBtcPrice(activePrice).positions[0];

    return useCases.manageAlertRules.sendAlertForPosition({
      position: pos,
      btcPriceUsd: activePrice,
      config: alertConfig,
      severityOverride: 'test',
      channelOverride: params.channel,
      telegramChatIdOverride: params.telegramChatId,
      emailAddressOverride: params.emailAddress,
    });
  };

  return {
    user,
    authError,
    positions,
    wallets,
    alertConfig,
    alertLogs,
    btcMarket,
    loadingPrice,
    simulatedBtcPrice,
    setSimulatedBtcPrice,
    channelStatus,
    syncingWalletId,
    sendingAlertPositionId,
    bannerNotice,
    setBannerNotice,
    refreshBtcPrice,
    signInWithGoogle,
    signOutUser,
    savePosition,
    deletePosition,
    sendManualAlert,
    followWallet,
    syncWallet,
    deleteWallet,
    promoteWalletToPosition,
    saveAlertConfig,
    dispatchTestAlert,
  };
}
