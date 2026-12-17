import type { BtcMarketData } from '../domain/entities';
import type { FetchBtcMarketPriceQuery } from '../ports/inbound';
import type { BtcPriceFeedPort, ClockPort } from '../ports/outbound';

export function buildDeterministicSparkline(currentPrice: number, changePct: number): number[] {
  const points = 24;
  const startPrice = currentPrice / (1 + changePct / 100);
  const arr: number[] = [];
  for (let i = 0; i < points; i++) {
    const t = i / (points - 1);
    const wave = Math.sin(t * Math.PI * 3) * (currentPrice * 0.0045);
    const val = startPrice + (currentPrice - startPrice) * t + (i === points - 1 ? 0 : wave);
    arr.push(Math.round(val));
  }
  return arr;
}

interface CacheEntry {
  data: BtcMarketData;
  fetchedAtMs: number;
}

export class FetchBtcMarketPriceUseCase implements FetchBtcMarketPriceQuery {
  private cache: CacheEntry | null = null;
  private readonly cacheTtlMs: number;
  private readonly fallbackPriceUsd: number;

  constructor(
    private readonly feeds: BtcPriceFeedPort[],
    private readonly clock: ClockPort,
    options: { cacheTtlMs?: number; fallbackPriceUsd?: number } = {}
  ) {
    this.cacheTtlMs = options.cacheTtlMs ?? 15_000;
    this.fallbackPriceUsd = options.fallbackPriceUsd ?? 92_450;
  }

  async execute(): Promise<BtcMarketData> {
    const now = this.clock.nowMs();
    if (this.cache && now - this.cache.fetchedAtMs < this.cacheTtlMs) {
      return this.cache.data;
    }

    for (const feed of this.feeds) {
      try {
        const result = await feed.fetchSpotPrice();
        if (result && Number.isFinite(result.priceUsd) && result.priceUsd > 0) {
          this.cache = { data: result, fetchedAtMs: now };
          return result;
        }
      } catch {
        // Continue to next resilient price feed
      }
    }

    const fallbackPrice = this.cache?.data.priceUsd ?? this.fallbackPriceUsd;
    return {
      priceUsd: fallbackPrice,
      change24hPct: -1.84,
      high24hUsd: Math.round(fallbackPrice * 1.028),
      low24hUsd: Math.round(fallbackPrice * 0.987),
      updatedAt: this.clock.nowIso(),
      source: 'Reference Feed (Offline)',
      sparkline: buildDeterministicSparkline(fallbackPrice, -1.84),
    };
  }
}
