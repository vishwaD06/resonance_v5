import assert from 'node:assert/strict';
import test from 'node:test';
import {
  cosineSimilarity,
  filterAndRankCandidates,
} from '../src/lib/matchingMath.ts';
import { MatchPreferences, MatchProfile } from '../src/types.ts';

function makeProfile(overrides: Partial<MatchProfile> = {}): MatchProfile {
  return {
    userId: 'user_self',
    firstName: 'Alex',
    age: 30,
    gender: 'man',
    city: 'San Francisco',
    occupation: 'Designer',
    bioSummary: 'Thoughtful listener who enjoys coastal walks and quiet dinners.',
    communicationStyle: 'Warm and direct.',
    lifestyleRhythm: 'Early mornings, gallery weekends.',
    relationshipIntent: 'long-term',
    coreValues: ['Candor', 'Curiosity', 'Kindness'],
    embedding: [1, 0, 0, 0],
    interviewCompleted: true,
    activeForMatching: true,
    isStarterPool: false,
    ...overrides,
  };
}

test('cosineSimilarity computes exact similarity scores and handles edge cases', () => {
  assert.equal(cosineSimilarity([1, 0, 0], [1, 0, 0]), 1);
  assert.equal(cosineSimilarity([1, 0, 0], [0, 1, 0]), 0);
  assert.equal(cosineSimilarity([1, 0], [-1, 0]), -1);
  assert.equal(cosineSimilarity([], []), 0);
  assert.equal(cosineSimilarity([1, 2], [1]), 0);
  assert.equal(cosineSimilarity([0, 0], [1, 1]), 0);
});

test('filterAndRankCandidates applies hard filters before cosine similarity ranking', () => {
  const member = makeProfile({ userId: 'member_1', embedding: [1, 0, 0, 0] });
  const prefs: MatchPreferences = {
    userId: 'member_1',
    minAge: 28,
    maxAge: 35,
    preferredGenders: ['woman', 'non-binary'],
    maxDistanceKm: 50,
    relationshipIntent: 'long-term',
    dealbreakers: ['smoking'],
  };

  const pool: MatchProfile[] = [
    // Self -> excluded
    member,
    // Already seen -> excluded
    makeProfile({ userId: 'seen_user', gender: 'woman', age: 30, embedding: [1, 0, 0, 0] }),
    // Out of age range -> excluded
    makeProfile({ userId: 'too_young', gender: 'woman', age: 24, embedding: [1, 0, 0, 0] }),
    // Gender mismatch -> excluded
    makeProfile({ userId: 'gender_mismatch', gender: 'man', age: 30, embedding: [1, 0, 0, 0] }),
    // Dealbreaker keyword -> excluded
    makeProfile({
      userId: 'smoker',
      gender: 'woman',
      age: 30,
      lifestyleRhythm: 'Late nights and social smoking.',
      embedding: [1, 0, 0, 0],
    }),
    // Inactive -> excluded
    makeProfile({
      userId: 'paused',
      gender: 'woman',
      age: 30,
      activeForMatching: false,
      embedding: [1, 0, 0, 0],
    }),
    // Lower similarity eligible candidate
    makeProfile({ userId: 'match_low', gender: 'woman', age: 31, embedding: [0.3, 0.95, 0, 0] }),
    // Highest similarity eligible candidate
    makeProfile({ userId: 'match_best', gender: 'non-binary', age: 33, embedding: [0.95, 0.31, 0, 0] }),
  ];

  const ranked = filterAndRankCandidates(member, prefs, pool, new Set(['seen_user']));

  assert.equal(ranked.length, 2);
  assert.equal(ranked[0].userId, 'match_best');
  assert.equal(ranked[1].userId, 'match_low');
  assert.ok(ranked[0].similarityScore > ranked[1].similarityScore);
});

test('filterAndRankCandidates caps shortlist to 20 profiles and excludes legacy starter profiles', () => {
  const member = makeProfile({ userId: 'member_cap', embedding: [1, 0, 0, 0] });
  const largePool = [
    makeProfile({
      userId: 'starter_legacy',
      gender: 'woman',
      age: 29,
      isStarterPool: true,
      embedding: [1, 0, 0, 0],
    }),
    ...Array.from({ length: 35 }, (_, i) =>
      makeProfile({
        userId: `cand_${i}`,
        gender: 'woman',
        age: 29,
        embedding: [Math.cos(i * 0.04), Math.sin(i * 0.04), 0, 0],
      }),
    ),
  ];

  const ranked = filterAndRankCandidates(member, null, largePool, new Set());
  assert.equal(ranked.length, 20);
  assert.equal(ranked.some((p) => p.userId.startsWith('starter_')), false);
});
