import type { AlertChannel, AlertConfig, BorrowPosition } from '../domain/entities';
import { calculatePositionRisk } from '../domain/riskCalculator';
import { isValidEmail, isValidTelegramChatId } from '../domain/validators';
import type { BreachDispatchCandidate } from '../ports/inbound';
import type { ClockPort } from '../ports/outbound';

export class EvaluatePortfolioBreachesUseCase {
  private readonly lastSentMsByPosition = new Map<string, number>();

  constructor(private readonly clock: ClockPort) {}

  resolveEnabledChannel(config: AlertConfig): AlertChannel | null {
    const canTelegram = config.telegramEnabled && isValidTelegramChatId(config.telegramChatId);
    const canEmail = config.emailEnabled && isValidEmail(config.emailAddress);
    if (canTelegram && canEmail) return 'both';
    if (canTelegram) return 'telegram';
    if (canEmail) return 'email';
    return null;
  }

  evaluate(
    positions: BorrowPosition[],
    btcPriceUsd: number,
    config: AlertConfig
  ): BreachDispatchCandidate[] {
    if (!config.autoNotifyOnBreach) return [];

    const channel = this.resolveEnabledChannel(config);
    if (!channel) return [];

    const cooldownMs = Math.max(1, config.cooldownMinutes) * 60_000;
    const now = this.clock.nowMs();
    const candidates: BreachDispatchCandidate[] = [];

    for (const pos of positions) {
      if (!pos.alertsEnabled) continue;

      const risk = calculatePositionRisk(pos, btcPriceUsd);
      if (risk.status === 'safe') continue;

      const lastSent = this.lastSentMsByPosition.get(pos.id) ?? -Infinity;
      if (now - lastSent < cooldownMs) continue;

      this.lastSentMsByPosition.set(pos.id, now);
      candidates.push({
        positionId: pos.id,
        positionName: pos.name,
        severity: risk.status,
        channel,
        liquidationPriceUsd: Number.isFinite(risk.liquidationPriceUsd)
          ? risk.liquidationPriceUsd
          : 0,
        marginCallPriceUsd: Number.isFinite(risk.marginCallPriceUsd)
          ? risk.marginCallPriceUsd
          : 0,
        healthFactor: Number.isFinite(risk.healthFactor) ? risk.healthFactor : 0,
      });
    }

    return candidates;
  }
}
