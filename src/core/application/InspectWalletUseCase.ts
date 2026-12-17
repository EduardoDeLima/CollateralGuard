import type { WalletScanResult } from '../domain/entities';
import { RateLimitExceededError } from '../domain/errors';
import { validateWalletInput } from '../domain/validators';
import type {
  FetchBtcMarketPriceQuery,
  InspectWalletCommand,
  InspectWalletPort,
} from '../ports/inbound';
import type { OnChainWalletPort, RateLimiterPort } from '../ports/outbound';

export class InspectWalletUseCase implements InspectWalletPort {
  private readonly maxPerMinute: number;

  constructor(
    private readonly walletPort: OnChainWalletPort,
    private readonly priceQuery: FetchBtcMarketPriceQuery,
    private readonly rateLimiter: RateLimiterPort,
    options: { maxPerMinute?: number } = {}
  ) {
    this.maxPerMinute = options.maxPerMinute ?? 20;
  }

  async execute(cmd: InspectWalletCommand): Promise<WalletScanResult> {
    const allowed = this.rateLimiter.isAllowed(
      `wallet:${cmd.clientKey}`,
      this.maxPerMinute,
      60_000
    );
    if (!allowed) {
      throw new RateLimitExceededError(
        'Too many wallet scan requests. Please wait a moment.'
      );
    }

    const { address, network } = validateWalletInput(cmd.address, cmd.network);
    const market = await this.priceQuery.execute();
    return this.walletPort.inspectWallet(address, network, market.priceUsd);
  }
}
