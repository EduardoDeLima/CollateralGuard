import type {
  AlertChannel,
  AlertConfig,
  AlertDeliveryMode,
  AlertSeverity,
  BorrowPosition,
  BorrowPositionDraft,
  WalletNetwork,
  WatchedWallet,
} from '../domain/entities';
import { DomainValidationError } from '../domain/errors';
import { calculatePositionRisk } from '../domain/riskCalculator';
import {
  isValidEmail,
  isValidTelegramChatId,
  validateAlertConfig,
  validatePositionDraft,
  validateWalletInput,
} from '../domain/validators';
import type { BackendGatewayPort, WorkspaceRepositoryPort } from '../ports/outbound';

export class ManagePositionUseCase {
  constructor(private readonly repo: WorkspaceRepositoryPort) {}

  async save(draft: BorrowPositionDraft, existingId?: string): Promise<string> {
    const validated = validatePositionDraft(draft);
    if (existingId) {
      await this.repo.updatePosition(existingId, validated);
      return existingId;
    }
    return this.repo.createPosition(validated);
  }

  async remove(positionId: string): Promise<void> {
    await this.repo.deletePosition(positionId);
  }
}

export class FollowWalletUseCase {
  constructor(
    private readonly repo: WorkspaceRepositoryPort,
    private readonly backend: BackendGatewayPort,
    private readonly managePosition: ManagePositionUseCase
  ) {}

  async followAndScan(input: {
    label: string;
    address: string;
    network: WalletNetwork;
    autoSync: boolean;
  }): Promise<string> {
    const trimmedLabel = input.label.trim();
    if (!trimmedLabel || trimmedLabel.length > 60) {
      throw new DomainValidationError('Enter a wallet label (1 to 60 characters).');
    }

    const { address, network } = validateWalletInput(input.address, input.network);
    const scan = await this.backend.inspectWallet(address, network);

    const walletId = await this.repo.createWallet({
      label: trimmedLabel,
      address,
      network,
      autoSync: input.autoSync,
      lastCollateralBtc: scan.collateralBtc,
      lastDebtUsd: scan.debtUsd,
      lastHealthFactor: scan.healthFactor,
      lastLiquidationLtvPct: scan.liquidationLtvPct || 78,
      lastSyncedAt: scan.syncedAt,
      dataSource: scan.dataSource,
      tokenBreakdown: scan.tokenBreakdown,
    });

    if (input.autoSync && scan.collateralBtc > 0) {
      const liqLtv = scan.liquidationLtvPct || 78;
      await this.managePosition.save({
        name: `${trimmedLabel} (On-Chain)`,
        protocol: network === 'bitcoin' ? 'custom' : 'aave_v3',
        network,
        walletAddress: address,
        collateralBtc: scan.collateralBtc,
        borrowedUsd: scan.debtUsd,
        liquidationLtvPct: liqLtv,
        marginCallLtvPct: Math.max(50, Math.min(liqLtv, liqLtv - 10)),
        alertBufferPct: 10,
        borrowApyPct: 5.4,
        alertsEnabled: true,
        source: 'wallet_sync',
      });
    }

    return walletId;
  }

  async resync(wallet: WatchedWallet): Promise<void> {
    const scan = await this.backend.inspectWallet(wallet.address, wallet.network);
    await this.repo.updateWalletSnapshot(wallet.id, {
      lastCollateralBtc: scan.collateralBtc,
      lastDebtUsd: scan.debtUsd,
      lastHealthFactor: scan.healthFactor,
      lastLiquidationLtvPct: scan.liquidationLtvPct || 78,
      lastSyncedAt: scan.syncedAt,
      dataSource: scan.dataSource,
      tokenBreakdown: scan.tokenBreakdown,
    });
  }

