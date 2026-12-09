import { MatchPreferences, MatchProfile } from '../types';

export function cosineSimilarity(a: number[], b: number[]): number {
  if (!a.length || !b.length || a.length !== b.length) return 0;
  let dot = 0;
  let magA = 0;
  let magB = 0;
  for (let i = 0; i < a.length; i += 1) {
    dot += a[i] * b[i];
    magA += a[i] * a[i];
    magB += b[i] * b[i];
  }
  const denom = Math.sqrt(magA) * Math.sqrt(magB);
  if (denom === 0) return 0;
  return Number((dot / denom).toFixed(4));
}

export function filterAndRankCandidates(
  member: MatchProfile,
  prefs: MatchPreferences | null,
  pool: MatchProfile[],
  excludedUserIds: Set<string>,
): Array<MatchProfile & { similarityScore: number }> {
  const minAge = Math.max(18, prefs?.minAge ?? 18);
  const maxAge = Math.min(99, prefs?.maxAge ?? 99);
  const preferredGenders = prefs?.preferredGenders?.length
    ? prefs.preferredGenders
    : (['woman', 'man', 'non-binary'] as const);
  const dealbreakers = (prefs?.dealbreakers ?? []).map((d) => d.toLowerCase().trim()).filter(Boolean);

  const eligible = pool.filter((candidate) => {
    if (candidate.userId === member.userId) return false;
    if (candidate.isStarterPool || candidate.userId.startsWith('starter_')) return false;
    if (excludedUserIds.has(candidate.userId)) return false;
    if (!candidate.interviewCompleted || !candidate.activeForMatching) return false;
    if (candidate.age < 18 || candidate.age < minAge || candidate.age > maxAge) return false;
    if (!preferredGenders.includes(candidate.gender)) return false;

    if (dealbreakers.length > 0) {
      const text = `${candidate.bioSummary} ${candidate.lifestyleRhythm} ${candidate.communicationStyle} ${candidate.coreValues.join(' ')}`.toLowerCase();
      for (const dbItem of dealbreakers) {
        if (text.includes(dbItem)) return false;
      }
    }
    return true;
  });

  const ranked = eligible.map((candidate) => ({
    ...candidate,
    similarityScore:
      member.embedding.length && candidate.embedding.length
        ? cosineSimilarity(member.embedding, candidate.embedding)
        : 0.5,
  }));

  ranked.sort((a, b) => b.similarityScore - a.similarityScore);
  return ranked.slice(0, 20);
}
