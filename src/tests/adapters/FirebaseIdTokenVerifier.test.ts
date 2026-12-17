import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import { FirebaseIdTokenVerifierAdapter } from '../../adapters/outbound/auth/FirebaseIdTokenVerifierAdapter';
import { FakeClock } from '../fakes/InMemoryPorts';

const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});

function signJwt(
  header: Record<string, unknown>,
  payload: Record<string, unknown>,
  key: string = privateKey
): string {
  const h = Buffer.from(JSON.stringify(header)).toString('base64url');
  const p = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(`${h}.${p}`);
  signer.end();
  const sig = signer.sign(key).toString('base64url');
  return `${h}.${p}.${sig}`;
}

test('FirebaseIdTokenVerifierAdapter verifies valid RS256 token and extracts verified user', async () => {
  const clock = new FakeClock(1_765_970_000_000);
  const nowSec = Math.floor(clock.nowMs() / 1000);
  const verifier = new FirebaseIdTokenVerifierAdapter('demo-project', clock, async () => ({
    certs: { key1: publicKey },
    expiresAtMs: clock.nowMs() + 60_000,
  }));

  const token = signJwt(
    { alg: 'RS256', kid: 'key1', typ: 'JWT' },
    {
      aud: 'demo-project',
      iss: 'https://securetoken.google.com/demo-project',
      sub: 'user_123',
      iat: nowSec - 10,
      exp: nowSec + 3600,
      auth_time: nowSec - 10,
      email: 'alice@example.com',
      email_verified: true,
    }
  );

  const user = await verifier.verifyIdToken(token);
  assert.deepEqual(user, {
    uid: 'user_123',
    email: 'alice@example.com',
    emailVerified: true,
  });
});

test('FirebaseIdTokenVerifierAdapter rejects expired, wrong-audience, unverified, alg:none, and tampered tokens', async () => {
  const clock = new FakeClock(1_765_970_000_000);
  const nowSec = Math.floor(clock.nowMs() / 1000);
  const verifier = new FirebaseIdTokenVerifierAdapter('demo-project', clock, async () => ({
    certs: { key1: publicKey },
    expiresAtMs: clock.nowMs() + 60_000,
  }));

  const basePayload = {
    aud: 'demo-project',
    iss: 'https://securetoken.google.com/demo-project',
    sub: 'user_123',
    iat: nowSec - 10,
    exp: nowSec + 3600,
    email: 'alice@example.com',
    email_verified: true,
  };

  // 1. Expired
  const expired = signJwt({ alg: 'RS256', kid: 'key1' }, { ...basePayload, exp: nowSec - 5 });
  assert.equal(await verifier.verifyIdToken(expired), null);

  // 2. Wrong audience
  const wrongAud = signJwt({ alg: 'RS256', kid: 'key1' }, { ...basePayload, aud: 'other-project' });
  assert.equal(await verifier.verifyIdToken(wrongAud), null);

  // 3. Unverified email
  const unverified = signJwt(
    { alg: 'RS256', kid: 'key1' },
    { ...basePayload, email_verified: false }
  );
  assert.equal(await verifier.verifyIdToken(unverified), null);

  // 4. Algorithm confusion (alg: none)
  const algNoneHeader = Buffer.from(JSON.stringify({ alg: 'none', kid: 'key1' })).toString(
    'base64url'
  );
  const payloadSeg = Buffer.from(JSON.stringify(basePayload)).toString('base64url');
  assert.equal(await verifier.verifyIdToken(`${algNoneHeader}.${payloadSeg}.`), null);

  // 5. Tampered payload after signing
  const valid = signJwt({ alg: 'RS256', kid: 'key1' }, basePayload);
  const [h, , sig] = valid.split('.');
  const tamperedPayload = Buffer.from(
    JSON.stringify({ ...basePayload, sub: 'admin_spoof' })
  ).toString('base64url');
  assert.equal(await verifier.verifyIdToken(`${h}.${tamperedPayload}.${sig}`), null);
});
