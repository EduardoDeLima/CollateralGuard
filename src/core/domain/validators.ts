import {
  ALLOWED_POSITION_NETWORKS,
  ALLOWED_PROTOCOLS,
  ALLOWED_WALLET_NETWORKS,
  type AlertConfig,
  type BorrowPositionDraft,
  type WalletNetwork,
} from './entities';
import { DomainValidationError } from './errors';

const EVM_REGEX = /^0x[a-fA-F0-9]{40}$/;
const BTC_REGEX = /^(bc1[a-zA-HJ-NP-Z0-9]{25,62}|[13][a-km-zA-HJ-NP-Z1-9]{25,34})$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TELEGRAM_CHAT_REGEX = /^(@[a-zA-Z0-9_]{3,60}|-?[0-9]{4,20})$/;

export function isValidWalletAddressForNetwork(address: string, network: WalletNetwork): boolean {
  const trimmed = address.trim();
  return network === 'bitcoin' ? BTC_REGEX.test(trimmed) : EVM_REGEX.test(trimmed);
}

export function isValidAnyWalletAddress(address: string): boolean {
  const trimmed = address.trim();
  return EVM_REGEX.test(trimmed) || BTC_REGEX.test(trimmed);
}

export function isValidEmail(email: string): boolean {
  return EMAIL_REGEX.test(email.trim());
}

export function isValidTelegramChatId(chatId: string): boolean {
  return TELEGRAM_CHAT_REGEX.test(chatId.trim());
}

export function assertValidWalletNetwork(network: string): asserts network is WalletNetwork {
  if (!ALLOWED_WALLET_NETWORKS.includes(network as WalletNetwork)) {
    throw new DomainValidationError('Unsupported network selected.');
  }
}

export function validateWalletInput(address: string, network: string): {
  address: string;
  network: WalletNetwork;
} {
  assertValidWalletNetwork(network);
  const trimmed = address.trim();
  if (!isValidWalletAddressForNetwork(trimmed, network)) {
    throw new DomainValidationError(
      network === 'bitcoin'
        ? 'Enter a valid Bitcoin mainnet address (bc1..., 1..., or 3...).'
        : 'Enter a valid 42-character EVM wallet address starting with 0x.'
    );
  }
  return { address: trimmed, network };
}

export function validatePositionDraft(draft: BorrowPositionDraft): BorrowPositionDraft {
  const name = draft.name.trim();
  if (!name || name.length > 80) {
    throw new DomainValidationError('Enter a position name (1 to 80 characters).');
  }
  if (!ALLOWED_PROTOCOLS.includes(draft.protocol)) {
    throw new DomainValidationError('Select a valid borrowing protocol.');
  }
  if (!ALLOWED_POSITION_NETWORKS.includes(draft.network)) {
    throw new DomainValidationError('Select a valid network.');
  }
  const walletAddress = draft.walletAddress.trim();
  if (walletAddress && (walletAddress.length > 100 || !isValidAnyWalletAddress(walletAddress))) {
    throw new DomainValidationError(
      'Wallet address must be a valid EVM (0x...) or Bitcoin (bc1.../1.../3...) address.'
    );
  }
  if (!Number.isFinite(draft.collateralBtc) || draft.collateralBtc <= 0 || draft.collateralBtc > 1_000_000) {
    throw new DomainValidationError('Collateral BTC must be greater than 0.');
  }
  if (!Number.isFinite(draft.borrowedUsd) || draft.borrowedUsd < 0 || draft.borrowedUsd > 10_000_000_000) {
    throw new DomainValidationError('Borrowed USD must be 0 or greater.');
  }
  if (!Number.isFinite(draft.liquidationLtvPct) || draft.liquidationLtvPct <= 1 || draft.liquidationLtvPct > 99.5) {
    throw new DomainValidationError('Liquidation LTV must be between 2% and 99.5%.');
  }
  if (
    !Number.isFinite(draft.marginCallLtvPct) ||
    draft.marginCallLtvPct <= 1 ||
    draft.marginCallLtvPct > draft.liquidationLtvPct
  ) {
    throw new DomainValidationError(
      'Margin Call LTV must be greater than 1% and less than or equal to Liquidation LTV.'
    );
  }
  if (!Number.isFinite(draft.alertBufferPct) || draft.alertBufferPct < 0 || draft.alertBufferPct > 50) {
    throw new DomainValidationError('Alert Buffer must be between 0% and 50%.');
  }
  if (!Number.isFinite(draft.borrowApyPct) || draft.borrowApyPct < 0 || draft.borrowApyPct > 200) {
    throw new DomainValidationError('Borrow APY must be between 0% and 200%.');
  }

  return {
    ...draft,
    name,
    walletAddress,
    alertsEnabled: Boolean(draft.alertsEnabled),
  };
}

export function validateAlertConfig(config: AlertConfig): AlertConfig {
  const telegramChatId = config.telegramChatId.trim();
  const emailAddress = config.emailAddress.trim();

  if (config.telegramEnabled && telegramChatId && !isValidTelegramChatId(telegramChatId)) {
    throw new DomainValidationError(
      'Telegram Chat ID must be numeric (e.g. 123456789) or a valid @username.'
    );
  }
  if (config.emailEnabled && emailAddress && !isValidEmail(emailAddress)) {
    throw new DomainValidationError('Enter a valid destination email address.');
  }
  if (!Number.isFinite(config.globalBufferPct) || config.globalBufferPct < 1 || config.globalBufferPct > 50) {
    throw new DomainValidationError('Warning proximity buffer must be between 1% and 50%.');
  }
  if (!Number.isFinite(config.cooldownMinutes) || config.cooldownMinutes < 1 || config.cooldownMinutes > 1440) {
    throw new DomainValidationError('Alert cooldown must be between 1 and 1440 minutes.');
  }

  return {
    ...config,
    telegramChatId: telegramChatId.slice(0, 64),
    emailAddress: emailAddress.slice(0, 120),
    telegramEnabled: Boolean(config.telegramEnabled),
    emailEnabled: Boolean(config.emailEnabled),
    autoNotifyOnBreach: Boolean(config.autoNotifyOnBreach),
  };
}
