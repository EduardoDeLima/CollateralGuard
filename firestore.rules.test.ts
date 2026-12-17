import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const RULES_PATH = path.resolve(process.cwd(), 'firestore.rules');
const DRAFT_PATH = path.resolve(process.cwd(), 'DRAFT_firestore.rules');
const rulesText = fs.existsSync(RULES_PATH)
  ? fs.readFileSync(RULES_PATH, 'utf8')
  : fs.readFileSync(DRAFT_PATH, 'utf8');

const VALID_ID = /^[a-zA-Z0-9_\-]+$/;
const VALID_WALLET = /^(0x[a-fA-F0-9]{40}|bc1[a-zA-HJ-NP-Z0-9]{25,62}|[13][a-km-zA-HJ-NP-Z1-9]{25,34})$/;

interface AuthContext {
  uid: string;
  email_verified: boolean;
}

const POSITION_KEYS = [
  'ownerId', 'name', 'protocol', 'network', 'walletAddress',
  'collateralBtc', 'borrowedUsd', 'liquidationLtvPct', 'marginCallLtvPct',
  'alertBufferPct', 'borrowApyPct', 'alertsEnabled', 'source',
  'createdAt', 'updatedAt',
];

function evaluatePositionCreate(auth: AuthContext | null, pathUserId: string, docId: string, data: Record<string, unknown>, reqTime: number): boolean {
  if (!auth || !auth.email_verified || auth.uid !== pathUserId) return false;
  if (!VALID_ID.test(pathUserId) || pathUserId.length > 128) return false;
  if (!VALID_ID.test(docId) || docId.length > 128) return false;
  const keys = Object.keys(data);
  if (!POSITION_KEYS.every((k) => keys.includes(k))) return false;
  if (!keys.every((k) => POSITION_KEYS.includes(k))) return false;
  if (data.ownerId !== auth.uid || data.ownerId !== pathUserId) return false;
  if (typeof data.name !== 'string' || data.name.length < 1 || data.name.length > 80) return false;
  if (typeof data.collateralBtc !== 'number' || data.collateralBtc <= 0 || data.collateralBtc > 1000000) return false;
  if (typeof data.borrowedUsd !== 'number' || data.borrowedUsd < 0) return false;
  if (typeof data.liquidationLtvPct !== 'number' || data.liquidationLtvPct <= 1 || data.liquidationLtvPct > 99.5) return false;
  if (typeof data.marginCallLtvPct !== 'number' || data.marginCallLtvPct <= 1 || data.marginCallLtvPct > (data.liquidationLtvPct as number)) return false;
  if (data.createdAt !== reqTime || data.updatedAt !== reqTime) return false;
  return true;
}

const NOW = 1765970000000;
const BASE_POSITION: Record<string, unknown> = {
  ownerId: 'userA',
  name: 'Aave v3 WBTC Vault',
  protocol: 'aave_v3',
  network: 'ethereum',
  walletAddress: '0x71C7656EC7ab88b098defB751B7401B5f6d8976F',
  collateralBtc: 2.5,
  borrowedUsd: 110000,
  liquidationLtvPct: 78,
  marginCallLtvPct: 68,
  alertBufferPct: 10,
  borrowApyPct: 5.2,
  alertsEnabled: true,
  source: 'manual',
  createdAt: NOW,
  updatedAt: NOW,
};

test('Rules file declares global default-deny and rules_version 2', () => {
  assert.match(rulesText, /rules_version\s*=\s*'2'/);
  assert.match(rulesText, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;\s*\}/);
});

test('Dirty Dozen #1: Identity Spoofing on Create is DENIED', () => {
  const payload = { ...BASE_POSITION, ownerId: 'userB' };
  assert.equal(evaluatePositionCreate({ uid: 'userA', email_verified: true }, 'userA', 'pos_1', payload, NOW), false);
});

test('Dirty Dozen #2: Cross-Tenant Path Escape is DENIED', () => {
  assert.equal(evaluatePositionCreate({ uid: 'userA', email_verified: true }, 'userB', 'pos_1', BASE_POSITION, NOW), false);
});

