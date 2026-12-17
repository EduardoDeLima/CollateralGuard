import type { AlertSeverity } from './entities';

export interface AlertMessageInput {
  severity: AlertSeverity;
  positionName: string;
  btcPriceUsd: number;
  liquidationPriceUsd: number;
  marginCallPriceUsd?: number;
  healthFactor?: number;
  timestampUtc: string;
}

export interface FormattedAlertMessage {
  severityLabel: string;
  subject: string;
  plainText: string;
  html: string;
}

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function stripHeaderControls(text: string): string {
  return text.replace(/[\r\n\t]+/g, ' ').trim();
}

function formatWholeUsd(value: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(value);
}

export function formatAlertMessage(input: AlertMessageInput): FormattedAlertMessage {
  const safeName = stripHeaderControls(input.positionName).slice(0, 80);
  const severityLabel =
    input.severity === 'liquidated'
      ? 'LIQUIDATION BREACH'
      : input.severity === 'margin_call'
      ? 'MARGIN CALL TRIGGERED'
      : input.severity === 'warning'
      ? 'PROXIMITY WARNING'
      : 'TEST ALERT';

  const marginCallUsd = input.marginCallPriceUsd ?? 0;
  const healthFactor = input.healthFactor ?? 0;

  const plainText = [
    `[CollateralGuard — ${severityLabel}]`,
    `Position: ${safeName}`,
    `Current BTC Price: ${formatWholeUsd(input.btcPriceUsd)}`,
    marginCallUsd > 0 ? `Margin Call Price: ${formatWholeUsd(marginCallUsd)}` : null,
    `Exact Liquidation Price: ${formatWholeUsd(input.liquidationPriceUsd)}`,
    healthFactor > 0 && Number.isFinite(healthFactor)
      ? `Health Factor: ${healthFactor.toFixed(2)}`
      : null,
    `Time: ${input.timestampUtc}`,
  ]
    .filter(Boolean)
    .join('\n');

  const subject = stripHeaderControls(`[CollateralGuard] ${severityLabel}: ${safeName}`);

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; color: #0f172a; max-width: 540px; padding: 20px; border: 1px solid #e2e8f0; border-radius: 8px;">
      <h2 style="margin: 0 0 12px; font-size: 18px;">${escapeHtml(severityLabel)} — ${escapeHtml(safeName)}</h2>
      <p style="margin: 0 0 16px; color: #475569; font-size: 14px;">CollateralGuard detected a Bitcoin borrowing alert event.</p>
      <table style="width: 100%; border-collapse: collapse; font-size: 14px;">
        <tr><td style="padding: 6px 0; color: #64748b;">Current BTC Price</td><td style="padding: 6px 0; text-align: right; font-weight: 600;">${escapeHtml(formatWholeUsd(input.btcPriceUsd))}</td></tr>
        ${marginCallUsd > 0 ? `<tr><td style="padding: 6px 0; color: #64748b;">Margin Call Price</td><td style="padding: 6px 0; text-align: right; font-weight: 600;">${escapeHtml(formatWholeUsd(marginCallUsd))}</td></tr>` : ''}
        <tr><td style="padding: 6px 0; color: #64748b;">Exact Liquidation Price</td><td style="padding: 6px 0; text-align: right; font-weight: 600; color: #dc2626;">${escapeHtml(formatWholeUsd(input.liquidationPriceUsd))}</td></tr>
        ${healthFactor > 0 && Number.isFinite(healthFactor) ? `<tr><td style="padding: 6px 0; color: #64748b;">Health Factor</td><td style="padding: 6px 0; text-align: right; font-weight: 600;">${escapeHtml(healthFactor.toFixed(2))}</td></tr>` : ''}
      </table>
    </div>
  `.trim();

  return { severityLabel, subject, plainText, html };
}
