import firebaseConfig from '../../firebase-applet-config.json';
import { FirebaseIdTokenVerifierAdapter } from '../adapters/outbound/auth/FirebaseIdTokenVerifierAdapter';
import { PublicRpcWalletAdapter } from '../adapters/outbound/blockchain/PublicRpcWalletAdapter';
import {
  BinancePriceFeedAdapter,
  CoinbasePriceFeedAdapter,
  CoinGeckoPriceFeedAdapter,
} from '../adapters/outbound/market/PublicMarketPriceFeedAdapter';
import { EmailDeliveryAdapter } from '../adapters/outbound/notifications/EmailDeliveryAdapter';
import { TelegramBotAdapter } from '../adapters/outbound/notifications/TelegramBotAdapter';
import { SlidingWindowRateLimiterAdapter } from '../adapters/outbound/system/SlidingWindowRateLimiterAdapter';
import { SystemClockAdapter } from '../adapters/outbound/system/SystemClockAdapter';
import { DispatchAlertUseCase } from '../core/application/DispatchAlertUseCase';
import { FetchBtcMarketPriceUseCase } from '../core/application/FetchBtcMarketPriceUseCase';
import { InspectWalletUseCase } from '../core/application/InspectWalletUseCase';
import type { HttpAdapterDependencies } from '../adapters/inbound/http/createExpressApp';

export function createServerContainer(): HttpAdapterDependencies {
  const clock = new SystemClockAdapter();
  const rateLimiter = new SlidingWindowRateLimiterAdapter(clock);

  const authVerifier = new FirebaseIdTokenVerifierAdapter(firebaseConfig.projectId, clock);

  const fetchBtcPrice = new FetchBtcMarketPriceUseCase(
    [
      new CoinGeckoPriceFeedAdapter(clock),
      new CoinbasePriceFeedAdapter(clock),
      new BinancePriceFeedAdapter(clock),
    ],
    clock
  );

  const onChainWalletAdapter = new PublicRpcWalletAdapter(clock);
  const inspectWallet = new InspectWalletUseCase(
    onChainWalletAdapter,
    fetchBtcPrice,
    rateLimiter
  );

  const telegramAdapter = new TelegramBotAdapter(() => process.env.TELEGRAM_BOT_TOKEN);
  const emailAdapter = new EmailDeliveryAdapter(() => ({
    resendApiKey: process.env.RESEND_API_KEY,
    smtpHost: process.env.SMTP_HOST,
    smtpPort: process.env.SMTP_PORT,
    smtpUser: process.env.SMTP_USER,
    smtpPass: process.env.SMTP_PASS,
    smtpFrom: process.env.SMTP_FROM,
  }));

  const dispatchAlert = new DispatchAlertUseCase(
    telegramAdapter,
    emailAdapter,
    rateLimiter,
    clock
  );

  return {
    fetchBtcPrice,
    inspectWallet,
    dispatchAlert,
    authVerifier,
  };
}
