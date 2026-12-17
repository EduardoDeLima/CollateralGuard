import express, { type Express, type Request, type Response } from 'express';
import {
  DomainValidationError,
  RateLimitExceededError,
  UnauthorizedError,
} from '../../../core/domain/errors';
import type {
  DispatchAlertPort,
  FetchBtcMarketPriceQuery,
  InspectWalletPort,
} from '../../../core/ports/inbound';
import type { AuthTokenVerifierPort, VerifiedUser } from '../../../core/ports/outbound';

export interface HttpAdapterDependencies {
  fetchBtcPrice: FetchBtcMarketPriceQuery;
  inspectWallet: InspectWalletPort;
  dispatchAlert: DispatchAlertPort;
  authVerifier: AuthTokenVerifierPort;
}

function handleDomainHttpError(err: unknown, res: Response): void {
  if (err instanceof UnauthorizedError) {
    res.status(401).json({ error: err.message });
    return;
  }
  if (err instanceof RateLimitExceededError) {
    res.status(429).json({ error: err.message });
    return;
  }
  if (err instanceof DomainValidationError) {
    res.status(400).json({ error: err.message });
    return;
  }
  res.status(500).json({ error: 'Internal server error.' });
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (typeof header !== 'string') return null;
  const match = header.match(/^Bearer\s+([^\s]+)$/i);
  return match ? match[1] : null;
}

async function requireVerifiedUser(
  req: Request,
  authVerifier: AuthTokenVerifierPort
): Promise<VerifiedUser> {
  const token = extractBearerToken(req);
  if (!token) {
    throw new UnauthorizedError('Sign in with Google to scan wallets or dispatch live alerts.');
  }
  const user = await authVerifier.verifyIdToken(token);
  if (!user || !user.emailVerified) {
    throw new UnauthorizedError('Invalid or expired session. Please sign in with Google again.');
  }
  return user;
}

export function createExpressApp(deps: HttpAdapterDependencies): Express {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '100kb' }));

  app.get('/api/btc-price', async (_req, res) => {
    try {
      const data = await deps.fetchBtcPrice.execute();
      res.json(data);
    } catch (err) {
      handleDomainHttpError(err, res);
    }
  });

  app.get('/api/alerts/channels-status', (_req, res) => {
    res.json(deps.dispatchAlert.getChannelStatus());
  });

  app.post('/api/wallets/inspect', async (req, res) => {
    try {
      const user = await requireVerifiedUser(req, deps.authVerifier);
      const result = await deps.inspectWallet.execute({
        address: typeof req.body?.address === 'string' ? req.body.address : '',
        network: typeof req.body?.network === 'string' ? req.body.network : '',
        clientKey: user.uid,
      });
      res.json(result);
    } catch (err) {
      handleDomainHttpError(err, res);
    }
  });

  app.post('/api/alerts/dispatch', async (req, res) => {
    try {
      const user = await requireVerifiedUser(req, deps.authVerifier);
      const result = await deps.dispatchAlert.execute({
        channel: typeof req.body?.channel === 'string' ? req.body.channel : '',
        severity: typeof req.body?.severity === 'string' ? req.body.severity : '',
        positionName: typeof req.body?.positionName === 'string' ? req.body.positionName : '',
        telegramChatId:
          typeof req.body?.telegramChatId === 'string' ? req.body.telegramChatId : '',
        emailTo: typeof req.body?.emailTo === 'string' ? req.body.emailTo : '',
        btcPriceUsd: Number(req.body?.btcPriceUsd),
        liquidationPriceUsd: Number(req.body?.liquidationPriceUsd),
        marginCallPriceUsd: Number(req.body?.marginCallPriceUsd ?? 0),
        healthFactor: Number(req.body?.healthFactor ?? 0),
        clientKey: user.uid,
      });
      res.json(result);
    } catch (err) {
      handleDomainHttpError(err, res);
    }
  });

  return app;
}
