import crypto from 'node:crypto';
import type {
  AuthTokenVerifierPort,
  ClockPort,
  VerifiedUser,
} from '../../../core/ports/outbound';
import { fetchWithTimeout } from '../http/fetchWithTimeout';

const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

export interface CertCacheSnapshot {
  certs: Record<string, string>;
  expiresAtMs: number;
}

export type PublicCertProvider = () => Promise<CertCacheSnapshot>;

interface JwtHeader {
  alg?: string;
  kid?: string;
}

interface FirebaseJwtPayload {
  aud?: string;
  iss?: string;
  sub?: string;
  exp?: number;
  iat?: number;
  auth_time?: number;
  email?: string;
  email_verified?: boolean;
}

function decodeBase64UrlJson<T>(segment: string): T | null {
  try {
    const raw = Buffer.from(segment, 'base64url').toString('utf8');
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function parseMaxAgeMs(cacheControl: string | null): number {
  if (!cacheControl) return 3600_000;
  const match = cacheControl.match(/max-age=(\d+)/i);
  if (!match) return 3600_000;
  const seconds = Number(match[1]);
  return Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : 3600_000;
}

export class FirebaseIdTokenVerifierAdapter implements AuthTokenVerifierPort {
  private cachedCerts: CertCacheSnapshot | null = null;
  private readonly expectedIssuer: string;
  private readonly certProvider: PublicCertProvider;

  constructor(
    private readonly projectId: string,
    private readonly clock: ClockPort,
    certProvider?: PublicCertProvider
  ) {
    this.expectedIssuer = `https://securetoken.google.com/${projectId}`;
    this.certProvider = certProvider ?? (() => this.fetchGoogleCerts());
  }

  async verifyIdToken(idToken: string): Promise<VerifiedUser | null> {
    if (!idToken || idToken.length > 8192) return null;

    const segments = idToken.split('.');
    if (segments.length !== 3) return null;
    const [headerB64, payloadB64, signatureB64] = segments;

    const header = decodeBase64UrlJson<JwtHeader>(headerB64);
    const payload = decodeBase64UrlJson<FirebaseJwtPayload>(payloadB64);
    if (!header || !payload) return null;

    // Enforce RS256 strictly to prevent algorithm-confusion attacks
    if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) {
      return null;
    }

    const nowSec = Math.floor(this.clock.nowMs() / 1000);
    if (!this.areClaimsValid(payload, nowSec)) {
      return null;
    }

    const cert = await this.getCertificate(header.kid);
    if (!cert) return null;

    try {
      const verifier = crypto.createVerify('RSA-SHA256');
      verifier.update(`${headerB64}.${payloadB64}`);
      verifier.end();

      const signature = Buffer.from(signatureB64, 'base64url');
      if (!verifier.verify(cert, signature)) {
        return null;
      }
    } catch {
      return null;
    }

    return {
      uid: payload.sub!,
      email: typeof payload.email === 'string' ? payload.email : undefined,
      emailVerified: payload.email_verified === true,
    };
  }

  private areClaimsValid(payload: FirebaseJwtPayload, nowSec: number): boolean {
    if (payload.aud !== this.projectId) return false;
    if (payload.iss !== this.expectedIssuer) return false;
    if (typeof payload.sub !== 'string' || payload.sub.length === 0 || payload.sub.length > 128) {
      return false;
    }
    if (typeof payload.exp !== 'number' || payload.exp <= nowSec) return false;
    if (typeof payload.iat !== 'number' || payload.iat > nowSec + 60) return false;
    if (typeof payload.auth_time === 'number' && payload.auth_time > nowSec + 60) return false;
    if (payload.email_verified !== true) return false;
    return true;
  }

  private async getCertificate(kid: string): Promise<string | null> {
    const now = this.clock.nowMs();
    if (!this.cachedCerts || now >= this.cachedCerts.expiresAtMs || !this.cachedCerts.certs[kid]) {
      try {
        this.cachedCerts = await this.certProvider();
      } catch {
        return null;
      }
    }
    return this.cachedCerts.certs[kid] ?? null;
  }

  private async fetchGoogleCerts(): Promise<CertCacheSnapshot> {
    const res = await fetchWithTimeout(
      GOOGLE_CERTS_URL,
      { headers: { Accept: 'application/json' } },
      4500
    );
    if (!res.ok) {
      throw new Error(`Failed to fetch Firebase public keys (${res.status}).`);
    }
    const certs = (await res.json()) as Record<string, string>;
    const maxAgeMs = parseMaxAgeMs(res.headers.get('cache-control'));
    return {
      certs,
      expiresAtMs: this.clock.nowMs() + maxAgeMs,
    };
  }
}