  async promoteToPosition(
    wallet: WatchedWallet,
    existingPositions: BorrowPosition[]
  ): Promise<string> {
    const existing = existingPositions.find(
      (p) => p.walletAddress.toLowerCase() === wallet.address.toLowerCase()
    );
    const collateral = wallet.lastCollateralBtc > 0 ? wallet.lastCollateralBtc : 1.0;
    const liqLtv = wallet.lastLiquidationLtvPct || 78;

    return this.managePosition.save(
      {
        name: existing ? existing.name : `${wallet.label} Vault`,
        protocol: wallet.network === 'bitcoin' ? 'custom' : 'aave_v3',
        network: wallet.network,
        walletAddress: wallet.address,
        collateralBtc: collateral,
        borrowedUsd: wallet.lastDebtUsd,
        liquidationLtvPct: liqLtv,
        marginCallLtvPct: Math.max(50, Math.min(liqLtv, liqLtv - 10)),
        alertBufferPct: 10,
        borrowApyPct: 5.4,
        alertsEnabled: true,
        source: 'wallet_sync',
      },
      existing?.id
    );
  }

  async remove(walletId: string): Promise<void> {
    await this.repo.deleteWallet(walletId);
  }
}

export class ManageAlertRulesUseCase {
  constructor(
    private readonly repo: WorkspaceRepositoryPort,
    private readonly backend: BackendGatewayPort
  ) {}

  async saveConfig(config: AlertConfig): Promise<AlertConfig> {
    const validated = validateAlertConfig(config);
    await this.repo.saveAlertConfig(validated);
    return validated;
  }

  async sendAlertForPosition(params: {
    position: BorrowPosition;
    btcPriceUsd: number;
    config: AlertConfig;
    severityOverride?: AlertSeverity;
    channelOverride?: AlertChannel;
    telegramChatIdOverride?: string;
    emailAddressOverride?: string;
  }): Promise<{ deliveryMode: AlertDeliveryMode; detail: string }> {
    const risk = calculatePositionRisk(params.position, params.btcPriceUsd);
    const severity: AlertSeverity =
      params.severityOverride ?? (risk.status === 'safe' ? 'test' : risk.status);

    const tgChat = (params.telegramChatIdOverride ?? params.config.telegramChatId).trim();
    const email = (params.emailAddressOverride ?? params.config.emailAddress).trim();

    let channel: AlertChannel;
    if (params.channelOverride) {
      channel = params.channelOverride;
    } else {
      const canTg = params.config.telegramEnabled && isValidTelegramChatId(tgChat);
      const canEmail = params.config.emailEnabled && isValidEmail(email);
      if (canTg && canEmail) channel = 'both';
      else if (canTg) channel = 'telegram';
      else if (canEmail) channel = 'email';
      else {
        throw new DomainValidationError(
          'Configure a Telegram Chat ID or Email address in Alert Rules before sending alerts.'
        );
      }
    }

    const liqPrice = Number.isFinite(risk.liquidationPriceUsd) ? risk.liquidationPriceUsd : 0;
    const mcPrice = Number.isFinite(risk.marginCallPriceUsd) ? risk.marginCallPriceUsd : 0;
    const hf = Number.isFinite(risk.healthFactor) ? risk.healthFactor : 0;

    const result = await this.backend.dispatchAlert({
      channel,
      severity,
      positionName: params.position.name,
      telegramChatId: tgChat,
      emailTo: email,
      btcPriceUsd: params.btcPriceUsd,
      liquidationPriceUsd: liqPrice,
      marginCallPriceUsd: mcPrice,
      healthFactor: hf,
    });

    await this.repo.createAlertLog({
      positionName: params.position.name,
      severity,
      channel,
      deliveryMode: result.deliveryMode,
      btcPriceUsd: params.btcPriceUsd,
      liquidationPriceUsd: Math.round(liqPrice),
      message: (result.message || result.detail).replace(/\n/g, ' · ').slice(0, 580),
    });

    return { deliveryMode: result.deliveryMode, detail: result.detail };
  }
}
