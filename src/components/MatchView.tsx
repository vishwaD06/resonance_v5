import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  CalendarCheck,
  Check,
  CheckCircle2,
  Copy,
  HeartHandshake,
  MessageSquare,
  Send,
  Star,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { postApiJson } from '../lib/apiClient';
import { db } from '../lib/firebase';
import {
  formatFirestoreActionError,
  handleFirestoreError,
  OperationType,
  runWithTokenRetry,
} from '../lib/firestoreError';
import { filterAndRankCandidates } from '../lib/matchingMath';
import {
  ChatMessage,
  ConciergeRequest,
  CuratedMatch,
  MatchPreferences,
  MatchProfile,
  PartnerSnapshot,
} from '../types';

interface MatchViewProps {
  onGoToInterview: () => void;
}

function toMs(ts: unknown): number {
  if (!ts || typeof ts !== 'object') return 0;
  const m = ts as { toMillis?: () => number; seconds?: number };
  if (typeof m.toMillis === 'function') return m.toMillis();
  if (typeof m.seconds === 'number') return m.seconds * 1000;
  return 0;
}

export function MatchView({ onGoToInterview }: MatchViewProps) {
  const { firebaseUser, getFreshToken } = useAuth();
  const uid = firebaseUser?.uid || '';

  const [loading, setLoading] = useState(true);
  const [myProfile, setMyProfile] = useState<MatchProfile | null>(null);
  const [myPrefs, setMyPrefs] = useState<MatchPreferences | null>(null);
  const [matches, setMatches] = useState<CuratedMatch[]>([]);
  const [activeTab, setActiveTab] = useState<'chat' | 'concierge' | 'feedback'>('chat');

  const [findingMatch, setFindingMatch] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [eligiblePoolCount, setEligiblePoolCount] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Chat state
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [sendingMsg, setSendingMsg] = useState(false);
  const [copiedIntro, setCopiedIntro] = useState(false);

  // Concierge state
  const [conciergeReq, setConciergeReq] = useState<ConciergeRequest | null>(null);
  const [neighborhood, setNeighborhood] = useState('');
  const [vibe, setVibe] = useState('Quiet candlelit wine bar or tea room');
  const [availability, setAvailability] = useState('Thursday or Sunday evening');
  const [savingConcierge, setSavingConcierge] = useState(false);

  // Post-date feedback state
  const [feedbackRating, setFeedbackRating] = useState(5);
  const [feedbackNotes, setFeedbackNotes] = useState('');
  const [feedbackSubmitted, setFeedbackSubmitted] = useState(false);

  // Load user's own profile & preferences
  useEffect(() => {
    if (!uid) return;
    let active = true;

    async function loadMine() {
      try {
        const [pSnap, prefSnap] = await runWithTokenRetry(() =>
          Promise.all([
            getDoc(doc(db, 'profiles', uid)),
            getDoc(doc(db, 'preferences', uid)),
          ]),
        );
        if (active) {
          setMyProfile(pSnap.exists() ? (pSnap.data() as MatchProfile) : null);
          setMyPrefs(prefSnap.exists() ? (prefSnap.data() as MatchPreferences) : null);
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, `profiles/${uid}`);
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadMine();
    return () => {
      active = false;
    };
  }, [uid]);

  // Listen to user's matches
  useEffect(() => {
    if (!uid) return;
    const matchesQ = query(
      collection(db, 'matches'),
      where('participants', 'array-contains', uid),
    );
    const unsub = onSnapshot(
      matchesQ,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<CuratedMatch, 'id'>) }))
          .sort((a, b) => toMs(b.createdAt) - toMs(a.createdAt));
        setMatches(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'matches'),
    );
    return () => unsub();
  }, [uid]);

  // Keep live count of real onboarded members eligible for matching
  useEffect(() => {
    if (!uid || !myProfile?.interviewCompleted) return;
    const poolQ = query(
      collection(db, 'profiles'),
      where('interviewCompleted', '==', true),
      where('activeForMatching', '==', true),
    );
    const unsub = onSnapshot(
      poolQ,
      (snap) => {
        const pool = snap.docs.map((d) => d.data() as MatchProfile);
        const seenIds = new Set<string>();
        matches.forEach((m) => {
          seenIds.add(m.userAId);
          seenIds.add(m.userBId);
        });
        const ranked = filterAndRankCandidates(myProfile, myPrefs, pool, seenIds);
        setEligiblePoolCount(ranked.length);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'profiles'),
    );
    return () => unsub();
  }, [uid, myProfile, myPrefs, matches]);

  const activeMatch = matches.find((m) => m.status !== 'passed') || null;
  const activeMatchId = activeMatch?.id || null;
  const isUserA = activeMatch ? activeMatch.userAId === uid : true;
  const partnerSnapshot: PartnerSnapshot | null = activeMatch
    ? isUserA
      ? activeMatch.partnerSnapshotB
      : activeMatch.partnerSnapshotA
    : null;
  const iHaveAccepted = activeMatch
    ? isUserA
      ? activeMatch.aAccepted
      : activeMatch.bAccepted
    : false;

  // Listen to messages & concierge when mutual
  useEffect(() => {
    if (!uid || !activeMatchId || activeMatch?.status !== 'mutual') {
      setMessages([]);
      setConciergeReq(null);
      return;
    }

    const msgQ = query(
      collection(db, 'matches', activeMatchId, 'messages'),
      where('participants', 'array-contains', uid),
    );
    const unsubMsgs = onSnapshot(
      msgQ,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<ChatMessage, 'id'>) }))
          .sort((a, b) => toMs(a.createdAt) - toMs(b.createdAt));
        setMessages(list);
      },
      (err) =>
        handleFirestoreError(err, OperationType.LIST, `matches/${activeMatchId}/messages`),
    );

    const concQ = query(
      collection(db, 'conciergeRequests'),
      where('participants', 'array-contains', uid),
    );
    const unsubConc = onSnapshot(
      concQ,
      (snap) => {
        const found = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<ConciergeRequest, 'id'>) }))
          .find((c) => c.matchId === activeMatchId);
        setConciergeReq(found || null);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'conciergeRequests'),
    );

    return () => {
      unsubMsgs();
      unsubConc();
    };
  }, [uid, activeMatchId, activeMatch?.status]);

  const handleFindMatch = async () => {
    if (!myProfile) return;
    setError(null);
    setFindingMatch(true);

    try {
      const poolSnap = await runWithTokenRetry(() =>
        getDocs(
          query(
            collection(db, 'profiles'),
            where('interviewCompleted', '==', true),
            where('activeForMatching', '==', true),
          ),
        ),
      );
      const pool = poolSnap.docs.map((d) => d.data() as MatchProfile);
      const seenIds = new Set<string>();
      matches.forEach((m) => {
        seenIds.add(m.userAId);
        seenIds.add(m.userBId);
      });

      const shortlist = filterAndRankCandidates(myProfile, myPrefs, pool, seenIds);
      setEligiblePoolCount(shortlist.length);
      if (shortlist.length === 0) {
        setError(
          'No eligible new members match your current preferences yet. Another verified member needs to finish their onboarding interview and fit your filters.',
        );
        return;
      }

      const token = await getFreshToken();
      if (!token) throw new Error('Authentication session unavailable.');

      const ranked = await postApiJson<{
        selectedUserId: string;
        similarityScore: number;
        rationale: string;
        highlights: string[];
      }>(
        '/api/matching/rerank',
        token,
        {
          memberProfile: {
            firstName: myProfile.firstName,
            age: myProfile.age,
            city: myProfile.city,
            bioSummary: myProfile.bioSummary,
            communicationStyle: myProfile.communicationStyle,
            lifestyleRhythm: myProfile.lifestyleRhythm,
            relationshipIntent: myProfile.relationshipIntent,
            coreValues: myProfile.coreValues,
          },
          memberPreferences: myPrefs || {},
          candidates: shortlist.map((c) => ({
            userId: c.userId,
            firstName: c.firstName,
            age: c.age,
            city: c.city,
            occupation: c.occupation,
            bioSummary: c.bioSummary,
            communicationStyle: c.communicationStyle,
            lifestyleRhythm: c.lifestyleRhythm,
            relationshipIntent: c.relationshipIntent,
            coreValues: c.coreValues,
            similarityScore: c.similarityScore,
          })),
        },
        {
          timeoutMs: 45000,
          fallbackError: 'Matching engine could not complete re-ranking.',
        },
      );

      const chosen =
        shortlist.find((c) => c.userId === ranked.selectedUserId) ?? shortlist[0];

      const matchId = `match_${crypto.randomUUID().replace(/-/g, '')}`;
      const clampedScore = Number.isFinite(ranked.similarityScore)
        ? Math.max(-1, Math.min(1, ranked.similarityScore))
        : 0;
      const safeRationale =
        String(ranked.rationale || '').trim().slice(0, 1500) ||
        'Shared values and aligned communication rhythms surfaced a strong match.';
      const safeHighlights = (Array.isArray(ranked.highlights) ? ranked.highlights : [])
        .map((h) => String(h || '').trim().slice(0, 240))
        .filter(Boolean)
        .slice(0, 6);

      const clampAge = (val: number) =>
        Number.isFinite(val) ? Math.min(99, Math.max(18, Math.round(val))) : 29;

      await runWithTokenRetry(() =>
        setDoc(doc(db, 'matches', matchId), {
          userAId: uid,
          userBId: chosen.userId,
          participants: [uid, chosen.userId],
          partnerSnapshotA: {
            firstName: (myProfile.firstName || 'Member').trim().slice(0, 40),
            age: clampAge(myProfile.age),
            city: (myProfile.city || 'Local').trim().slice(0, 80),
            occupation: (myProfile.occupation || 'Member').trim().slice(0, 80),
            bioSummary: (myProfile.bioSummary || '').trim().slice(0, 1200),
            coreValues: (myProfile.coreValues || []).slice(0, 10),
          },
          partnerSnapshotB: {
            firstName: (chosen.firstName || 'Member').trim().slice(0, 40),
            age: clampAge(chosen.age),
            city: (chosen.city || 'Local').trim().slice(0, 80),
            occupation: (chosen.occupation || 'Member').trim().slice(0, 80),
            bioSummary: (chosen.bioSummary || '').trim().slice(0, 1200),
            coreValues: (chosen.coreValues || []).slice(0, 10),
          },
          similarityScore: clampedScore,
          rationale: safeRationale,
          highlights: safeHighlights,
          aAccepted: false,
          bAccepted: false,
          status: 'pending',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }),
      );
    } catch (err) {
      setError(
        formatFirestoreActionError(
          err,
          OperationType.CREATE,
          'matches',
          'Unable to generate match.',
        ),
      );
    } finally {
      setFindingMatch(false);
    }
  };

  const logInteraction = async (
    matchId: string,
    eventType: 'accept' | 'pass' | 'first_message' | 'date_feedback',
    rating: number,
    notes: string,
  ) => {
    const intId = `int_${crypto.randomUUID().replace(/-/g, '')}`;
    try {
      await setDoc(doc(db, 'interactions', intId), {
        matchId,
        userId: uid,
        eventType,
        rating,
        notes: notes.slice(0, 1000),
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `interactions/${intId}`);
    }
  };

  const handleAcceptMatch = async () => {
    if (!activeMatch) return;
    setActionBusy(true);
    setError(null);
    try {
      const nextA = isUserA ? true : activeMatch.aAccepted;
      const nextB = isUserA ? activeMatch.bAccepted : true;
      const nextStatus =
        nextA && nextB ? 'mutual' : isUserA ? 'a_accepted' : 'b_accepted';

      await updateDoc(doc(db, 'matches', activeMatch.id), {
        ...(isUserA ? { aAccepted: true } : { bAccepted: true }),
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
      await logInteraction(activeMatch.id, 'accept', 5, 'Accepted curated introduction');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `matches/${activeMatch.id}`);
    } finally {
      setActionBusy(false);
    }
  };

  const handlePassMatch = async () => {
    if (!activeMatch) return;
    setActionBusy(true);
    setError(null);
    try {
      await updateDoc(doc(db, 'matches', activeMatch.id), {
        status: 'passed',
        updatedAt: serverTimestamp(),
      });
      await logInteraction(activeMatch.id, 'pass', 2, 'Passed on curated match');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `matches/${activeMatch.id}`);
    } finally {
      setActionBusy(false);
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeMatch || !chatInput.trim() || sendingMsg) return;
    const body = chatInput.trim().slice(0, 2000);
    setSendingMsg(true);
    setChatInput('');
    const msgId = `msg_${crypto.randomUUID().replace(/-/g, '')}`;
    try {
      await setDoc(doc(db, 'matches', activeMatch.id, 'messages', msgId), {
        matchId: activeMatch.id,
        senderId: uid,
        participants: activeMatch.participants,
        body,
        createdAt: serverTimestamp(),
      });
      if (messages.length === 0) {
        await logInteraction(activeMatch.id, 'first_message', 5, 'Sent opening message');
      }
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.CREATE,
        `matches/${activeMatch.id}/messages/${msgId}`,
      );
    } finally {
      setSendingMsg(false);
    }
  };

  const handleRequestConcierge = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeMatch || !neighborhood.trim()) return;
    setSavingConcierge(true);
    const reqId = `conc_${crypto.randomUUID().replace(/-/g, '')}`;
    try {
      await setDoc(doc(db, 'conciergeRequests', reqId), {
        matchId: activeMatch.id,
        requesterId: uid,
        participants: activeMatch.participants,
        neighborhood: neighborhood.trim().slice(0, 100),
        vibe: vibe.trim().slice(0, 120),
        availability: availability.trim().slice(0, 240),
        proposedVenue: '',
        proposedTime: '',
        conciergeNote: '',
        status: 'requested',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `conciergeRequests/${reqId}`);
    } finally {
      setSavingConcierge(false);
    }
  };

  const handleConfirmConciergeDate = async () => {
    if (!conciergeReq) return;
    setSavingConcierge(true);
    try {
      await updateDoc(doc(db, 'conciergeRequests', conciergeReq.id), {
        status: 'confirmed',
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `conciergeRequests/${conciergeReq.id}`);
    } finally {
      setSavingConcierge(false);
    }
  };

  const handleSubmitFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeMatch) return;
    await logInteraction(activeMatch.id, 'date_feedback', feedbackRating, feedbackNotes);
    setFeedbackSubmitted(true);
  };

  const handleCopyEmailIntro = () => {
    if (!activeMatch || !partnerSnapshot || !myProfile) return;
    const text = `Subject: Resonance Introduction — ${myProfile.firstName} & ${partnerSnapshot.firstName}\n\nWhy you matched:\n${activeMatch.rationale}\n\nHighlights:\n- ${activeMatch.highlights.join('\n- ')}`;
    void navigator.clipboard.writeText(text);
    setCopiedIntro(true);
    setTimeout(() => setCopiedIntro(false), 2500);
  };

  if (loading) {
    return (
      <div className="min-h-[calc(100vh-5rem)] bg-white py-14 px-6">
        <div className="max-w-5xl mx-auto h-64 rounded-2xl bg-[#b7c6c2] border-2 border-black animate-pulse" />
      </div>
    );
  }

  if (!myProfile?.interviewCompleted) {
    return (
      <div className="min-h-[calc(100vh-5rem)] bg-white py-16 px-6">
        <div className="max-w-3xl mx-auto bg-[#ffe17c] border-2 border-black nb-shadow-lg rounded-2xl p-8">
          <p className="font-mono text-xs font-bold uppercase text-black/70 mb-2">
            Onboarding Required
          </p>
          <h1 className="font-display text-3xl font-extrabold tracking-tight text-black mb-3">
            Complete your interview before unlocking matches
          </h1>
          <p className="text-sm font-medium text-black/80 leading-relaxed mb-6">
            Resonance builds every introduction from your conversational portrait and semantic
            vector—never from guesswork.
          </p>
          <button
            type="button"
            onClick={onGoToInterview}
            className="nb-btn-primary px-6 py-3 text-sm font-bold cursor-pointer"
          >
            Go to Interview
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[calc(100vh-5rem)] bg-white py-12 px-6">
      <div className="max-w-5xl mx-auto">
        <div className="mb-8 border-b-2 border-black pb-6 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <p className="font-mono text-xs font-bold uppercase text-black/70 mb-2">
              03 · One Curated Introduction at a Time
            </p>
            <h1 className="font-display text-4xl font-extrabold tracking-tighter text-black">
              Your Curated Match
            </h1>
          </div>
          <span className="px-4 py-1.5 bg-[#ffe17c] border-2 border-black nb-shadow-sm rounded-xl text-xs font-mono font-bold text-black tabular-nums">
            {matches.length} total introduction{matches.length === 1 ? '' : 's'}
          </span>
        </div>

        {error && (
          <div className="mb-6 p-4 rounded-xl bg-white border-2 border-black nb-shadow-sm text-xs font-bold text-[#B91C1C]">
            {error}
          </div>
        )}

        {!activeMatch ? (
          <div className="bg-[#ffe17c] border-2 border-black nb-shadow-lg rounded-2xl overflow-hidden grid md:grid-cols-12">
            <div className="md:col-span-5 bg-[#b7c6c2] border-b-2 md:border-b-0 md:border-r-2 border-black">
              <img
                src="/src/assets/images/match_courtyard_ambient_1795982461500.jpg"
                alt="Sunlit plaster courtyard with terracotta planter"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover min-h-[260px]"
              />
            </div>
            <div className="md:col-span-7 p-8 flex flex-col justify-center">
              <p className="font-mono text-xs font-bold uppercase text-black/70 mb-2">
                Ready for Matching
              </p>
              <h2 className="font-display text-3xl font-extrabold tracking-tight text-black mb-3">
                Run your compatibility search
              </h2>
              <p className="text-sm font-medium text-black/80 leading-relaxed mb-4">
                We apply your hard filters first against real onboarded members, rank candidates
                using your semantic trait vector, and ask our Groq compatibility editor to select the
                single strongest match and write your introduction rationale.
              </p>
              {eligiblePoolCount !== null && (
                <p className="mb-5 font-mono text-xs font-bold text-black/80 tabular-nums">
                  {eligiblePoolCount === 0
                    ? '0 compatible onboarded members available right now — waiting for another member to finish onboarding.'
                    : `${eligiblePoolCount} compatible verified member${eligiblePoolCount === 1 ? '' : 's'} currently available`}
                </p>
              )}
              <div>
                <button
                  type="button"
                  disabled={findingMatch}
                  onClick={handleFindMatch}
                  className="nb-btn-primary px-6 py-3 text-sm font-bold cursor-pointer"
                >
                  {findingMatch ? 'Evaluating Compatibility...' : 'Find My Curated Match'}
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-8">
            {/* Curated Match Reveal Card */}
            <motion.div
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
              className="bg-[#ffe17c] border-2 border-black nb-shadow-lg rounded-2xl p-8"
            >
              <div className="flex flex-col md:flex-row md:items-start justify-between gap-6 pb-6 border-b-2 border-black">
                <div>
                  <p className="font-mono text-xs font-bold text-black/80 mb-2">
                    <span>{partnerSnapshot?.city}</span>
                    <span aria-hidden="true"> · </span>
                    <span className="tabular-nums">Age {partnerSnapshot?.age}</span>
                    <span aria-hidden="true"> · </span>
                    <span>{partnerSnapshot?.occupation}</span>
                  </p>
                  <h2 className="font-display text-4xl font-extrabold tracking-tight text-black">
                    Meet {partnerSnapshot?.firstName}
                  </h2>
                </div>

                <div className="px-4 py-2 bg-white border-2 border-black nb-shadow-sm rounded-xl text-xs font-mono font-bold text-black tabular-nums">
                  Status:{' '}
                  <span>
                    {activeMatch.status === 'mutual'
                      ? 'Mutual Connection'
                      : iHaveAccepted
                        ? 'Waiting on Partner'
                        : 'Awaiting Your Response'}
                  </span>
                </div>
              </div>

              <div className="grid md:grid-cols-12 gap-8 pt-6">
                <div className="md:col-span-7 space-y-5">
                  <div className="bg-white border-2 border-black nb-shadow-sm rounded-xl p-5">
                    <p className="font-mono text-xs font-bold uppercase text-black/70 mb-2">
                      Why You Matched
                    </p>
                    <p className="text-base font-medium text-black leading-relaxed">
                      {activeMatch.rationale}
                    </p>
                  </div>

                  <div className="bg-white border-2 border-black nb-shadow-sm rounded-xl p-5">
                    <p className="font-mono text-xs font-bold uppercase text-black/70 mb-2">
                      About {partnerSnapshot?.firstName}
                    </p>
                    <p className="text-sm font-medium text-black/85 leading-relaxed">
                      {partnerSnapshot?.bioSummary}
                    </p>
                  </div>
                </div>

                <div className="md:col-span-5 space-y-5">
                  <div className="bg-[#b7c6c2] border-2 border-black nb-shadow-sm rounded-xl p-5">
                    <p className="font-mono text-xs font-bold uppercase text-black/75 mb-3">
                      Alignment Notes
                    </p>
                    <ul className="space-y-2.5 text-sm font-bold text-black">
                      {activeMatch.highlights.map((h, i) => (
                        <li key={i} className="leading-snug">
                          0{i + 1}. {h}
                        </li>
                      ))}
                    </ul>
                    <p className="mt-4 pt-3 border-t-2 border-black text-xs font-bold text-black/85">
                      Core values: {partnerSnapshot?.coreValues.join(' · ')}
                    </p>
                  </div>

                  {activeMatch.status !== 'mutual' && (
                    <div className="flex flex-col gap-3">
                      {!iHaveAccepted ? (
                        <div className="flex gap-3">
                          <button
                            type="button"
                            disabled={actionBusy}
                            onClick={handleAcceptMatch}
                            className="nb-btn-primary flex-1 inline-flex items-center justify-center gap-2 px-4 py-3 text-sm font-bold disabled:opacity-60 cursor-pointer"
                          >
                            <Check className="w-4 h-4" />
                            <span>Accept Introduction</span>
                          </button>
                          <button
                            type="button"
                            disabled={actionBusy}
                            onClick={handlePassMatch}
                            className="nb-btn-secondary inline-flex items-center justify-center gap-1.5 px-4 py-3 text-sm font-bold disabled:opacity-60 cursor-pointer"
                          >
                            <X className="w-4 h-4" />
                            <span>Pass</span>
                          </button>
                        </div>
                      ) : (
                        <div className="p-4 rounded-xl bg-white border-2 border-black nb-shadow-sm text-xs font-medium text-black">
                          <p>
                            You accepted this introduction. Private chat and the Date Concierge
                            unlock live as soon as {partnerSnapshot?.firstName} accepts too.
                          </p>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </motion.div>

            {/* Mutual Connection Workspace: Private Chat + Date Concierge + Feedback */}
            {activeMatch.status === 'mutual' && (
              <div className="bg-white border-2 border-black nb-shadow-lg rounded-2xl overflow-hidden">
                <div className="px-6 py-3 bg-[#171e19] text-white border-b-2 border-black flex flex-wrap items-center justify-between gap-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setActiveTab('chat')}
                      className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-bold rounded-lg border-2 transition-colors cursor-pointer ${
                        activeTab === 'chat'
                          ? 'bg-[#ffe17c] text-black border-black'
                          : 'border-transparent text-[#b7c6c2] hover:text-white'
                      }`}
                    >
                      <MessageSquare className="w-4 h-4" />
                      <span>Private Chat &amp; Handoff</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('concierge')}
                      className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-bold rounded-lg border-2 transition-colors cursor-pointer ${
                        activeTab === 'concierge'
                          ? 'bg-[#ffe17c] text-black border-black'
                          : 'border-transparent text-[#b7c6c2] hover:text-white'
                      }`}
                    >
                      <CalendarCheck className="w-4 h-4" />
                      <span>Date Concierge</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('feedback')}
                      className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-bold rounded-lg border-2 transition-colors cursor-pointer ${
                        activeTab === 'feedback'
                          ? 'bg-[#ffe17c] text-black border-black'
                          : 'border-transparent text-[#b7c6c2] hover:text-white'
                      }`}
                    >
                      <HeartHandshake className="w-4 h-4" />
                      <span>Post-Date Feedback</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={handleCopyEmailIntro}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white text-black border-2 border-black text-xs font-bold hover:bg-[#ffe17c] transition-colors cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>{copiedIntro ? 'Intro Copied' : 'Copy Email Handoff'}</span>
                  </button>
                </div>

                {activeTab === 'chat' && (
                  <div className="p-6">
                    <div className="space-y-3 max-h-80 overflow-y-auto mb-5">
                      {messages.length === 0 ? (
                        <div className="p-6 rounded-xl bg-[#b7c6c2] border-2 border-black text-sm font-medium text-black">
                          It is mutual. Break the ice by mentioning one of the shared highlights above,
                          or jump straight to the Date Concierge tab to coordinate meeting in person.
                        </div>
                      ) : (
                        messages.map((m) => {
                          const mine = m.senderId === uid;
                          return (
                            <div
                              key={m.id}
                              className={`flex ${mine ? 'justify-end' : 'justify-start'}`}
                            >
                              <div
                                className={`max-w-md px-4 py-3 rounded-xl text-sm font-medium border-2 border-black nb-shadow-sm ${
                                  mine
                                    ? 'bg-[#ffe17c] text-black'
                                    : 'bg-[#b7c6c2] text-black'
                                }`}
                              >
                                {m.body}
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>

                    <form onSubmit={handleSendMessage} className="flex gap-3">
                      <input
                        type="text"
                        value={chatInput}
                        onChange={(e) => setChatInput(e.target.value)}
                        placeholder={`Write a message to ${partnerSnapshot?.firstName}...`}
                        className="flex-1 px-4 py-2.5 text-sm font-medium bg-white border-2 border-black rounded-xl focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={sendingMsg || !chatInput.trim()}
                        className="nb-btn-primary inline-flex items-center gap-2 px-5 py-2.5 text-sm font-bold disabled:opacity-50 cursor-pointer"
                      >
                        <Send className="w-4 h-4" />
                        <span>Send</span>
                      </button>
                    </form>
                  </div>
                )}

                {activeTab === 'concierge' && (
                  <div className="p-6 grid md:grid-cols-12 gap-8 items-start">
                    <div className="md:col-span-7">
                      {conciergeReq ? (
                        <div className="space-y-4">
                          <div className="p-5 rounded-xl bg-[#b7c6c2] border-2 border-black nb-shadow-sm space-y-3">
                            <div className="flex items-center justify-between text-xs pb-2 border-b-2 border-black">
                              <span className="font-bold text-black">Concierge Status</span>
                              <span className="font-mono font-bold bg-[#ffe17c] px-2.5 py-0.5 border-2 border-black rounded-md text-black uppercase">
                                {conciergeReq.status}
                              </span>
                            </div>
                            <p className="text-sm font-bold text-black">
                              <span className="text-black/70 font-medium">Neighborhood:</span>{' '}
                              {conciergeReq.neighborhood}
                            </p>
                            <p className="text-sm font-bold text-black">
                              <span className="text-black/70 font-medium">Desired Vibe:</span>{' '}
                              {conciergeReq.vibe}
                            </p>
                            <p className="text-sm font-bold text-black">
                              <span className="text-black/70 font-medium">Availability:</span>{' '}
                              {conciergeReq.availability}
                            </p>

                            {conciergeReq.proposedVenue && (
                              <div className="pt-3 border-t-2 border-black bg-[#ffe17c] p-4 rounded-xl border-2 border-black space-y-1.5">
                                <p className="font-mono text-xs font-bold uppercase text-black">
                                  Proposed by Resonance Concierge
                                </p>
                                <p className="text-sm font-extrabold text-black">
                                  {conciergeReq.proposedVenue} · {conciergeReq.proposedTime}
                                </p>
                                {conciergeReq.conciergeNote && (
                                  <p className="text-xs font-medium text-black/80">
                                    {conciergeReq.conciergeNote}
                                  </p>
                                )}
                              </div>
                            )}
                          </div>

                          {conciergeReq.status === 'proposed' && (
                            <button
                              type="button"
                              disabled={savingConcierge}
                              onClick={handleConfirmConciergeDate}
                              className="nb-btn-primary px-5 py-2.5 text-sm font-bold cursor-pointer"
                            >
                              Confirm Proposed Venue &amp; Time
                            </button>
                          )}
                        </div>
                      ) : (
                        <form onSubmit={handleRequestConcierge} className="space-y-4">
                          <p className="text-sm font-medium text-black/80">
                            Share your preferred neighborhood and schedule. Our concierge team will
                            propose a calm, conversation-friendly spot.
                          </p>
                          <div>
                            <label className="block text-xs font-bold text-black mb-1.5">
                              Preferred Neighborhood
                            </label>
                            <input
                              type="text"
                              required
                              value={neighborhood}
                              onChange={(e) => setNeighborhood(e.target.value)}
                              placeholder="e.g., Hayes Valley or West Village"
                              className="w-full px-3.5 py-2.5 text-sm font-medium bg-white border-2 border-black rounded-xl focus:outline-none"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-bold text-black mb-1.5">
                              Atmosphere &amp; Format
                            </label>
                            <input
                              type="text"
                              required
                              value={vibe}
                              onChange={(e) => setVibe(e.target.value)}
                              className="w-full px-3.5 py-2.5 text-sm font-medium bg-white border-2 border-black rounded-xl focus:outline-none"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-bold text-black mb-1.5">
                              Best Days &amp; Times
                            </label>
                            <input
                              type="text"
                              required
                              value={availability}
                              onChange={(e) => setAvailability(e.target.value)}
                              className="w-full px-3.5 py-2.5 text-sm font-medium bg-white border-2 border-black rounded-xl focus:outline-none"
                            />
                          </div>
                          <button
                            type="submit"
                            disabled={savingConcierge}
                            className="nb-btn-primary px-5 py-2.5 text-sm font-bold disabled:opacity-60 cursor-pointer"
                          >
                            {savingConcierge ? 'Submitting...' : 'Request Date Concierge'}
                          </button>
                        </form>
                      )}
                    </div>

                    <div className="md:col-span-5">
                      <div className="border-2 border-black nb-shadow-sm rounded-2xl overflow-hidden bg-[#ffe17c]">
                        <img
                          src="/src/assets/images/concierge_dining_table_1795982461207.jpg"
                          alt="Candlelit oak table for two"
                          referrerPolicy="no-referrer"
                          className="w-full aspect-[4/3] object-cover"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {activeTab === 'feedback' && (
                  <div className="p-6 max-w-xl">
                    {feedbackSubmitted ? (
                      <div className="p-5 rounded-xl bg-[#b7c6c2] border-2 border-black nb-shadow-sm text-sm font-bold text-black flex items-center gap-2.5">
                        <CheckCircle2 className="w-5 h-5 shrink-0" />
                        <span>
                          Thank you. Your post-date feedback has been logged to improve future
                          compatibility ranking.
                        </span>
                      </div>
                    ) : (
                      <form onSubmit={handleSubmitFeedback} className="space-y-4">
                        <p className="text-sm font-medium text-black/80">
                          After meeting {partnerSnapshot?.firstName}, let us know how the
                          conversation felt. Your reflection calibrates future matches.
                        </p>

                        <div>
                          <span className="block text-xs font-bold text-black mb-2">
                            Overall Connection Rating
                          </span>
                          <div className="flex items-center gap-2.5">
                            {[1, 2, 3, 4, 5].map((num) => (
                              <button
                                key={num}
                                type="button"
                                onClick={() => setFeedbackRating(num)}
                                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-mono font-bold border-2 border-black cursor-pointer transition-all ${
                                  feedbackRating === num
                                    ? 'bg-[#ffe17c] text-black nb-shadow-sm'
                                    : 'bg-white text-black hover:bg-[#b7c6c2]'
                                }`}
                              >
                                <Star className="w-3.5 h-3.5 fill-[#ffbc2e] text-black" />
                                <span>{num}</span>
                              </button>
                            ))}
                          </div>
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-black mb-1.5">
                            What resonated or felt off?
                          </label>
                          <textarea
                            rows={3}
                            value={feedbackNotes}
                            onChange={(e) => setFeedbackNotes(e.target.value)}
                            placeholder="Shared humor, pace of conversation, second-date interest..."
                            className="w-full px-3.5 py-2.5 text-sm font-medium bg-white border-2 border-black rounded-xl focus:outline-none"
                          />
                        </div>

                        <button
                          type="submit"
                          className="nb-btn-primary px-5 py-2.5 text-sm font-bold cursor-pointer"
                        >
                          Submit Date Feedback
                        </button>
                      </form>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
