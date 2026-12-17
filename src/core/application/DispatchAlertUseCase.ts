import { formatAlertMessage, stripHeaderControls } from '../domain/alertMessageFormatter';
import type {
  AlertChannel,
  AlertDeliveryMode,
  AlertSeverity,
  ChannelServerStatus,
} from '../domain/entities';
import { DomainValidationError, RateLimitExceededError } from '../domain/errors';
import { isValidEmail, isValidTelegramChatId } from '../domain/validators';
import type {
  DispatchAlertCommand,
  DispatchAlertPort,
  DispatchAlertResult,
} from '../ports/inbound';
import type {
  ChannelDeliveryOutcome,
  ClockPort,
  EmailDeliveryPort,
  RateLimiterPort,
  TelegramDeliveryPort,
} from '../ports/outbound';

const ALLOWED_CHANNELS: readonly AlertChannel[] = ['telegram', 'email', 'both'];
const ALLOWED_SEVERITIES: readonly AlertSeverity[] = [
  'warning',
  'margin_call',
  'liquidated',
  'test',
];

export class DispatchAlertUseCase implements DispatchAlertPort {
  private readonly maxPerMinute: number;

  constructor(
    private readonly telegramPort: TelegramDeliveryPort,
    private readonly emailPort: EmailDeliveryPort,
    private readonly rateLimiter: RateLimiterPort,
    private readonly clock: ClockPort,
    options: { maxPerMinute?: number } = {}
  ) {
    this.maxPerMinute = options.maxPerMinute ?? 10;
  }

  getChannelStatus(): ChannelServerStatus {
    return {
      telegramConfigured: this.telegramPort.isConfigured(),
      emailConfigured: this.emailPort.isConfigured(),
      emailProvider: this.emailPort.providerName(),
    };
  }

  async execute(cmd: DispatchAlertCommand): Promise<DispatchAlertResult> {
    const allowed = this.rateLimiter.isAllowed(
      `alert:${cmd.clientKey}`,
      this.maxPerMinute,
      60_000
    );
    if (!allowed) {
      throw new RateLimitExceededError(
        'Alert dispatch rate limit reached. Try again in one minute.'
      );
    }

    if (!ALLOWED_CHANNELS.includes(cmd.channel as AlertChannel)) {
      throw new DomainValidationError('Invalid alert channel.');
    }
    if (!ALLOWED_SEVERITIES.includes(cmd.severity as AlertSeverity)) {
      throw new DomainValidationError('Invalid alert severity.');
    }

    const positionName = stripHeaderControls(cmd.positionName).slice(0, 80);
    if (!positionName) {
      throw new DomainValidationError('Position name is required.');
    }

    if (
      !Number.isFinite(cmd.btcPriceUsd) ||
      cmd.btcPriceUsd <= 0 ||
      !Number.isFinite(cmd.liquidationPriceUsd) ||
      cmd.liquidationPriceUsd < 0
    ) {
      throw new DomainValidationError('Invalid BTC or liquidation price.');
    }

    const channel = cmd.channel as AlertChannel;
    const severity = cmd.severity as AlertSeverity;
    const telegramChatId = cmd.telegramChatId.trim();
    const emailTo = cmd.emailTo.trim();

    const wantTelegram = channel === 'telegram' || channel === 'both';
    const wantEmail = channel === 'email' || channel === 'both';

    if (wantTelegram && !isValidTelegramChatId(telegramChatId)) {
      throw new DomainValidationError(
        'Enter a valid Telegram Chat ID (numeric ID or @username).'
      );
    }
    if (wantEmail && !isValidEmail(emailTo)) {
      throw new DomainValidationError('Enter a valid destination email address.');
    }

    const formatted = formatAlertMessage({
      severity,
      positionName,
      btcPriceUsd: cmd.btcPriceUsd,
      liquidationPriceUsd: cmd.liquidationPriceUsd,
      marginCallPriceUsd: cmd.marginCallPriceUsd,
      healthFactor: cmd.healthFactor,
      timestampUtc: this.clock.nowUtcString(),
    });

    const results: {
      telegram?: ChannelDeliveryOutcome;
      email?: ChannelDeliveryOutcome;
    } = {};

    if (wantTelegram) {
      results.telegram = await this.telegramPort.send(telegramChatId, formatted.plainText);
    }

    if (wantEmail) {
      results.email = await this.emailPort.send({
        to: emailTo,
        subject: formatted.subject,
        text: formatted.plainText,
        html: formatted.html,
      });
    }

    const modes = [results.telegram?.mode, results.email?.mode].filter(
      (m): m is AlertDeliveryMode => Boolean(m)
    );
    const deliveryMode: AlertDeliveryMode = modes.includes('live')
      ? 'live'
      : modes.includes('failed')
      ? 'failed'
      : 'simulated';

    return {
      deliveryMode,
      message: formatted.plainText,
      results,
    };
  }
}
