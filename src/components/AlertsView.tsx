import React, { useEffect, useState } from 'react';
import { Send } from 'lucide-react';
import type {
  AlertChannel,
  AlertConfig,
  AlertLog,
  BorrowPosition,
  ChannelServerStatus,
} from '../core/domain/entities';
import { formatUsd } from '../core/domain/riskCalculator';
import { isValidEmail, isValidTelegramChatId } from '../core/domain/validators';

interface Props {
  alertConfig: AlertConfig;
  channelStatus: ChannelServerStatus;
  positions: BorrowPosition[];
  alertLogs: AlertLog[];
  isAuthenticated: boolean;
  onSignIn: () => void;
  onSaveConfig: (next: AlertConfig) => Promise<void>;
  onDispatchTestAlert: (params: {
    positionId: string;
    channel: AlertChannel;
    telegramChatId: string;
    emailAddress: string;
  }) => Promise<{ deliveryMode: string; detail: string }>;
}

export function AlertsView({
  alertConfig,
  channelStatus,
  positions,
  alertLogs,
  isAuthenticated,
  onSignIn,
  onSaveConfig,
  onDispatchTestAlert,
}: Props) {
  const [telegramEnabled, setTelegramEnabled] = useState(alertConfig.telegramEnabled);
  const [telegramChatId, setTelegramChatId] = useState(alertConfig.telegramChatId);
  const [emailEnabled, setEmailEnabled] = useState(alertConfig.emailEnabled);
  const [emailAddress, setEmailAddress] = useState(alertConfig.emailAddress);
  const [globalBufferPct, setGlobalBufferPct] = useState(String(alertConfig.globalBufferPct));
  const [cooldownMinutes, setCooldownMinutes] = useState(String(alertConfig.cooldownMinutes));
  const [autoNotifyOnBreach, setAutoNotifyOnBreach] = useState(alertConfig.autoNotifyOnBreach);

  const [selectedPositionId, setSelectedPositionId] = useState(positions[0]?.id ?? '');
  const [testChannel, setTestChannel] = useState<AlertChannel>('both');

  const [error, setError] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [testNotice, setTestNotice] = useState<string | null>(null);
  const [testError, setTestError] = useState<string | null>(null);
  const [dispatching, setDispatching] = useState(false);

  useEffect(() => {
    setTelegramEnabled(alertConfig.telegramEnabled);
    setTelegramChatId(alertConfig.telegramChatId);
    setEmailEnabled(alertConfig.emailEnabled);
    setEmailAddress(alertConfig.emailAddress);
    setGlobalBufferPct(String(alertConfig.globalBufferPct));
    setCooldownMinutes(String(alertConfig.cooldownMinutes));
    setAutoNotifyOnBreach(alertConfig.autoNotifyOnBreach);
  }, [alertConfig]);

  useEffect(() => {
    if (!selectedPositionId && positions.length > 0) {
      setSelectedPositionId(positions[0].id);
    }
  }, [positions, selectedPositionId]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaveSuccess(null);

    const trimmedChat = telegramChatId.trim();
    const trimmedEmail = emailAddress.trim();
    const parsedBuffer = Number(globalBufferPct);
    const parsedCooldown = Number(cooldownMinutes);

    if (telegramEnabled && trimmedChat && !isValidTelegramChatId(trimmedChat)) {
      setError('Telegram Chat ID must be numeric (e.g. 123456789) or a valid @username.');
      return;
    }
    if (emailEnabled && trimmedEmail && !isValidEmail(trimmedEmail)) {
      setError('Enter a valid destination email address.');
      return;
    }
    if (!Number.isFinite(parsedBuffer) || parsedBuffer < 1 || parsedBuffer > 50) {
      setError('Warning proximity buffer must be between 1% and 50%.');
      return;
    }
    if (!Number.isFinite(parsedCooldown) || parsedCooldown < 1 || parsedCooldown > 1440) {
      setError('Alert cooldown must be between 1 and 1440 minutes.');
      return;
    }

    setSaving(true);
    try {
      await onSaveConfig({
        ...alertConfig,
        telegramEnabled,
        telegramChatId: trimmedChat,
        emailEnabled,
        emailAddress: trimmedEmail,
        globalBufferPct: parsedBuffer,
        cooldownMinutes: parsedCooldown,
        autoNotifyOnBreach,
      });
      setSaveSuccess('Alert delivery settings saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save alert settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleTestDispatch = async () => {
    setTestNotice(null);
    setTestError(null);

    const trimmedChat = telegramChatId.trim();
    const trimmedEmail = emailAddress.trim();
    const wantTg = testChannel === 'telegram' || testChannel === 'both';
    const wantEmail = testChannel === 'email' || testChannel === 'both';

    if (wantTg && !isValidTelegramChatId(trimmedChat)) {
      setTestError('Enter a valid Telegram Chat ID above before sending a Telegram test alert.');
      return;
    }
    if (wantEmail && !isValidEmail(trimmedEmail)) {
      setTestError('Enter a valid Email address above before sending an Email test alert.');
      return;
    }

    setDispatching(true);
    try {
      const res = await onDispatchTestAlert({
        positionId: selectedPositionId,
        channel: testChannel,
        telegramChatId: trimmedChat,
        emailAddress: trimmedEmail,
      });
      setTestNotice(res.detail);
    } catch (err) {
      setTestError(err instanceof Error ? err.message : 'Failed to dispatch test alert.');
    } finally {
      setDispatching(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Delivery Channel Configuration */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section
          aria-label="Telegram and Email Alert Settings"
          className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-6"
        >
          <div className="pb-4 border-b border-slate-100">
            <h2 className="text-base font-semibold text-slate-900">
              Telegram & Email Alert Rules
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Receive immediate notifications when live BTC spot drops into your margin call or warning zone.
            </p>
          </div>

          <form onSubmit={handleSave} className="mt-5 space-y-5">
            {error && (
              <div role="alert" className="px-3.5 py-2.5 text-sm text-red-700 bg-red-50 border border-red-200 rounded-md">
                {error}
              </div>
            )}
            {saveSuccess && (
              <div role="status" className="px-3.5 py-2.5 text-sm text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md">
                {saveSuccess}
              </div>
            )}

            {/* Telegram Settings */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-4">
                <label className="flex items-center gap-2.5 text-sm font-medium text-slate-900 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={telegramEnabled}
                    onChange={(e) => setTelegramEnabled(e.target.checked)}
                    className="w-4 h-4 rounded border-slate-300 accent-amber-700"
                  />
                  Telegram Bot Alerts
                </label>
                <span className="text-xs text-slate-500">
                  {channelStatus.telegramConfigured
                    ? 'Bot token active on server'
                    : 'Preview mode (set TELEGRAM_BOT_TOKEN in Secrets for live push)'}
                </span>
              </div>
              <div>
                <label htmlFor="alert-tg-chat" className="block text-xs text-slate-600 mb-1">
                  Telegram Chat ID or Channel Handle
                </label>
                <input
                  id="alert-tg-chat"
                  type="text"
                  value={telegramChatId}
                  onChange={(e) => setTelegramChatId(e.target.value)}
                  placeholder="e.g. 529104821 or @your_alerts_channel"
                  className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-600/30 focus:border-amber-700"
                />
              </div>
            </div>

            {/* Email Settings */}
            <div className="space-y-2.5 pt-4 border-t border-slate-100">
              <div className="flex items-center justify-between gap-4">
                <label className="flex items-center gap-2.5 text-sm font-medium text-slate-900 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={emailEnabled}
                    onChange={(e) => setEmailEnabled(e.target.checked)}
                    className="w-4 h-4 rounded border-slate-300 accent-amber-700"
                  />
                  Email Alerts
                </label>
                <span className="text-xs text-slate-500">
                  {channelStatus.emailConfigured
                    ? `Active via ${channelStatus.emailProvider.toUpperCase()}`
                    : 'Preview mode (set RESEND_API_KEY or SMTP secrets for live email)'}
                </span>
              </div>
              <div>
                <label htmlFor="alert-email" className="block text-xs text-slate-600 mb-1">
                  Destination Email Address
                </label>
                <input
                  id="alert-email"
                  type="email"
                  value={emailAddress}
                  onChange={(e) => setEmailAddress(e.target.value)}
                  placeholder="you@domain.com"
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-600/30 focus:border-amber-700"
                />
              </div>
            </div>

            {/* Trigger Rules */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-slate-100">
              <div>
                <label htmlFor="alert-buffer" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Default Proximity Warning Buffer (%)
                </label>
                <input
                  id="alert-buffer"
                  type="number"
                  min="1"
                  max="50"
                  value={globalBufferPct}
                  onChange={(e) => setGlobalBufferPct(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-600/30 focus:border-amber-700"
                />
              </div>
              <div>
                <label htmlFor="alert-cooldown" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Repeat Alert Cooldown (Minutes)
                </label>
                <input
                  id="alert-cooldown"
                  type="number"
                  min="1"
                  max="1440"
                  value={cooldownMinutes}
                  onChange={(e) => setCooldownMinutes(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-600/30 focus:border-amber-700"
                />
              </div>
            </div>

            <label className="flex items-center gap-2.5 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={autoNotifyOnBreach}
                onChange={(e) => setAutoNotifyOnBreach(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 accent-amber-700"
              />
              Automatically dispatch alerts during live BTC price checks when any position enters Warning or Margin Call
            </label>

            <div className="pt-2">
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap"
              >
                {saving ? 'Saving...' : 'Save Alert Rules'}
              </button>
            </div>
          </form>
        </section>

        {/* Right: Send Test Alert Panel */}
        <section
          aria-label="Test Alert Dispatch"
          className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-6 space-y-4"
        >
          <div className="pb-4 border-b border-slate-100">
            <h2 className="text-base font-semibold text-slate-900">Test Alert Delivery</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Send a formatted liquidation warning immediately to verify your Telegram chat or inbox.
            </p>
          </div>

          {!isAuthenticated && (
            <div className="px-3.5 py-2.5 text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-md flex flex-wrap items-center justify-between gap-3">
              <span>Sign in with Google to dispatch live Telegram or Email alerts.</span>
              <button
                type="button"
                onClick={onSignIn}
                className="px-3 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors whitespace-nowrap"
              >
                Sign In with Google
              </button>
            </div>
          )}

          {testError && (
            <div role="alert" className="px-3.5 py-2.5 text-xs text-red-700 bg-red-50 border border-red-200 rounded-md">
              {testError}
            </div>
          )}
          {testNotice && (
            <div role="status" className="px-3.5 py-2.5 text-xs text-slate-800 bg-amber-50 border border-amber-200 rounded-md leading-relaxed">
              {testNotice}
            </div>
          )}

          <div>
            <label htmlFor="test-position" className="block text-xs font-medium text-slate-700 mb-1.5">
              Position Context
            </label>
            <select
              id="test-position"
              value={selectedPositionId}
              onChange={(e) => setSelectedPositionId(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-600/30 focus:border-amber-700"
            >
              {positions.length === 0 ? (
                <option value="">Default Sample Position</option>
              ) : (
                positions.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))
              )}
            </select>
          </div>

          <div>
            <label htmlFor="test-channel" className="block text-xs font-medium text-slate-700 mb-1.5">
              Delivery Channel
            </label>
            <select
              id="test-channel"
              value={testChannel}
              onChange={(e) => setTestChannel(e.target.value as AlertChannel)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-600/30 focus:border-amber-700"
            >
              <option value="both">Telegram & Email</option>
              <option value="telegram">Telegram Only</option>
              <option value="email">Email Only</option>
            </select>
          </div>

          <button
            type="button"
            onClick={handleTestDispatch}
            disabled={dispatching}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-amber-700 rounded-md hover:bg-amber-800 disabled:opacity-50 transition-colors"
          >
            <Send className="w-4 h-4" />
            {dispatching ? 'Dispatching...' : 'Send Test Alert'}
          </button>

          <div className="pt-3 border-t border-slate-100 text-xs text-slate-500 space-y-1.5 leading-relaxed">
            <p className="font-medium text-slate-700">Server Secret Setup for Live Push</p>
            <p>
              To deliver real Telegram messages, set <code className="font-mono text-slate-800">TELEGRAM_BOT_TOKEN</code> in
              Secrets. For real emails, set <code className="font-mono text-slate-800">RESEND_API_KEY</code> or{' '}
              <code className="font-mono text-slate-800">SMTP_HOST</code> /{' '}
              <code className="font-mono text-slate-800">SMTP_USER</code> /{' '}
              <code className="font-mono text-slate-800">SMTP_PASS</code>.
            </p>
          </div>
        </section>
      </div>

      {/* Alert Dispatch History Table */}
      <section aria-label="Alert Dispatch Log" className="bg-white border border-slate-200 rounded-lg">
        <div className="p-5 border-b border-slate-200">
          <h2 className="text-base font-semibold text-slate-900">
            Alert Dispatch Log ({alertLogs.length})
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Chronological audit trail of triggered margin calls, proximity warnings, and test alerts.
          </p>
        </div>

        {alertLogs.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500">
            No alerts have been dispatched yet. Trigger a test alert above to verify delivery.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] font-semibold text-slate-500 bg-slate-50/70">
                  <th className="py-3 pl-5 pr-3">Timestamp</th>
                  <th className="py-3 px-3">Position / Event</th>
                  <th className="py-3 px-3">Channel</th>
                  <th className="py-3 px-3 text-right">BTC Price</th>
                  <th className="py-3 px-3 text-right">Liq. Price</th>
                  <th className="py-3 pl-3 pr-5">Delivery</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {alertLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/70">
                    <td className="py-3.5 pl-5 pr-3 font-mono text-slate-500 whitespace-nowrap">
                      {new Date(log.createdAt).toLocaleString([], {
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </td>
                    <td className="py-3.5 px-3">
                      <div className="font-medium text-slate-900 text-sm">{log.positionName}</div>
                      <div className="text-slate-600 mt-0.5 line-clamp-2 max-w-xl">{log.message}</div>
                    </td>
                    <td className="py-3.5 px-3 text-slate-700 capitalize whitespace-nowrap">
                      {log.channel === 'both' ? 'Telegram & Email' : log.channel}
                    </td>
                    <td className="py-3.5 px-3 text-right font-mono text-slate-900 whitespace-nowrap">
                      {formatUsd(log.btcPriceUsd)}
                    </td>
                    <td className="py-3.5 px-3 text-right font-mono text-red-700 font-medium whitespace-nowrap">
                      {log.liquidationPriceUsd > 0 ? formatUsd(log.liquidationPriceUsd) : '—'}
                    </td>
                    <td className="py-3.5 pl-3 pr-5 whitespace-nowrap">
                      <span
                        className={`font-semibold ${
                          log.deliveryMode === 'live'
                            ? 'text-emerald-700'
                            : log.deliveryMode === 'failed'
                            ? 'text-red-700'
                            : 'text-amber-700'
                        }`}
                      >
                        {log.deliveryMode === 'live'
                          ? 'Delivered'
                          : log.deliveryMode === 'failed'
                          ? 'Failed'
                          : 'Simulated'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
