import test from 'node:test';
import assert from 'node:assert/strict';
import { FetchBtcMarketPriceUseCase } from '../../core/application/FetchBtcMarketPriceUseCase';
import { InspectWalletUseCase } from '../../core/application/InspectWalletUseCase';
import { DispatchAlertUseCase } from '../../core/application/DispatchAlertUseCase';
import { DomainValidationError, RateLimitExceededError } from '../../core/domain/errors';
import {
  FakeClock,
  FakeEmailPort,
  FakeOnChainWalletPort,
  FakePriceFeed,
  FakeRateLimiter,
  FakeTelegramPort,
} from '../fakes/InMemoryPorts';

test('FetchBtcMarketPriceUseCase falls back across feeds and respects ClockPort TTL cache', async () => {
  const clock = new FakeClock(1_000_000);
  const failingPrimary = new FakePriceFeed(async () => {
    throw new Error('Upstream 503');
  });
  const healthySecondary = new FakePriceFeed(async () => ({
    priceUsd: 46_200,
    change24hPct: 2.5,
    high24hUsd: 47_000,
    low24hUsd: 44_900,
    updatedAt: clock.nowIso(),
    source: 'Coinbase Exchange',
    sparkline: [45_000, 46_200],
  }));

  const useCase = new FetchBtcMarketPriceUseCase([failingPrimary, healthySecondary], clock, {
    cacheTtlMs: 15_000,
  });

  const first = await useCase.execute();
  assert.equal(first.priceUsd, 46_200);
  assert.equal(first.source, 'Coinbase Exchange');
  assert.equal(healthySecondary.calls, 1);

  // Within TTL -> served from cache without calling feeds again
  clock.advanceBy(10_000);
  const cached = await useCase.execute();
  assert.equal(cached.priceUsd, 46_200);
  assert.equal(healthySecondary.calls, 1);

  // Past TTL -> re-queries feeds
  clock.advanceBy(6_000);
  await useCase.execute();
  assert.equal(healthySecondary.calls, 2);
});

test('FetchBtcMarketPriceUseCase returns offline reference feed when all upstreams fail', async () => {
  const clock = new FakeClock();
  const deadFeed = new FakePriceFeed(async () => null);
  const useCase = new FetchBtcMarketPriceUseCase([deadFeed], clock, {
    fallbackPriceUsd: 55_000,
  });

  const data = await useCase.execute();
  assert.equal(data.priceUsd, 55_000);
  assert.equal(data.source, 'Reference Feed (Offline)');
  assert.equal(data.sparkline.length, 24);
});

test('InspectWalletUseCase enforces rate limits, validates addresses, and forwards spot price', async () => {
  const clock = new FakeClock();
  const rateLimiter = new FakeRateLimiter();
  const priceFeed = new FakePriceFeed(async () => ({
    priceUsd: 48_000,
    change24hPct: 1,
    high24hUsd: 49_000,
    low24hUsd: 47_000,
    updatedAt: clock.nowIso(),
    source: 'Spot',
    sparkline: [48_000],
  }));
  const priceQuery = new FetchBtcMarketPriceUseCase([priceFeed], clock);
  const walletPort = new FakeOnChainWalletPort(async (address, network, btcPriceUsd) => ({
    address,
    network,
    collateralBtc: 2,
    collateralUsd: 2 * btcPriceUsd,
    debtUsd: 40_000,
    liquidationLtvPct: 78,
    healthFactor: 1.872,
    tokenBreakdown: [{ symbol: 'WBTC', balanceBtc: 2 }],
    dataSource: 'live_rpc',
    syncedAt: clock.nowIso(),
  }));

  const useCase = new InspectWalletUseCase(walletPort, priceQuery, rateLimiter);

  const scan = await useCase.execute({
    address: '0x71C7656EC7ab88b098defB751B7401B5f6d8976F',
    network: 'ethereum',
    clientKey: '10.0.0.1',
  });
  assert.equal(scan.collateralUsd, 96_000);
  assert.equal(walletPort.calls.length, 1);

  await assert.rejects(
    () =>
      useCase.execute({
        address: 'not-valid',
        network: 'ethereum',
        clientKey: '10.0.0.1',
      }),
    DomainValidationError
  );

  rateLimiter.allowNext = false;
  await assert.rejects(
    () =>
      useCase.execute({
        address: '0x71C7656EC7ab88b098defB751B7401B5f6d8976F',
        network: 'ethereum',
        clientKey: '10.0.0.1',
      }),
    RateLimitExceededError
  );
});

test('DispatchAlertUseCase delivers to Telegram and Email ports and aggregates delivery mode', async () => {
  const clock = new FakeClock();
  const rateLimiter = new FakeRateLimiter();
  const tgPort = new FakeTelegramPort(true);
  const emailPort = new FakeEmailPort('resend');

  const useCase = new DispatchAlertUseCase(tgPort, emailPort, rateLimiter, clock);

  assert.deepEqual(useCase.getChannelStatus(), {
    telegramConfigured: true,
    emailConfigured: true,
    emailProvider: 'resend',
  });

  const res = await useCase.execute({
    channel: 'both',
    severity: 'margin_call',
    positionName: 'Aave Main Vault',
    telegramChatId: '529104821',
    emailTo: 'desk@example.com',
    btcPriceUsd: 45_000,
    liquidationPriceUsd: 38_000,
    marginCallPriceUsd: 43_000,
    healthFactor: 1.18,
    clientKey: '10.0.0.1',
  });

  assert.equal(res.deliveryMode, 'live');
  assert.equal(tgPort.sent.length, 1);
  assert.equal(emailPort.sent.length, 1);
  assert.match(tgPort.sent[0].text, /MARGIN CALL TRIGGERED/);
  assert.match(emailPort.sent[0].subject, /Aave Main Vault/);

  await assert.rejects(
    () =>
      useCase.execute({
        channel: 'email',
        severity: 'test',
        positionName: 'Vault',
        telegramChatId: '',
        emailTo: 'invalid-email',
        btcPriceUsd: 45_000,
        liquidationPriceUsd: 30_000,
        clientKey: '10.0.0.1',
      }),
    DomainValidationError
  );
});
