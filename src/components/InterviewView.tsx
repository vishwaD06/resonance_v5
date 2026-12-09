import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { ArrowRight, CheckCircle2, RotateCcw, Send } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { postApiJson } from '../lib/apiClient';
import { db } from '../lib/firebase';
import {
  formatFirestoreActionError,
  handleFirestoreError,
  OperationType,
  runWithTokenRetry,
} from '../lib/firestoreError';
import { GenderOption, InterviewTurn, MatchProfile, RelationshipIntent } from '../types';

interface InterviewViewProps {
  onCompleteNavigate: () => void;
}

export function InterviewView({ onCompleteNavigate }: InterviewViewProps) {
  const { firebaseUser, userAccount, getFreshToken } = useAuth();
  const uid = firebaseUser?.uid || '';

  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState<MatchProfile | null>(null);
  const [turns, setTurns] = useState<InterviewTurn[]>([]);

  // Basics form state
  const [firstName, setFirstName] = useState('');
  const [age, setAge] = useState<number>(29);
  const [gender, setGender] = useState<GenderOption>('woman');
  const [city, setCity] = useState('');
  const [occupation, setOccupation] = useState('');
  const [relationshipIntent, setRelationshipIntent] = useState<RelationshipIntent>('long-term');
  const [basicsSaved, setBasicsSaved] = useState(false);

  // Interview interaction state
  const [draftReply, setDraftReply] = useState('');
  const [sendingTurn, setSendingTurn] = useState(false);
  const [synthesizing, setSynthesizing] = useState(false);
  const [readyToComplete, setReadyToComplete] = useState(false);
  const [suggestedTopic, setSuggestedTopic] = useState('Getting Started');
  const [error, setError] = useState<string | null>(null);

  const chatEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [turns.length, sendingTurn]);

  useEffect(() => {
    if (!uid) return;
    let active = true;

    async function loadData() {
      setLoading(true);
      try {
        const profileSnap = await runWithTokenRetry(() => getDoc(doc(db, 'profiles', uid)));
        if (active && profileSnap.exists()) {
          const p = profileSnap.data() as MatchProfile;
          setProfile(p);
          setFirstName(p.firstName);
          setAge(p.age);
          setGender(p.gender);
          setCity(p.city);
          setOccupation(p.occupation);
          setRelationshipIntent(p.relationshipIntent);
          setBasicsSaved(true);
        } else if (active) {
          setFirstName(userAccount?.displayName || firebaseUser?.displayName || '');
        }

        const turnsSnap = await runWithTokenRetry(() =>
          getDocs(
            query(
              collection(db, 'users', uid, 'interviewTurns'),
              where('userId', '==', uid),
            ),
          ),
        );
        if (active) {
          const loadedTurns = turnsSnap.docs
            .map((d) => ({
              id: d.id,
              ...(d.data() as InterviewTurn),
            }))
            .sort((a, b) => a.turnIndex - b.turnIndex);
          setTurns(loadedTurns);
          if (loadedTurns.filter((t) => t.role === 'user').length >= 2) {
            setReadyToComplete(true);
          }
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, `profiles/${uid}`);
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadData();
    return () => {
      active = false;
    };
  }, [uid, userAccount?.displayName, firebaseUser?.displayName]);

  const requestNextAssistantTurn = async (
    currentTurns: InterviewTurn[],
    nameVal: string,
    cityVal: string,
    intentVal: RelationshipIntent,
  ) => {
    const token = await getFreshToken();
    if (!token) throw new Error('Authentication session unavailable.');

    return postApiJson<{
      reply: string;
      readyToComplete: boolean;
      suggestedTopic: string;
    }>(
      '/api/interview/turn',
      token,
      {
        turns: currentTurns.map((t) => ({ role: t.role, content: t.content })),
        firstName: nameVal,
        city: cityVal,
        relationshipIntent: intentVal,
      },
      {
        timeoutMs: 45000,
        fallbackError: 'Unable to reach interview service.',
      },
    );
  };

  const persistTurn = async (turnIndex: number, role: 'user' | 'assistant', content: string) => {
    const turnId = `turn_${turnIndex}_${crypto.randomUUID().slice(0, 8)}`;
    const cleanContent = content.trim().slice(0, 4000) || '...';
    const turnDoc: InterviewTurn = {
      userId: uid,
      turnIndex,
      role,
      content: cleanContent,
      createdAt: serverTimestamp(),
    };
    try {
      await runWithTokenRetry(() => setDoc(doc(db, 'users', uid, 'interviewTurns', turnId), turnDoc));
      return { id: turnId, ...turnDoc };
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `users/${uid}/interviewTurns/${turnId}`);
    }
  };

  const handleSaveBasicsAndOpenInterview = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!firstName.trim() || !city.trim() || !Number.isFinite(age) || age < 18 || age > 99) {
      setError('Please enter your first name, a valid age (18–99), and your city.');
      return;
    }

    setSendingTurn(true);
    try {
      const profileRef = doc(db, 'profiles', uid);
      await runWithTokenRetry(async () => {
        const existingSnap = await getDoc(profileRef);
        if (!existingSnap.exists()) {
          await setDoc(profileRef, {
            userId: uid,
            firstName: firstName.trim().slice(0, 40),
            age: Math.round(age),
            gender,
            city: city.trim().slice(0, 80),
            occupation: occupation.trim().slice(0, 80),
            bioSummary: '',
            communicationStyle: '',
            lifestyleRhythm: '',
            relationshipIntent,
            coreValues: [],
            embedding: [],
            interviewCompleted: false,
            activeForMatching: false,
            isStarterPool: false,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else {
          await updateDoc(profileRef, {
            firstName: firstName.trim().slice(0, 40),
            age: Math.round(age),
            gender,
            city: city.trim().slice(0, 80),
            occupation: occupation.trim().slice(0, 80),
            relationshipIntent,
            updatedAt: serverTimestamp(),
          });
        }
      });

      setBasicsSaved(true);

      if (turns.length === 0) {
        const aiTurn = await requestNextAssistantTurn(
          [],
          firstName.trim(),
          city.trim(),
          relationshipIntent,
        );
        const saved = await persistTurn(0, 'assistant', aiTurn.reply);
        setTurns([saved]);
        setSuggestedTopic(aiTurn.suggestedTopic);
      }
    } catch (err) {
      setError(
        formatFirestoreActionError(
          err,
          OperationType.WRITE,
          `profiles/${uid}`,
          'Unable to save basics.',
        ),
      );
    } finally {
      setSendingTurn(false);
    }
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draftReply.trim();
    if (!trimmed || sendingTurn) return;

    setError(null);
    setSendingTurn(true);
    setDraftReply('');

    try {
      const nextIdx = turns.length;
      const userTurn = await persistTurn(nextIdx, 'user', trimmed);
      const updatedTurns = [...turns, userTurn];
      setTurns(updatedTurns);

      const aiData = await requestNextAssistantTurn(
        updatedTurns,
        firstName.trim(),
        city.trim(),
        relationshipIntent,
      );
      const assistantTurn = await persistTurn(nextIdx + 1, 'assistant', aiData.reply);
      setTurns([...updatedTurns, assistantTurn]);
      setReadyToComplete(aiData.readyToComplete);
      setSuggestedTopic(aiData.suggestedTopic);
    } catch (err) {
      setError(
        formatFirestoreActionError(
          err,
          OperationType.WRITE,
          `users/${uid}/interviewTurns`,
          'Failed to send reply.',
        ),
      );
      setDraftReply(trimmed);
    } finally {
      setSendingTurn(false);
    }
  };

  const handleSynthesizeProfile = async () => {
    setError(null);
    setSynthesizing(true);
    try {
      const token = await getFreshToken();
      if (!token) throw new Error('Authentication session unavailable.');

      const extracted = await postApiJson<{
        bioSummary: string;
        communicationStyle: string;
        lifestyleRhythm: string;
        coreValues: string[];
        embedding: number[];
      }>(
        '/api/interview/extract',
        token,
        {
          turns: turns.map((t) => ({ role: t.role, content: t.content })),
          basics: {
            firstName: firstName.trim(),
            age: Math.round(age),
            city: city.trim(),
            occupation: occupation.trim(),
            relationshipIntent,
          },
        },
        {
          timeoutMs: 45000,
          fallbackError: 'Failed to synthesize profile.',
        },
      );

      const safeAge = Number.isFinite(age) ? Math.min(99, Math.max(18, Math.round(age))) : 29;
      const safeCoreValues = Array.isArray(extracted.coreValues)
        ? extracted.coreValues
            .map((v) => String(v || '').trim().slice(0, 60))
            .filter(Boolean)
            .slice(0, 10)
        : [];
      const safeEmbedding = Array.isArray(extracted.embedding)
        ? extracted.embedding.filter((n) => typeof n === 'number' && Number.isFinite(n)).slice(0, 4096)
        : [];

      const updatedFields = {
        firstName: firstName.trim().slice(0, 40),
        age: safeAge,
        gender,
        city: city.trim().slice(0, 80),
        occupation: occupation.trim().slice(0, 80),
        bioSummary: String(extracted.bioSummary || '').trim().slice(0, 1200),
        communicationStyle: String(extracted.communicationStyle || '').trim().slice(0, 400),
        lifestyleRhythm: String(extracted.lifestyleRhythm || '').trim().slice(0, 400),
        relationshipIntent,
        coreValues: safeCoreValues,
        embedding: safeEmbedding,
        interviewCompleted: true,
        activeForMatching: true,
      };

      const profileRef = doc(db, 'profiles', uid);
      await runWithTokenRetry(async () => {
        try {
          await updateDoc(profileRef, {
            ...updatedFields,
            updatedAt: serverTimestamp(),
          });
        } catch (writeErr) {
          const code = (writeErr as { code?: string })?.code;
          if (code === 'not-found') {
            await setDoc(profileRef, {
              userId: uid,
              isStarterPool: false,
              ...updatedFields,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          } else {
            throw writeErr;
          }
        }
      });

      setProfile({
        userId: uid,
        isStarterPool: false,
        ...updatedFields,
      });
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setError(
        formatFirestoreActionError(
          err,
          OperationType.WRITE,
          `profiles/${uid}`,
          'Unable to finalize your profile.',
        ),
      );
    } finally {
      setSynthesizing(false);
    }
  };

  const handleRestartInterview = async () => {
    setError(null);
    setSendingTurn(true);
    try {
      await runWithTokenRetry(async () => {
        const snap = await getDocs(
          query(collection(db, 'users', uid, 'interviewTurns'), where('userId', '==', uid)),
        );
        const batch = writeBatch(db);
        snap.docs.forEach((d) => batch.delete(d.ref));
        await batch.commit();
      });

      setTurns([]);
      setReadyToComplete(false);
      setProfile((prev) => (prev ? { ...prev, interviewCompleted: false } : prev));

      const aiTurn = await requestNextAssistantTurn(
        [],
        firstName.trim(),
        city.trim(),
        relationshipIntent,
      );
      const saved = await persistTurn(0, 'assistant', aiTurn.reply);
      setTurns([saved]);
      setSuggestedTopic(aiTurn.suggestedTopic);
    } catch (err) {
      setError(
        formatFirestoreActionError(
          err,
          OperationType.WRITE,
          `users/${uid}/interviewTurns`,
          'Unable to restart interview.',
        ),
      );
    } finally {
      setSendingTurn(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-[calc(100vh-5rem)] bg-white py-14 px-6">
        <div className="max-w-5xl mx-auto h-48 rounded-2xl bg-[#b7c6c2] border-2 border-black animate-pulse" />
      </div>
    );
  }

  const userTurnCount = turns.filter((t) => t.role === 'user').length;

  return (
    <div className="min-h-[calc(100vh-5rem)] bg-white py-12 px-6">
      <div className="max-w-5xl mx-auto">
        <div className="mb-8 flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b-2 border-black pb-6">
          <div>
            <p className="font-mono text-xs font-bold uppercase text-black/70 mb-2">
              01 · Conversational Onboarding
            </p>
            <h1 className="font-display text-4xl font-extrabold tracking-tighter text-black">
              Your Resonance Interview
            </h1>
          </div>
          <div className="px-4 py-2 bg-[#ffe17c] border-2 border-black nb-shadow-sm rounded-xl text-xs font-bold text-black flex items-center gap-2.5 tabular-nums">
            <span>Topic: {suggestedTopic}</span>
            <span aria-hidden="true">·</span>
            <span>{userTurnCount} responses</span>
          </div>
        </div>

        {error && (
          <div className="mb-6 p-4 rounded-xl bg-white border-2 border-black nb-shadow-sm text-xs font-bold text-[#B91C1C]">
            {error}
          </div>
        )}

        {/* Completed Profile Portrait View */}
        {profile?.interviewCompleted && (
          <div className="mb-10 bg-[#b7c6c2] border-2 border-black nb-shadow-lg rounded-2xl p-8">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6 pb-5 border-b-2 border-black">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-black text-[#ffe17c] border-2 border-black rounded-xl flex items-center justify-center shrink-0">
                  <CheckCircle2 className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="font-display text-2xl font-extrabold tracking-tight text-black">
                    Synthesized Member Portrait
                  </h2>
                  <p className="text-xs font-mono font-bold text-black/80 tabular-nums">
                    {profile.firstName} · {profile.age} · {profile.city} ·{' '}
                    {profile.embedding.length}-dim semantic vector stored
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={handleRestartInterview}
                  disabled={sendingTurn}
                  className="nb-btn-secondary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Retake Interview</span>
                </button>
                <button
                  type="button"
                  onClick={onCompleteNavigate}
                  className="nb-btn-primary inline-flex items-center gap-1.5 px-5 py-2 text-xs font-bold cursor-pointer"
                >
                  <span>Set Hard Preferences</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="grid md:grid-cols-2 gap-6">
              <div className="bg-white border-2 border-black nb-shadow-sm rounded-xl p-5">
                <p className="font-mono text-xs font-bold uppercase text-black/70 mb-2">
                  Editorial Portrait
                </p>
                <p className="text-sm font-medium text-black leading-relaxed mb-5">
                  {profile.bioSummary}
                </p>
                <p className="font-mono text-xs font-bold uppercase text-black/70 mb-1.5">
                  Core Values
                </p>
                <p className="text-sm font-bold text-black">
                  {profile.coreValues.join(' · ')}
                </p>
              </div>
              <div className="space-y-4">
                <div className="bg-white border-2 border-black nb-shadow-sm rounded-xl p-5">
                  <p className="font-mono text-xs font-bold uppercase text-black/70 mb-1.5">
                    Communication Style
                  </p>
                  <p className="text-sm font-medium text-black leading-relaxed">
                    {profile.communicationStyle}
                  </p>
                </div>
                <div className="bg-[#ffe17c] border-2 border-black nb-shadow-sm rounded-xl p-5">
                  <p className="font-mono text-xs font-bold uppercase text-black/70 mb-1.5">
                    Lifestyle Rhythm
                  </p>
                  <p className="text-sm font-medium text-black leading-relaxed">
                    {profile.lifestyleRhythm}
                  </p>
                </div>
              </div>
            </div>

            <div className="mt-6 pt-5 border-t-2 border-black flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p className="text-xs font-bold text-black/80">
                Your portrait is live. Next, confirm your age and gender filters to see your curated match.
              </p>
              <button
                type="button"
                onClick={onCompleteNavigate}
                className="nb-btn-yellow inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-bold cursor-pointer shrink-0"
              >
                <span>Continue to Hard Preferences</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* Step 1: Member Basics */}
        {!basicsSaved ? (
          <form
            onSubmit={handleSaveBasicsAndOpenInterview}
            className="bg-[#ffe17c] border-2 border-black nb-shadow-lg rounded-2xl p-8 max-w-2xl"
          >
            <h2 className="font-display text-2xl font-extrabold tracking-tight text-black mb-2">
              First, tell us the essentials
            </h2>
            <p className="text-sm font-medium text-black/80 mb-6">
              These details anchor your non-PII matching profile before the AI conversation begins.
            </p>

            <div className="grid sm:grid-cols-2 gap-4 mb-6">
              <div>
                <label htmlFor="int-firstName" className="block text-xs font-bold text-black mb-1.5">
                  First Name
                </label>
                <input
                  id="int-firstName"
                  type="text"
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  required
                  className="w-full px-3.5 py-2.5 text-sm font-medium bg-white border-2 border-black rounded-xl focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="int-age" className="block text-xs font-bold text-black mb-1.5">
                  Age
                </label>
                <input
                  id="int-age"
                  type="number"
                  min={18}
                  max={99}
                  value={age}
                  onChange={(e) => setAge(Number(e.target.value))}
                  required
                  className="w-full px-3.5 py-2.5 text-sm font-bold bg-white border-2 border-black rounded-xl focus:outline-none tabular-nums"
                />
              </div>

              <div>
                <label htmlFor="int-gender" className="block text-xs font-bold text-black mb-1.5">
                  Gender
                </label>
                <select
                  id="int-gender"
                  value={gender}
                  onChange={(e) => setGender(e.target.value as GenderOption)}
                  className="w-full px-3.5 py-2.5 text-sm font-bold bg-white border-2 border-black rounded-xl focus:outline-none"
                >
                  <option value="woman">Woman</option>
                  <option value="man">Man</option>
                  <option value="non-binary">Non-binary</option>
                </select>
              </div>

              <div>
                <label htmlFor="int-city" className="block text-xs font-bold text-black mb-1.5">
                  City
                </label>
                <input
                  id="int-city"
                  type="text"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="San Francisco"
                  required
                  className="w-full px-3.5 py-2.5 text-sm font-medium bg-white border-2 border-black rounded-xl focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="int-occupation" className="block text-xs font-bold text-black mb-1.5">
                  Occupation or Craft
                </label>
                <input
                  id="int-occupation"
                  type="text"
                  value={occupation}
                  onChange={(e) => setOccupation(e.target.value)}
                  placeholder="Product Designer"
                  className="w-full px-3.5 py-2.5 text-sm font-medium bg-white border-2 border-black rounded-xl focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="int-intent" className="block text-xs font-bold text-black mb-1.5">
                  Relationship Intent
                </label>
                <select
                  id="int-intent"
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

            <button
              type="submit"
              disabled={sendingTurn}
              className="nb-btn-primary px-6 py-3 text-sm font-bold cursor-pointer"
            >
              {sendingTurn ? 'Opening Interview...' : 'Begin AI Interview'}
            </button>
          </form>
        ) : (
          /* Step 2: Live Multi-Turn Interview Canvas */
          !profile?.interviewCompleted && (
            <div className="bg-white border-2 border-black nb-shadow-lg rounded-2xl overflow-hidden flex flex-col">
              <div className="px-6 py-3.5 bg-[#171e19] text-white border-b-2 border-black flex items-center justify-between">
                <span className="font-mono text-xs font-bold text-[#ffe17c]">
                  INTERVIEW_SESSION · LIVE
                </span>
                <span className="text-xs font-medium text-[#b7c6c2]">
                  Speak candidly · 1–2 questions
                </span>
              </div>

              <div className="p-6 space-y-5 max-h-[520px] overflow-y-auto bg-white">
                {turns.map((turn, idx) => (
                  <motion.div
                    key={turn.id || idx}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
                    className={`flex ${turn.role === 'user' ? 'justify-end' : 'justify-start'}`}
                  >
                    <div
                      className={`max-w-xl rounded-xl px-5 py-4 text-sm leading-relaxed border-2 border-black nb-shadow-sm ${
                        turn.role === 'user'
                          ? 'bg-[#ffe17c] text-black'
                          : 'bg-[#b7c6c2] text-black'
                      }`}
                    >
                      <p className="font-mono text-[11px] font-bold uppercase text-black/75 mb-1">
                        {turn.role === 'user' ? firstName || 'You' : 'Resonance Interviewer'}
                      </p>
                      <p className="whitespace-pre-wrap font-medium">
                        {turn.role === 'assistant'
                          ? turn.content.replace(/\bwavelength\b/gi, 'Resonance')
                          : turn.content}
                      </p>
                    </div>
                  </motion.div>
                ))}

                {sendingTurn && (
                  <div className="flex justify-start">
                    <div className="bg-[#171e19] text-[#ffe17c] border-2 border-black nb-shadow-sm rounded-xl px-5 py-3.5 flex items-center gap-3 text-xs font-bold">
                      <span className="inline-flex items-end gap-1 h-4" aria-hidden="true">
                        {[0, 1, 2, 3].map((bar) => (
                          <motion.span
                            key={bar}
                            className="w-1 bg-[#ffe17c]"
                            animate={{ height: ['6px', '14px', '6px'] }}
                            transition={{
                              duration: 0.9,
                              repeat: Infinity,
                              delay: bar * 0.14,
                              ease: 'easeInOut',
                            }}
                          />
                        ))}
                      </span>
                      <span>Resonance is reflecting on your response...</span>
                    </div>
                  </div>
                )}
                <div ref={chatEndRef} />
              </div>

              <div className="border-t-2 border-black p-5 bg-[#ffe17c]">
                <form onSubmit={handleSendReply} className="flex flex-col sm:flex-row gap-3">
                  <textarea
                    rows={2}
                    value={draftReply}
                    onChange={(e) => setDraftReply(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        void handleSendReply(e);
                      }
                    }}
                    placeholder="Share candidly—a few thoughtful sentences help our matching engine most..."
                    className="flex-1 px-4 py-2.5 text-sm font-medium bg-white border-2 border-black rounded-xl focus:outline-none resize-none"
                  />
                  <div className="flex sm:flex-col gap-2.5 justify-end">
                    <button
                      type="submit"
                      disabled={sendingTurn || !draftReply.trim()}
                      className="nb-btn-primary inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-bold cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Send className="w-4 h-4" />
                      <span>Reply</span>
                    </button>

                    {userTurnCount >= 1 && (
                      <button
                        type="button"
                        disabled={synthesizing || sendingTurn}
                        onClick={handleSynthesizeProfile}
                        className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-bold cursor-pointer whitespace-nowrap shrink-0 ${
                          readyToComplete || userTurnCount >= 2
                            ? 'nb-btn-yellow'
                            : 'nb-btn-secondary'
                        }`}
                      >
                        <span>
                          {synthesizing ? 'Synthesizing...' : 'Synthesize Profile'}
                        </span>
                      </button>
                    )}
                  </div>
                </form>
                <p className="mt-3 text-xs font-bold text-black/80">
                  {userTurnCount === 0
                    ? 'Answer 1 question to unlock profile synthesis (2 questions max).'
                    : readyToComplete || userTurnCount >= 2
                      ? 'Your quick interview is complete—click Synthesize Profile to save your portrait and start matching.'
                      : 'You can synthesize your profile right now, or answer this final follow-up question for extra depth.'}
                </p>
              </div>
            </div>
          )
        )}
      </div>
    </div>
  );
}
