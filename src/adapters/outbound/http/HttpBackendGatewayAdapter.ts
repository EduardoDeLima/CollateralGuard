import type {
  AlertChannel,
  AlertDeliveryMode,
  AlertSeverity,
  BtcMarketData,
  ChannelServerStatus,
  WalletNetwork,
  WalletScanResult,
} from '../../../core/domain/entities';
import type { BackendGatewayPort } from '../../../core/ports/outbound';

export type AuthTokenProvider = () => Promise<string | null>;

export class HttpBackendGatewayAdapter implements BackendGatewayPort {
  constructor(private readonly getAuthToken: AuthTokenProvider = async () => null) {}

  private async buildAuthHeaders(): Promise<Record<string, string>> {
    const token = await this.getAuthToken();
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
    return headers;
  }

  async fetchBtcPrice(): Promise<BtcMarketData> {
    const res = await fetch('/api/btc-price');
    if (!res.ok) {
      throw new Error('Failed to fetch live Bitcoin spot price.');
    }
    return (await res.json()) as BtcMarketData;
  }

  async fetchChannelStatus(): Promise<ChannelServerStatus> {
    const res = await fetch('/api/alerts/channels-status');
    if (!res.ok) {
      throw new Error('Failed to check alert channel status.');
    }
    return (await res.json()) as ChannelServerStatus;
  }

  async inspectWallet(address: string, network: WalletNetwork): Promise<WalletScanResult> {
    const headers = await this.buildAuthHeaders();
    const res = await fetch('/api/wallets/inspect', {
      method: 'POST',
      headers,
      body: JSON.stringify({ address, network }),
    });
    const data = (await res.json()) as WalletScanResult & { error?: string };
    if (!res.ok) {
      throw new Error(data.error || 'Wallet inspection failed.');
    }
    return data;
  }

  async dispatchAlert(request: {
    channel: AlertChannel;
    severity: AlertSeverity;
    positionName: string;
    telegramChatId: string;
    emailTo: string;
    btcPriceUsd: number;
    liquidationPriceUsd: number;
    marginCallPriceUsd: number;
    healthFactor: number;
  }): Promise<{ deliveryMode: AlertDeliveryMode; message: string; detail: string }> {
    const headers = await this.buildAuthHeaders();
    const res = await fetch('/api/alerts/dispatch', {
      method: 'POST',
      headers,
      body: JSON.stringify(request),
    });

    const data = (await res.json()) as {
      error?: string;
      deliveryMode: AlertDeliveryMode;
      message: string;
      results?: {
        telegram?: { detail: string };
        email?: { detail: string };
      };
    };

    if (!res.ok) {
      throw new Error(data.error || 'Alert dispatch failed.');
    }

    const detail = [data.results?.telegram?.detail, data.results?.email?.detail]
      .filter(Boolean)
      .join(' ');

    return {
      deliveryMode: data.deliveryMode,
      message: data.message,
      detail: detail || 'Alert processed.',
    };
  }
}
