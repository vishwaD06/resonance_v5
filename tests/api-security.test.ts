import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import { createApp } from '../server.ts';

test('Express API fails closed with 401 on protected endpoints and serves /api/health', async () => {
  const app = await createApp();
  const server = await new Promise<ReturnType<typeof app.listen>>((resolve, reject) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
    s.on('error', reject);
  });
  const address = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    // 1. Health endpoint
    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    const healthJson = (await healthRes.json()) as { ok: boolean; service: string };
    assert.equal(healthJson.ok, true);
    assert.equal(healthJson.service, 'resonance-api');

    // 2. All authenticated AI endpoints reject unauthenticated requests
    const protectedEndpoints = [
      '/api/interview/turn',
      '/api/interview/extract',
      '/api/matching/rerank',
      '/api/concierge/suggest',
    ];

    for (const endpoint of protectedEndpoints) {
      const noHeaderRes = await fetch(`${baseUrl}${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      assert.equal(noHeaderRes.status, 401, `${endpoint} should reject missing Authorization header`);

      const bogusTokenRes = await fetch(`${baseUrl}${endpoint}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer invalid.jwt.token',
        },
        body: JSON.stringify({}),
      });
      assert.equal(bogusTokenRes.status, 401, `${endpoint} should reject invalid JWT`);
    }
  } finally {
    server.closeAllConnections?.();
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  }
});

test('Firestore rules enforce default-deny, email verification gate, and mutual chat gate', () => {
  const rules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');

  assert.match(rules, /allow read, write: if false;/);
  assert.match(rules, /request\.auth\.token\.email_verified == true/);
  assert.match(rules, /data\.status == 'mutual'/);
  assert.match(rules, /incoming\(\)\.role == 'member'/);
  assert.match(rules, /incoming\(\)\.createdAt == request\.time/);
  assert.match(rules, /function isValidCommunityCircle/);
  assert.match(rules, /exists\(\/databases\/\$\(database\)\/documents\/communityCircles\/\$\(circleId\)\/members\/\$\(request\.auth\.uid\)\)/);
});

test('Client bundle source contains no hardcoded server secrets', () => {
  const srcFiles = [
    'src/lib/firebase.ts',
    'src/context/AuthContext.tsx',
    'src/components/AuthView.tsx',
    'src/components/LandingView.tsx',
  ];

  for (const rel of srcFiles) {
    const content = fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');
    assert.equal(content.includes('GROQ_API_KEY'), false, `${rel} must not reference GROQ_API_KEY`);
    assert.equal(content.includes('GEMINI_API_KEY'), false, `${rel} must not reference GEMINI_API_KEY`);
    assert.equal(/AIza[0-9A-Za-z_-]{30,}/.test(content), false, `${rel} must not hardcode API keys`);
    assert.equal(/gsk_[0-9A-Za-z_-]{20,}/.test(content), false, `${rel} must not hardcode Groq API keys`);
  }
});
