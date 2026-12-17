import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import { createExpressApp } from '../../adapters/inbound/http/createExpressApp';
import { DispatchAlertUseCase } from '../../core/application/DispatchAlertUseCase';
import { FetchBtcMarketPriceUseCase } from '../../core/application/FetchBtcMarketPriceUseCase';
import { InspectWalletUseCase } from '../../core/application/InspectWalletUseCase';
import {
  FakeAuthTokenVerifier,
  FakeClock,
  FakeEmailPort,
  FakeOnChainWalletPort,
  FakePriceFeed,
  FakeRateLimiter,
  FakeTelegramPort,
} from '../fakes/InMemoryPorts';

const VALID_AUTH_HEADER = { Authorization: 'Bearer valid_test_token' };

async function withTestServer(
  fn: (baseUrl: string) => Promise<void>,
  options?: { allowRateLimit?: boolean }
) {
  const clock = new FakeClock();
  const rateLimiter = new FakeRateLimiter();
  rateLimiter.allowNext = options?.allowRateLimit ?? true;

  const authVerifier = new FakeAuthTokenVerifier({
    valid_test_token: {
      uid: 'uid_verified_1',
      email: 'alice@example.com',
      emailVerified: true,
    },
    unverified_token: {
      uid: 'uid_unverified',
      email: 'bob@example.com',
      emailVerified: false,
    },
  });

  const priceFeed = new FakePriceFeed(async () => ({
    priceUsd: 88_500,
    change24hPct: 1.25,
    high24hUsd: 89_500,
    low24hUsd: 87_000,
    updatedAt: clock.nowIso(),
    source: 'Fake Feed',
    sparkline: [88000, 88500],
  }));
  const fetchBtcPrice = new FetchBtcMarketPriceUseCase([priceFeed], clock);
  const walletPort = new FakeOnChainWalletPort(async (address, network) => ({
    address,
    network,
    collateralBtc: 2.0,
    collateralUsd: 177_000,
    debtUsd: 90_000,
    liquidationLtvPct: 78,
    healthFactor: 1.53,
    tokenBreakdown: [{ symbol: 'aEthWBTC', balanceBtc: 2.0 }],
    dataSource: 'live_rpc',
    syncedAt: clock.nowIso(),
  }));
  const inspectWallet = new InspectWalletUseCase(walletPort, fetchBtcPrice, rateLimiter);
  const telegram = new FakeTelegramPort(true);
  const email = new FakeEmailPort('resend');
  const dispatchAlert = new DispatchAlertUseCase(telegram, email, rateLimiter, clock);

  const app = createExpressApp({ fetchBtcPrice, inspectWallet, dispatchAlert, authVerifier });
  const server = http.createServer(app);

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    await fn(baseUrl);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve()))
    );
  }
}

test('Express HTTP Adapter serves public BTC price and channel status without auth', async () => {
  await withTestServer(async (baseUrl) => {
    const priceRes = await fetch(`${baseUrl}/api/btc-price`);
    assert.equal(priceRes.status, 200);
    const priceBody = (await priceRes.json()) as { priceUsd: number; source: string };
    assert.equal(priceBody.priceUsd, 88_500);
    assert.equal(priceBody.source, 'Fake Feed');

    const statusRes = await fetch(`${baseUrl}/api/alerts/channels-status`);
    assert.equal(statusRes.status, 200);
    const statusBody = (await statusRes.json()) as {
      telegramConfigured: boolean;
      emailConfigured: boolean;
      emailProvider: string;
    };
    assert.equal(statusBody.telegramConfigured, true);
    assert.equal(statusBody.emailConfigured, true);
    assert.equal(statusBody.emailProvider, 'resend');
  });
});

test('Express HTTP Adapter rejects unauthenticated or unverified callers with HTTP 401', async () => {
  await withTestServer(async (baseUrl) => {
    const noAuthWallet = await fetch(`${baseUrl}/api/wallets/inspect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        address: '0x71C7656EC7ab88b098defB751B7401B5f6d8976F',
        network: 'ethereum',
      }),
    });
    assert.equal(noAuthWallet.status, 401);

    const unverifiedAlert = await fetch(`${baseUrl}/api/alerts/dispatch`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer unverified_token',
      },
      body: JSON.stringify({
        channel: 'telegram',
        severity: 'test',
        positionName: 'Vault',
        telegramChatId: '123456789',
        emailTo: '',
        btcPriceUsd: 88_500,
        liquidationPriceUsd: 62_000,
      }),
    });
    assert.equal(unverifiedAlert.status, 401);
  });
});

test('Express HTTP Adapter maps DomainValidationError to 400 and valid authenticated inspect/dispatch to 200', async () => {
  await withTestServer(async (baseUrl) => {
    const badWalletRes = await fetch(`${baseUrl}/api/wallets/inspect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...VALID_AUTH_HEADER },
      body: JSON.stringify({ address: 'invalid', network: 'ethereum' }),
    });
    assert.equal(badWalletRes.status, 400);

    const goodWalletRes = await fetch(`${baseUrl}/api/wallets/inspect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...VALID_AUTH_HEADER },
      body: JSON.stringify({
        address: '0x71C7656EC7ab88b098defB751B7401B5f6d8976F',
        network: 'ethereum',
      }),
    });
    assert.equal(goodWalletRes.status, 200);
    const walletData = (await goodWalletRes.json()) as { collateralBtc: number };
    assert.equal(walletData.collateralBtc, 2.0);

    const alertRes = await fetch(`${baseUrl}/api/alerts/dispatch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...VALID_AUTH_HEADER },
      body: JSON.stringify({
        channel: 'both',
        severity: 'warning',
        positionName: 'Aave Vault',
        telegramChatId: '123456789',
        emailTo: 'ops@example.com',
        btcPriceUsd: 88_500,
        liquidationPriceUsd: 62_000,
        marginCallPriceUsd: 71_000,
        healthFactor: 1.4,
      }),
    });
    assert.equal(alertRes.status, 200);
    const alertData = (await alertRes.json()) as { deliveryMode: string };
    assert.equal(alertData.deliveryMode, 'live');
  });
});

test('Express HTTP Adapter maps RateLimitExceededError to HTTP 429 for authenticated user', async () => {
  await withTestServer(
    async (baseUrl) => {
      const res = await fetch(`${baseUrl}/api/wallets/inspect`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...VALID_AUTH_HEADER },
        body: JSON.stringify({
          address: '0x71C7656EC7ab88b098defB751B7401B5f6d8976F',
          network: 'ethereum',
        }),
      });
      assert.equal(res.status, 429);
    },
    { allowRateLimit: false }
  );
});
