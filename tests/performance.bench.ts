import { performance } from 'node:perf_hooks';
import type { AddressInfo } from 'node:net';
import { createApp } from '../server.ts';
import { filterAndRankCandidates } from '../src/lib/matchingMath.ts';
import { MatchPreferences, MatchProfile } from '../src/types.ts';

function randomVector(dims: number, seed: number): number[] {
  const vec: number[] = new Array(dims);
  let x = seed + 1;
  for (let i = 0; i < dims; i += 1) {
    x = (x * 1664525 + 1013904223) % 4294967296;
    vec[i] = (x / 4294967296) * 2 - 1;
  }
  return vec;
}

function buildSyntheticPool(count: number, dims: number): MatchProfile[] {
  const genders: Array<'woman' | 'man' | 'non-binary'> = ['woman', 'man', 'non-binary'];
  const pool: MatchProfile[] = new Array(count);
  for (let i = 0; i < count; i += 1) {
    pool[i] = {
      userId: `bench_user_${i}`,
      firstName: `Member${i}`,
      age: 22 + (i % 25),
      gender: genders[i % 3],
      city: i % 2 === 0 ? 'San Francisco' : 'New York',
      occupation: 'Researcher',
      bioSummary: 'Enjoys thoughtful conversation, architecture, and weekend cooking.',
      communicationStyle: 'Calm, candid, and warm.',
      lifestyleRhythm: 'Morning coffee and evening walks.',
      relationshipIntent: 'long-term',
      coreValues: ['Candor', 'Curiosity', 'Empathy'],
      embedding: randomVector(dims, i),
      interviewCompleted: true,
      activeForMatching: true,
      isStarterPool: false,
    };
  }
  return pool;
}

function percentile(sorted: number[], p: number): number {
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return Number(sorted[idx].toFixed(3));
}

async function runBenchmarks() {
  const dims = 768;
  const member: MatchProfile = {
    userId: 'bench_self',
    firstName: 'Tester',
    age: 30,
    gender: 'man',
    city: 'San Francisco',
    occupation: 'Engineer',
    bioSummary: 'Seeking deep conversation.',
    communicationStyle: 'Direct and warm.',
    lifestyleRhythm: 'Early riser.',
    relationshipIntent: 'long-term',
    coreValues: ['Candor', 'Kindness'],
    embedding: randomVector(dims, 99999),
    interviewCompleted: true,
    activeForMatching: true,
    isStarterPool: false,
  };
  const prefs: MatchPreferences = {
    userId: 'bench_self',
    minAge: 24,
    maxAge: 38,
    preferredGenders: ['woman', 'non-binary'],
    maxDistanceKm: 50,
    relationshipIntent: 'long-term',
    dealbreakers: ['smoking'],
  };

  for (const poolSize of [1000, 5000]) {
    const pool = buildSyntheticPool(poolSize, dims);
    const times: number[] = [];
    for (let run = 0; run < 20; run += 1) {
      const start = performance.now();
      const top = filterAndRankCandidates(member, prefs, pool, new Set());
      const elapsed = performance.now() - start;
      if (top.length !== 20) throw new Error('Expected 20 ranked candidates');
      times.push(elapsed);
    }
    times.sort((a, b) => a - b);
    console.log(
      `[Matching Bench] pool=${poolSize} dims=${dims} p50=${percentile(times, 50)}ms p95=${percentile(times, 95)}ms`,
    );
  }

  // Express API latency benchmark
  const app = await createApp();
  const server = await new Promise<ReturnType<typeof app.listen>>((resolve, reject) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
    s.on('error', reject);
  });
  const address = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    const latencies: number[] = [];
    for (let i = 0; i < 30; i += 1) {
      const start = performance.now();
      const res = await fetch(`${baseUrl}/api/health`);
      await res.json();
      latencies.push(performance.now() - start);
    }
    latencies.sort((a, b) => a - b);
    console.log(
      `[API Health Bench] requests=30 p50=${percentile(latencies, 50)}ms p95=${percentile(latencies, 95)}ms`,
    );
  } finally {
    server.closeAllConnections?.();
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  }
}

runBenchmarks().catch((err) => {
  console.error(err);
  process.exit(1);
});