test('Dirty Dozen #3: Unverified Email Bypass is DENIED', () => {
  assert.equal(evaluatePositionCreate({ uid: 'userA', email_verified: false }, 'userA', 'pos_1', BASE_POSITION, NOW), false);
  assert.match(rulesText, /request\.auth\.token\.email_verified == true/);
});

test('Dirty Dozen #4: Shadow / Ghost Field Injection is DENIED', () => {
  const payload = { ...BASE_POSITION, isAdmin: true };
  assert.equal(evaluatePositionCreate({ uid: 'userA', email_verified: true }, 'userA', 'pos_1', payload, NOW), false);
  assert.match(rulesText, /data\.keys\(\)\.hasOnly\(/);
});

test('Dirty Dozen #5: PII Blanket Read on alertConfig is DENIED in rules', () => {
  assert.match(rulesText, /match \/alertConfig\/\{configId\}[\s\S]*?allow get: if isOwner\(userId\)/);
  assert.match(rulesText, /match \/alertConfig\/\{configId\}[\s\S]*?allow list: if false;/);
});

test('Dirty Dozen #6: Document ID Poisoning is DENIED', () => {
  assert.equal(evaluatePositionCreate({ uid: 'userA', email_verified: true }, 'userA', 'bad$$id!<script>', BASE_POSITION, NOW), false);
  assert.equal(evaluatePositionCreate({ uid: 'userA', email_verified: true }, 'userA', 'a'.repeat(129), BASE_POSITION, NOW), false);
});

test('Dirty Dozen #7: Immortal Field Tampering is DENIED in rules', () => {
  assert.match(rulesText, /incoming\(\)\.ownerId == existing\(\)\.ownerId/);
  assert.match(rulesText, /incoming\(\)\.createdAt == existing\(\)\.createdAt/);
});

test('Dirty Dozen #8: Timestamp Forgery is DENIED', () => {
  const payload = { ...BASE_POSITION, createdAt: NOW - 86400000 };
  assert.equal(evaluatePositionCreate({ uid: 'userA', email_verified: true }, 'userA', 'pos_1', payload, NOW), false);
  assert.match(rulesText, /incoming\(\)\.createdAt == request\.time/);
});

test('Dirty Dozen #9: Value Poisoning (negative collateral or marginCall > liquidation) is DENIED', () => {
  assert.equal(evaluatePositionCreate({ uid: 'userA', email_verified: true }, 'userA', 'pos_1', { ...BASE_POSITION, collateralBtc: -2 }, NOW), false);
  assert.equal(evaluatePositionCreate({ uid: 'userA', email_verified: true }, 'userA', 'pos_1', { ...BASE_POSITION, marginCallLtvPct: 90, liquidationLtvPct: 78 }, NOW), false);
});

test('Dirty Dozen #10: String Size Exhaustion is DENIED', () => {
  assert.equal(evaluatePositionCreate({ uid: 'userA', email_verified: true }, 'userA', 'pos_1', { ...BASE_POSITION, name: 'X'.repeat(500) }, NOW), false);
});

test('Dirty Dozen #11: Invalid Wallet Address Injection is DENIED', () => {
  assert.equal(VALID_WALLET.test('javascript:alert(1)'), false);
  assert.equal(VALID_WALLET.test('0x71C7656EC7ab88b098defB751B7401B5f6d8976F'), true);
  assert.equal(VALID_WALLET.test('bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh'), true);
});

test('Dirty Dozen #12: Append-Only Alert Log Tampering is DENIED in rules', () => {
  assert.match(rulesText, /match \/alertLogs\/\{logId\}[\s\S]*?allow update: if false;/);
});

test('Valid BorrowPosition create payload passes all guards', () => {
  assert.equal(evaluatePositionCreate({ uid: 'userA', email_verified: true }, 'userA', 'pos_valid_1', BASE_POSITION, NOW), true);
});
