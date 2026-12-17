import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

function collectTsFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectTsFiles(fullPath));
    } else if (entry.isFile() && fullPath.endsWith('.ts')) {
      results.push(fullPath);
    }
  }
  return results;
}

const FORBIDDEN_PATTERNS: { label: string; regex: RegExp }[] = [
  { label: 'React import', regex: /from\s+['"]react/ },
  { label: 'Express import', regex: /from\s+['"]express/ },
  { label: 'Firebase import', regex: /from\s+['"]firebase/ },
  { label: 'Nodemailer import', regex: /from\s+['"]nodemailer/ },
  { label: 'Adapters import', regex: /from\s+['"][^'"]*adapters\// },
  { label: 'Presentation import', regex: /from\s+['"][^'"]*presentation\// },
  { label: 'process.env access', regex: /\bprocess\.env\b/ },
  { label: 'window.localStorage access', regex: /\blocalStorage\b/ },
  { label: 'Direct fetch() IO', regex: /\bfetch\s*\(/ },
];

test('Hexagonal Architecture Boundary: src/core has zero framework, IO, or adapter dependencies', () => {
  const coreRoot = path.resolve(process.cwd(), 'src/core');
  const files = collectTsFiles(coreRoot);
  assert.ok(files.length >= 10, `Expected core hexagon files, found ${files.length}`);

  const violations: string[] = [];
  for (const file of files) {
    const rel = path.relative(process.cwd(), file);
    const content = fs.readFileSync(file, 'utf8');
    for (const rule of FORBIDDEN_PATTERNS) {
      if (rule.regex.test(content)) {
        violations.push(`${rel} violates Hexagon purity (${rule.label})`);
      }
    }
  }

  assert.deepEqual(violations, []);
});
