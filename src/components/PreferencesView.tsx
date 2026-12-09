import React, { useEffect, useState } from 'react';
import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { ArrowRight, CheckCircle2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { db } from '../lib/firebase';
import {
  formatFirestoreActionError,
  handleFirestoreError,
  OperationType,
  runWithTokenRetry,
} from '../lib/firestoreError';
import { GenderOption, MatchPreferences, MatchProfile, RelationshipIntent } from '../types';

interface PreferencesViewProps {
  onContinueToMatches: () => void;
}

export function PreferencesView({ onContinueToMatches }: PreferencesViewProps) {
  const { firebaseUser } = useAuth();
  const uid = firebaseUser?.uid || '';

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedBanner, setSavedBanner] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [minAge, setMinAge] = useState(25);
  const [maxAge, setMaxAge] = useState(38);
  const [preferredGenders, setPreferredGenders] = useState<GenderOption[]>(['woman', 'man', 'non-binary']);
  const [maxDistanceKm, setMaxDistanceKm] = useState(50);
  const [relationshipIntent, setRelationshipIntent] = useState<RelationshipIntent>('long-term');
  const [dealbreakersText, setDealbreakersText] = useState('');
  const [activeForMatching, setActiveForMatching] = useState(true);
  const [hasProfile, setHasProfile] = useState(false);

  useEffect(() => {
    if (!uid) return;
    let active = true;

    async function load() {
      setLoading(true);
      try {
        const [prefSnap, profSnap] = await runWithTokenRetry(() =>
          Promise.all([
            getDoc(doc(db, 'preferences', uid)),
            getDoc(doc(db, 'profiles', uid)),
          ]),
        );

        if (active && prefSnap.exists()) {
          const d = prefSnap.data() as MatchPreferences;
          setMinAge(d.minAge);
          setMaxAge(d.maxAge);
          setPreferredGenders(d.preferredGenders);
          setMaxDistanceKm(d.maxDistanceKm);
          setRelationshipIntent(d.relationshipIntent);
          setDealbreakersText((d.dealbreakers || []).join(', '));
        }

        if (active && profSnap.exists()) {
          const p = profSnap.data() as MatchProfile;
          setHasProfile(true);
          setActiveForMatching(p.activeForMatching);
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, `preferences/${uid}`);
      } finally {
        if (active) setLoading(false);
      }
    }

    void load();
    return () => {
      active = false;
    };
  }, [uid]);

  const toggleGender = (g: GenderOption) => {
    setPreferredGenders((prev) =>
      prev.includes(g) ? prev.filter((item) => item !== g) : [...prev, g],
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSavedBanner(false);

    if (!Number.isFinite(minAge) || !Number.isFinite(maxAge) || minAge < 18 || maxAge > 99 || minAge > maxAge) {
      setError('Minimum age must be at least 18 and no greater than maximum age.');
      return;
    }
    if (!Number.isFinite(maxDistanceKm) || maxDistanceKm < 5 || maxDistanceKm > 5000) {
      setError('Maximum distance must be between 5 and 5000 km.');
      return;
    }
    if (preferredGenders.length === 0) {
      setError('Select at least one gender preference.');
      return;
    }

    const dealbreakers = dealbreakersText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 10);

    setSaving(true);
    try {
      await runWithTokenRetry(async () => {
        await setDoc(doc(db, 'preferences', uid), {
          userId: uid,
          minAge: Math.round(minAge),
          maxAge: Math.round(maxAge),
          preferredGenders,
          maxDistanceKm: Math.round(maxDistanceKm),
          relationshipIntent,
          dealbreakers,
          updatedAt: serverTimestamp(),
        });

        if (hasProfile) {
          await updateDoc(doc(db, 'profiles', uid), {
            activeForMatching,
            updatedAt: serverTimestamp(),
          });
        }
      });

      setSavedBanner(true);
      onContinueToMatches();
    } catch (err) {
      setError(
        formatFirestoreActionError(
          err,
          OperationType.WRITE,
          `preferences/${uid}`,
          'Unable to save preferences.',
        ),
      );
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-[calc(100vh-5rem)] bg-white py-14 px-6">
        <div className="max-w-3xl mx-auto h-48 rounded-2xl bg-[#b7c6c2] border-2 border-black animate-pulse" />
      </div>
    );
  }

  return (
    <div className="min-h-[calc(100vh-5rem)] bg-white py-12 px-6">
      <div className="max-w-3xl mx-auto">
        <div className="mb-8 border-b-2 border-black pb-6">
          <p className="font-mono text-xs font-bold uppercase text-black/70 mb-2">
            02 · Explicit Hard Filters
          </p>
          <h1 className="font-display text-4xl font-extrabold tracking-tighter text-black">
            Matching Preferences
          </h1>
          <p className="text-sm font-medium text-black/75 mt-2">
            Kept strictly separate from your AI personality profile so hard boundaries filter
            candidates deterministically before semantic ranking runs.
          </p>
        </div>

        <form
          onSubmit={handleSave}
          className="bg-[#ffe17c] border-2 border-black nb-shadow-lg rounded-2xl p-8 space-y-6"
        >
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="pref-min-age" className="block text-xs font-bold text-black mb-1.5">
                Minimum Age
              </label>
              <input
                id="pref-min-age"
                type="number"
                min={18}
                max={99}
                value={minAge}
                onChange={(e) => setMinAge(Number(e.target.value))}
                className="w-full px-3.5 py-2.5 text-sm font-bold bg-white border-2 border-black rounded-xl focus:outline-none tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="pref-max-age" className="block text-xs font-bold text-black mb-1.5">
                Maximum Age
              </label>
              <input
                id="pref-max-age"
                type="number"
                min={18}
                max={99}
                value={maxAge}
                onChange={(e) => setMaxAge(Number(e.target.value))}
                className="w-full px-3.5 py-2.5 text-sm font-bold bg-white border-2 border-black rounded-xl focus:outline-none tabular-nums"
              />
            </div>
          </div>

          <div>
            <span className="block text-xs font-bold text-black mb-2">
              Interested in Meeting
            </span>
            <div className="flex flex-wrap gap-2.5">
              {(['woman', 'man', 'non-binary'] as GenderOption[]).map((g) => {
                const selected = preferredGenders.includes(g);
                return (
                  <button
                    key={g}
                    type="button"
                    onClick={() => toggleGender(g)}
                    className={`px-4 py-2 text-xs font-bold rounded-xl border-2 border-black transition-all cursor-pointer capitalize ${
                      selected
                        ? 'bg-black text-[#ffe17c]'
                        : 'bg-white text-black nb-shadow-sm hover:translate-x-0.5 hover:translate-y-0.5 hover:shadow-none'
                    }`}
                  >
                    {g}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="pref-dist" className="block text-xs font-bold text-black mb-1.5">
                Maximum Distance (km)
              </label>
              <input
                id="pref-dist"
                type="number"
                min={5}
                max={5000}
                value={maxDistanceKm}
                onChange={(e) => setMaxDistanceKm(Number(e.target.value))}
                className="w-full px-3.5 py-2.5 text-sm font-bold bg-white border-2 border-black rounded-xl focus:outline-none tabular-nums"
              />
            </div>

            <div>
              <label htmlFor="pref-intent" className="block text-xs font-bold text-black mb-1.5">
                Relationship Intent Alignment
              </label>
              <select
                id="pref-intent"
                value={relationshipIntent}
                onChange={(e) => setRelationshipIntent(e.target.value as RelationshipIntent)}
                className="w-full px-3.5 py-2.5 text-sm font-bold bg-white border-2 border-black rounded-xl focus:outline-none"
              >
                <option value="long-term">Long-term partnership</option>
                <option value="life-partner">Life partner</option>
                <option value="marriage">Marriage-minded</option>
                <option value="open-intentional">Open &amp; intentional</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="pref-dealbreakers" className="block text-xs font-bold text-black mb-1.5">
              Dealbreaker Keywords (comma-separated, optional)
            </label>
            <input
              id="pref-dealbreakers"
              type="text"
              value={dealbreakersText}
              onChange={(e) => setDealbreakersText(e.target.value)}
              placeholder="e.g., smoking, long-distance"
              className="w-full px-3.5 py-2.5 text-sm font-medium bg-white border-2 border-black rounded-xl focus:outline-none"
            />
          </div>

          {hasProfile && (
            <label className="flex items-start gap-3 pt-2 cursor-pointer bg-white border-2 border-black rounded-xl p-4">
              <input
                type="checkbox"
                checked={activeForMatching}
                onChange={(e) => setActiveForMatching(e.target.checked)}
                className="mt-1 w-4 h-4 accent-black"
              />
              <span className="text-sm font-bold text-black">
                Active in matching pool
                <span className="block text-xs font-medium text-black/70">
                  Pause anytime if you want to focus on a current connection.
                </span>
              </span>
            </label>
          )}

          {error && (
            <div className="p-3.5 rounded-xl bg-white border-2 border-black text-xs font-bold text-[#B91C1C]">
              {error}
            </div>
          )}

          {savedBanner && (
            <div className="p-4 rounded-xl bg-[#b7c6c2] border-2 border-black text-xs font-bold text-black flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>Preferences saved to Firestore.</span>
              </div>
              <button
                type="button"
                onClick={onContinueToMatches}
                className="inline-flex items-center gap-1 font-bold underline cursor-pointer"
              >
                <span>Go to Matches</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="submit"
              disabled={saving}
              className="nb-btn-primary inline-flex items-center gap-2 px-6 py-3 text-sm font-bold cursor-pointer"
            >
              <span>{saving ? 'Saving Preferences...' : 'Save & Continue to Matches'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
