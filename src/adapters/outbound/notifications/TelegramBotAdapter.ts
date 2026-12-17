import type { ChannelDeliveryOutcome, TelegramDeliveryPort } from '../../../core/ports/outbound';
import { fetchWithTimeout } from '../http/fetchWithTimeout';

export class TelegramBotAdapter implements TelegramDeliveryPort {
  constructor(private readonly getBotToken: () => string | undefined) {}

  isConfigured(): boolean {
    return Boolean(this.getBotToken()?.trim());
  }

  async send(chatId: string, text: string): Promise<ChannelDeliveryOutcome> {
    const botToken = this.getBotToken()?.trim();
    if (!botToken) {
      return {
        delivered: false,
        mode: 'simulated',
        detail:
          'Simulated delivery: add TELEGRAM_BOT_TOKEN in server Secrets to send live Telegram messages.',
      };
    }

    try {
      const tgRes = await fetchWithTimeout(
        `https://api.telegram.org/bot${encodeURIComponent(botToken)}/sendMessage`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: chatId,
            text,
          }),
        },
        5000
      );

      if (tgRes.ok) {
        return {
          delivered: true,
          mode: 'live',
          detail: `Delivered via Telegram Bot to ${chatId}.`,
        };
      }

      return {
        delivered: false,
        mode: 'failed',
        detail: `Telegram API rejected request (${tgRes.status}). Verify Chat ID and bot permissions.`,
      };
    } catch {
      return {
        delivered: false,
        mode: 'failed',
        detail: 'Could not reach Telegram Bot API.',
      };
    }
  }
}
