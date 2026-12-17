import { buildDeterministicSparkline } from '../../../core/application/FetchBtcMarketPriceUseCase';
import type { BtcMarketData } from '../../../core/domain/entities';
import type { BtcPriceFeedPort, ClockPort } from '../../../core/ports/outbound';
import { fetchWithTimeout } from '../http/fetchWithTimeout';

export class CoinGeckoPriceFeedAdapter implements BtcPriceFeedPort {
  constructor(private readonly clock: ClockPort) {}

  async fetchSpotPrice(): Promise<BtcMarketData | null> {
    try {
      const res = await fetchWithTimeout(
        'https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&ids=bitcoin&sparkline=true&price_change_percentage=24h',
        { headers: { Accept: 'application/json', 'User-Agent': 'CollateralGuard/1.0' } },
        4000
      );
      if (!res.ok) return null;

      const json = (await res.json()) as Array<{
        current_price?: number;
        price_change_percentage_24h?: number;
        high_24h?: number;
        low_24h?: number;
        sparkline_in_7d?: { price?: number[] };
      }>;
      const btc = json?.[0];
      if (!btc || typeof btc.current_price !== 'number' || btc.current_price <= 0) {
        return null;
      }

      const changePct = btc.price_change_percentage_24h ?? 0;
      const spark =
        btc.sparkline_in_7d?.price?.slice(-24) ??
        buildDeterministicSparkline(btc.current_price, changePct);

      return {
        priceUsd: btc.current_price,
        change24hPct: Number(changePct.toFixed(2)),
        high24hUsd: btc.high_24h ?? btc.current_price * 1.02,
        low24hUsd: btc.low_24h ?? btc.current_price * 0.98,
        updatedAt: this.clock.nowIso(),
        source: 'CoinGecko Spot',
        sparkline: spark.map((p: number) => Math.round(p)),
      };
    } catch {
      return null;
    }
  }
}

export class CoinbasePriceFeedAdapter implements BtcPriceFeedPort {
  constructor(private readonly clock: ClockPort) {}

  async fetchSpotPrice(): Promise<BtcMarketData | null> {
    try {
      const res = await fetchWithTimeout(
        'https://api.exchange.coinbase.com/products/BTC-USD/stats',
        { headers: { Accept: 'application/json', 'User-Agent': 'CollateralGuard/1.0' } },
        4000
      );
      if (!res.ok) return null;

      const stats = (await res.json()) as {
        last?: string;
        open?: string;
        high?: string;
        low?: string;
      };
      const last = Number(stats.last);
      const open = Number(stats.open);
      if (!Number.isFinite(last) || last <= 0) return null;

      const changePct =
        Number.isFinite(open) && open > 0 ? ((last - open) / open) * 100 : 0;

      return {
        priceUsd: last,
        change24hPct: Number(changePct.toFixed(2)),
        high24hUsd: Number(stats.high) || last * 1.02,
        low24hUsd: Number(stats.low) || last * 0.98,
        updatedAt: this.clock.nowIso(),
        source: 'Coinbase Exchange',
        sparkline: buildDeterministicSparkline(last, changePct),
      };
    } catch {
      return null;
    }
  }
}

export class BinancePriceFeedAdapter implements BtcPriceFeedPort {
  constructor(private readonly clock: ClockPort) {}

  async fetchSpotPrice(): Promise<BtcMarketData | null> {
    try {
      const res = await fetchWithTimeout(
        'https://api.binance.com/api/v3/ticker/24hr?symbol=BTCUSDT',
        { headers: { Accept: 'application/json' } },
        4000
      );
      if (!res.ok) return null;

      const ticker = (await res.json()) as {
        lastPrice?: string;
        priceChangePercent?: string;
        highPrice?: string;
        lowPrice?: string;
      };
      const last = Number(ticker.lastPrice);
      const changePct = Number(ticker.priceChangePercent) || 0;
      if (!Number.isFinite(last) || last <= 0) return null;

      return {
        priceUsd: last,
        change24hPct: Number(changePct.toFixed(2)),
        high24hUsd: Number(ticker.highPrice) || last * 1.02,
        low24hUsd: Number(ticker.lowPrice) || last * 0.98,
        updatedAt: this.clock.nowIso(),
        source: 'Binance Spot',
        sparkline: buildDeterministicSparkline(last, changePct),
      };
    } catch {
      return null;
    }
  }
}
