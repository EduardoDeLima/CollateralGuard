import test from 'node:test';
import assert from 'node:assert/strict';
import {
  escapeHtml,
  formatAlertMessage,
  stripHeaderControls,
} from '../../core/domain/alertMessageFormatter';
import { DomainValidationError } from '../../core/domain/errors';
import {
  isValidEmail,
  isValidTelegramChatId,
  validateAlertConfig,
  validatePositionDraft,
  validateWalletInput,
} from '../../core/domain/validators';

test('validates EVM and Bitcoin wallet addresses strictly by network', () => {
  const evm = validateWalletInput('0x71C7656EC7ab88b098defB751B7401B5f6d8976F', 'ethereum');
  assert.equal(evm.network, 'ethereum');

  const btc = validateWalletInput('bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh', 'bitcoin');
  assert.equal(btc.network, 'bitcoin');

  assert.throws(
    () => validateWalletInput('0x71C7656EC7ab88b098defB751B7401B5f6d8976F', 'bitcoin'),
    DomainValidationError
  );
  assert.throws(
    () => validateWalletInput('bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh', 'ethereum'),
    DomainValidationError
  );
  assert.throws(
    () => validateWalletInput('0x71C7656EC7ab88b098defB751B7401B5f6d8976F', 'solana'),
    DomainValidationError
  );
});

test('rejects invalid BorrowPositionDraft invariants', () => {
  const validDraft = {
    name: 'Aave Vault',
    protocol: 'aave_v3' as const,
    network: 'ethereum' as const,
    walletAddress: '',
    collateralBtc: 2,
    borrowedUsd: 40_000,
    liquidationLtvPct: 78,
    marginCallLtvPct: 68,
    alertBufferPct: 10,
    borrowApyPct: 5,
    alertsEnabled: true,
    source: 'manual' as const,
  };

  assert.equal(validatePositionDraft(validDraft).name, 'Aave Vault');

  assert.throws(
    () => validatePositionDraft({ ...validDraft, marginCallLtvPct: 85 }),
    DomainValidationError
  );
  assert.throws(
    () => validatePositionDraft({ ...validDraft, collateralBtc: 0 }),
    DomainValidationError
  );
  assert.throws(
    () => validatePositionDraft({ ...validDraft, walletAddress: 'javascript:alert(1)' }),
    DomainValidationError
  );
});

test('validates Telegram Chat ID and Email alert configuration', () => {
  assert.equal(isValidTelegramChatId('529104821'), true);
  assert.equal(isValidTelegramChatId('-1001234567890'), true);
  assert.equal(isValidTelegramChatId('@my_btc_alerts'), true);
  assert.equal(isValidTelegramChatId('bad chat!'), false);
  assert.equal(isValidEmail('treasury@example.com'), true);
  assert.equal(isValidEmail('not-an-email'), false);

  assert.throws(
    () =>
      validateAlertConfig({
        ownerId: 'u1',
        telegramEnabled: true,
        telegramChatId: 'invalid!',
        emailEnabled: false,
        emailAddress: '',
        globalBufferPct: 10,
        cooldownMinutes: 30,
        autoNotifyOnBreach: true,
      }),
    DomainValidationError
  );
});

test('formats alert messages with strict HTML escaping and header sanitization', () => {
  assert.equal(stripHeaderControls('Vault\r\nBcc: evil@attacker.com'), 'Vault Bcc: evil@attacker.com');
  assert.equal(escapeHtml('<script>alert("x")</script>'), '&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;');

  const formatted = formatAlertMessage({
    severity: 'margin_call',
    positionName: '<b>Vault</b>\r\nLine',
    btcPriceUsd: 45_000,
    liquidationPriceUsd: 38_000,
    marginCallPriceUsd: 43_000,
    healthFactor: 1.18,
    timestampUtc: 'Thu, 17 Dec 2026 12:00:00 GMT',
  });

  assert.equal(formatted.severityLabel, 'MARGIN CALL TRIGGERED');
  assert.ok(!formatted.subject.includes('\r') && !formatted.subject.includes('\n'));
  assert.ok(formatted.html.includes('&lt;b&gt;Vault&lt;/b&gt;'));
  assert.ok(!formatted.html.includes('<b>Vault</b>'));
});
