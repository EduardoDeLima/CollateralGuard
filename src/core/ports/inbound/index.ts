import type {
  AlertChannel,
  AlertDeliveryMode,
  AlertSeverity,
  BtcMarketData,
  ChannelServerStatus,
  WalletScanResult,
} from '../../domain/entities';
import type { ChannelDeliveryOutcome } from '../outbound';

export interface FetchBtcMarketPriceQuery {
  execute(): Promise<BtcMarketData>;
}

export interface InspectWalletCommand {
  address: string;
  network: string;
  clientKey: string;
}

export interface InspectWalletPort {
  execute(cmd: InspectWalletCommand): Promise<WalletScanResult>;
}

export interface DispatchAlertCommand {
  channel: string;
  severity: string;
  positionName: string;
  telegramChatId: string;
  emailTo: string;
  btcPriceUsd: number;
  liquidationPriceUsd: number;
  marginCallPriceUsd?: number;
  healthFactor?: number;
  clientKey: string;
}

export interface DispatchAlertResult {
  deliveryMode: AlertDeliveryMode;
  message: string;
  results: {
    telegram?: ChannelDeliveryOutcome;
    email?: ChannelDeliveryOutcome;
  };
}

export interface DispatchAlertPort {
  execute(cmd: DispatchAlertCommand): Promise<DispatchAlertResult>;
  getChannelStatus(): ChannelServerStatus;
}

export interface BreachDispatchCandidate {
  positionId: string;
  positionName: string;
  severity: Extract<AlertSeverity, 'warning' | 'margin_call' | 'liquidated'>;
  channel: AlertChannel;
  liquidationPriceUsd: number;
  marginCallPriceUsd: number;
  healthFactor: number;
}
