import test from 'node:test';
import assert from 'node:assert/strict';
import { EvaluatePortfolioBreachesUseCase } from '../../core/application/EvaluatePortfolioBreachesUseCase';
import {
  FollowWalletUseCase,
  ManageAlertRulesUseCase,
  ManagePositionUseCase,
} from '../../core/application/WorkspaceUseCases';
import type { AlertConfig, BorrowPosition } from '../../core/domain/entities';
import { DomainValidationError } from '../../core/domain/errors';
import {
  FakeBackendGateway,
  FakeClock,
  InMemoryWorkspaceRepository,
} from '../fakes/InMemoryPorts';

const BASE_CONFIG: AlertConfig = {
  ownerId: 'test_user',
  telegramEnabled: true,
  telegramChatId: '529104821',
  emailEnabled: true,
  emailAddress: 'desk@example.com',
  globalBufferPct: 12,
  cooldownMinutes: 30,
  autoNotifyOnBreach: true,
};

const AT_RISK_POSITION: BorrowPosition = {
  id: 'pos_1',
  ownerId: 'test_user',
  name: 'Morpho Line',
  protocol: 'morpho',
  network: 'base',
  walletAddress: '0x3fC91A3afd70395Cd496C647d5a6CC9D4B2b7FAD',
  collateralBtc: 1.0,
  borrowedUsd: 36_000,
  liquidationLtvPct: 86, // Liq = $41,860
  marginCallLtvPct: 75, // MC = $48,000
  alertBufferPct: 10,
  borrowApyPct: 6.1,
  alertsEnabled: true,
  source: 'manual',
};

test('EvaluatePortfolioBreachesUseCase detects breach and enforces cooldown via ClockPort', () => {
  const clock = new FakeClock(1_000_000);
  const evaluator = new EvaluatePortfolioBreachesUseCase(clock);

  // At $45,000 BTC -> below $48,000 MC -> triggers margin_call
  const firstRun = evaluator.evaluate([AT_RISK_POSITION], 45_000, BASE_CONFIG);
  assert.equal(firstRun.length, 1);
  assert.equal(firstRun[0].severity, 'margin_call');
  assert.equal(firstRun[0].channel, 'both');

  // 10 minutes later -> suppressed by 30 min cooldown
  clock.advanceBy(10 * 60_000);
  const suppressed = evaluator.evaluate([AT_RISK_POSITION], 44_000, BASE_CONFIG);
  assert.equal(suppressed.length, 0);

  // 21 more minutes (31 total) -> cooldown expired, fires again
  clock.advanceBy(21 * 60_000);
  const secondRun = evaluator.evaluate([AT_RISK_POSITION], 40_000, BASE_CONFIG);
  assert.equal(secondRun.length, 1);
  assert.equal(secondRun[0].severity, 'liquidated');
});

test('FollowWalletUseCase scans on-chain, saves wallet, and auto-syncs into monitored positions', async () => {
  const repo = new InMemoryWorkspaceRepository();
  const backend = new FakeBackendGateway();
  const managePos = new ManagePositionUseCase(repo);
  const followWallet = new FollowWalletUseCase(repo, backend, managePos);

  await followWallet.followAndScan({
    label: 'Primary Aave',
    address: '0x71C7656EC7ab88b098defB751B7401B5f6d8976F',
    network: 'ethereum',
    autoSync: true,
  });

  assert.equal(repo.wallets.length, 1);
  assert.equal(repo.positions.length, 1);
  assert.equal(repo.positions[0].collateralBtc, 2.0);
  assert.equal(repo.positions[0].borrowedUsd, 50_000);

  // Promoting the same wallet updates existing position instead of duplicating
  await followWallet.promoteToPosition(repo.wallets[0], repo.positions);
  assert.equal(repo.positions.length, 1);
});

test('ManageAlertRulesUseCase validates config, dispatches alert via gateway, and persists log', async () => {
  const repo = new InMemoryWorkspaceRepository();
  const backend = new FakeBackendGateway();
  const useCase = new ManageAlertRulesUseCase(repo, backend);

  await useCase.saveConfig(BASE_CONFIG);
  assert.equal(repo.alertConfig?.telegramChatId, '529104821');

  const outcome = await useCase.sendAlertForPosition({
    position: AT_RISK_POSITION,
    btcPriceUsd: 45_000,
    config: BASE_CONFIG,
  });

  assert.equal(outcome.deliveryMode, 'live');
  assert.equal(backend.dispatchedAlerts.length, 1);
  assert.equal(repo.alertLogs.length, 1);
  assert.equal(repo.alertLogs[0].severity, 'margin_call');

  await assert.rejects(
    () =>
      useCase.sendAlertForPosition({
        position: AT_RISK_POSITION,
        btcPriceUsd: 45_000,
        config: { ...BASE_CONFIG, telegramChatId: '', emailAddress: '' },
      }),
    DomainValidationError
  );
});
