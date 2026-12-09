import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  Archive,
  BookOpen,
  Compass,
  Dumbbell,
  Gamepad2,
  MapPin,
  MessageSquare,
  Palette,
  Plus,
  Search,
  Send,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { db } from '../lib/firebase';
import {
  formatFirestoreActionError,
  handleFirestoreError,
  OperationType,
  runWithTokenRetry,
} from '../lib/firestoreError';
import {
  CommunityCategory,
  CommunityCircle,
  CommunityFormat,
  CommunityMember,
  CommunityMessage,
  CommunityMessageKind,
  MatchProfile,
} from '../types';

const CATEGORY_OPTIONS: Array<{
  id: CommunityCategory;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'sports', label: 'Sports', icon: Dumbbell },
  { id: 'reading', label: 'Mutual Reading', icon: BookOpen },
  { id: 'games', label: 'Games & Play', icon: Gamepad2 },
  { id: 'talk', label: 'Talk & Meetups', icon: MessageSquare },
  { id: 'arts', label: 'Arts & Culture', icon: Palette },
];

const FORMAT_LABELS: Record<CommunityFormat, string> = {
  play: 'Play Together',
  meetup: 'In-Person Meetup',
  discussion: 'Discussion & Talk',
};

const CATEGORY_LABELS: Record<CommunityCategory, string> = {
  sports: 'Sports',
  reading: 'Mutual Reading',
  games: 'Games & Play',
  talk: 'Talk & Meetups',
  arts: 'Arts & Culture',
};

function toMs(ts: unknown): number {
  if (!ts || typeof ts !== 'object') return 0;
  const m = ts as { toMillis?: () => number; seconds?: number };
  if (typeof m.toMillis === 'function') return m.toMillis();
  if (typeof m.seconds === 'number') return m.seconds * 1000;
  return 0;
}

export function CommunityView() {
  const { firebaseUser, userAccount } = useAuth();
  const uid = firebaseUser?.uid || '';

  const [loading, setLoading] = useState(true);
  const [myProfile, setMyProfile] = useState<MatchProfile | null>(null);
  const [circles, setCircles] = useState<CommunityCircle[]>([]);
  const [joinedCircleIds, setJoinedCircleIds] = useState<Set<string>>(new Set());
  const [selectedCircleId, setSelectedCircleId] = useState<string | null>(null);

  const [members, setMembers] = useState<CommunityMember[]>([]);
  const [messages, setMessages] = useState<CommunityMessage[]>([]);

  // Filters
  const [activeCategory, setActiveCategory] = useState<'all' | 'joined' | CommunityCategory>('all');
  const [searchTerm, setSearchTerm] = useState('');

  // Create circle form
  const [showCreate, setShowCreate] = useState(false);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<CommunityCategory>('sports');
  const [activityFormat, setActivityFormat] = useState<CommunityFormat>('play');
  const [city, setCity] = useState('');
  const [scheduleNote, setScheduleNote] = useState('');
  const [description, setDescription] = useState('');
  const [creating, setCreating] = useState(false);

  // Join / leave / message state
  const [joinNote, setJoinNote] = useState('');
  const [membershipBusy, setMembershipBusy] = useState(false);
  const [messageInput, setMessageInput] = useState('');
  const [messageKind, setMessageKind] = useState<CommunityMessageKind>('chat');
  const [sendingMessage, setSendingMessage] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const chatEndRef = useRef<HTMLDivElement | null>(null);

  const displayName = (
    myProfile?.firstName ||
    userAccount?.displayName ||
    firebaseUser?.displayName ||
    'Member'
  )
    .trim()
    .slice(0, 40);

  const memberCity = (myProfile?.city || 'Open / Local').trim().slice(0, 80);

  useEffect(() => {
    if (!uid) return;
    let active = true;

    async function loadProfile() {
      try {
        const snap = await runWithTokenRetry(() => getDoc(doc(db, 'profiles', uid)));
        if (active && snap.exists()) {
          const prof = snap.data() as MatchProfile;
          setMyProfile(prof);
          setCity((prev) => prev || prof.city || '');
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, `profiles/${uid}`);
      }
    }

    void loadProfile();
    return () => {
      active = false;
    };
  }, [uid]);

  // Listen to open community circles
  useEffect(() => {
    if (!uid) return;
    const circlesQ = query(
      collection(db, 'communityCircles'),
      where('status', '==', 'open'),
    );

    const unsub = onSnapshot(
      circlesQ,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<CommunityCircle, 'id'>) }))
          .sort((a, b) => toMs(b.updatedAt || b.createdAt) - toMs(a.updatedAt || a.createdAt));
        setCircles(list);
        setLoading(false);
        setSelectedCircleId((prev) => {
          if (prev && list.some((c) => c.id === prev)) return prev;
          return list[0]?.id ?? null;
        });
      },
      (err) => {
        setLoading(false);
        handleFirestoreError(err, OperationType.LIST, 'communityCircles');
      },
    );

    return () => unsub();
  }, [uid]);

  // Check which open circles the current user belongs to
  useEffect(() => {
    if (!uid || circles.length === 0) {
      setJoinedCircleIds(new Set());
      return;
    }
    let active = true;

    async function checkMemberships() {
      try {
        const checks = await Promise.all(
          circles.slice(0, 40).map(async (circle) => {
            const mSnap = await getDoc(doc(db, 'communityCircles', circle.id, 'members', uid));
            return mSnap.exists() ? circle.id : null;
          }),
        );
        if (active) {
          setJoinedCircleIds(new Set(checks.filter((id): id is string => Boolean(id))));
        }
      } catch {
        // Silent fallback: active circle listener below also updates membership state
      }
    }

    void checkMemberships();
    return () => {
      active = false;
    };
  }, [uid, circles]);

  const selectedCircle = useMemo(
    () => circles.find((c) => c.id === selectedCircleId) || null,
    [circles, selectedCircleId],
  );

  const isMemberOfSelected = useMemo(() => {
    if (!selectedCircleId) return false;
    return joinedCircleIds.has(selectedCircleId) || members.some((m) => m.userId === uid);
  }, [joinedCircleIds, members, selectedCircleId, uid]);

  // Listen to members of selected circle
  useEffect(() => {
    if (!uid || !selectedCircleId) {
      setMembers([]);
      return;
    }

    const membersQ = query(
      collection(db, 'communityCircles', selectedCircleId, 'members'),
      where('circleId', '==', selectedCircleId),
    );

    const unsub = onSnapshot(
      membersQ,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<CommunityMember, 'id'>) }))
          .sort((a, b) => toMs(a.joinedAt) - toMs(b.joinedAt));
        setMembers(list);
        const amMember = list.some((m) => m.userId === uid);
        setJoinedCircleIds((prev) => {
          const next = new Set(prev);
          if (amMember) next.add(selectedCircleId);
          else next.delete(selectedCircleId);
          return next;
        });
      },
      (err) =>
        handleFirestoreError(err, OperationType.LIST, `communityCircles/${selectedCircleId}/members`),
    );

    return () => unsub();
  }, [uid, selectedCircleId]);

  // Listen to messages when user is a member of the selected circle
  useEffect(() => {
    if (!uid || !selectedCircleId || !isMemberOfSelected) {
      setMessages([]);
      return;
    }

    const msgQ = query(
      collection(db, 'communityCircles', selectedCircleId, 'messages'),
      where('circleId', '==', selectedCircleId),
    );

    const unsub = onSnapshot(
      msgQ,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<CommunityMessage, 'id'>) }))
          .sort((a, b) => toMs(a.createdAt) - toMs(b.createdAt));
        setMessages(list);
      },
      (err) =>
        handleFirestoreError(
          err,
          OperationType.LIST,
          `communityCircles/${selectedCircleId}/messages`,
        ),
    );

    return () => unsub();
  }, [uid, selectedCircleId, isMemberOfSelected]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const filteredCircles = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return circles.filter((c) => {
      if (activeCategory === 'joined' && !joinedCircleIds.has(c.id)) return false;
      if (activeCategory !== 'all' && activeCategory !== 'joined' && c.category !== activeCategory) {
        return false;
      }
      if (!q) return true;
      return (
        c.title.toLowerCase().includes(q) ||
        c.description.toLowerCase().includes(q) ||
        c.city.toLowerCase().includes(q) ||
        CATEGORY_LABELS[c.category].toLowerCase().includes(q)
      );
    });
  }, [circles, activeCategory, joinedCircleIds, searchTerm]);

  const handleCreateCircle = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanTitle = title.trim().slice(0, 80);
    const cleanCity = (city.trim() || memberCity).slice(0, 80);
    const cleanSchedule = scheduleNote.trim().slice(0, 120);
    const cleanDescription = description.trim().slice(0, 600);

    if (cleanTitle.length < 3 || !cleanCity || !cleanDescription) {
      setError('Please provide a circle title (at least 3 characters), a city or location, and a short description.');
      return;
    }

    setCreating(true);
    const circleId = `cir_${crypto.randomUUID().replace(/-/g, '')}`;

    try {
      const batch = writeBatch(db);
      const circleRef = doc(db, 'communityCircles', circleId);
      const memberRef = doc(db, 'communityCircles', circleId, 'members', uid);

      batch.set(circleRef, {
        circleId,
        creatorId: uid,
        creatorName: displayName,
        title: cleanTitle,
        category,
        activityFormat,
        city: cleanCity,
        scheduleNote: cleanSchedule,
        description: cleanDescription,
        memberCount: 1,
        status: 'open',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      batch.set(memberRef, {
        circleId,
        userId: uid,
        firstName: displayName,
        city: cleanCity,
        note: 'Organizer',
        joinedAt: serverTimestamp(),
      });

      await runWithTokenRetry(() => batch.commit());

      setTitle('');
      setScheduleNote('');
      setDescription('');
      setShowCreate(false);
      setActiveCategory('all');
      setSelectedCircleId(circleId);
    } catch (err) {
      setError(
        formatFirestoreActionError(
          err,
          OperationType.CREATE,
          `communityCircles/${circleId}`,
          'Unable to create community circle.',
        ),
      );
    } finally {
      setCreating(false);
    }
  };

  const handleJoinCircle = async () => {
    if (!selectedCircle || !uid || membershipBusy) return;
    setError(null);
    setMembershipBusy(true);

    try {
      const batch = writeBatch(db);
      const circleRef = doc(db, 'communityCircles', selectedCircle.id);
      const memberRef = doc(db, 'communityCircles', selectedCircle.id, 'members', uid);

      batch.set(memberRef, {
        circleId: selectedCircle.id,
        userId: uid,
        firstName: displayName,
        city: memberCity,
        note: joinNote.trim().slice(0, 160),
        joinedAt: serverTimestamp(),
      });

      batch.update(circleRef, {
        memberCount: selectedCircle.memberCount + 1,
        updatedAt: serverTimestamp(),
      });

      await runWithTokenRetry(() => batch.commit());
      setJoinNote('');
      setJoinedCircleIds((prev) => new Set(prev).add(selectedCircle.id));
    } catch (err) {
      setError(
        formatFirestoreActionError(
          err,
          OperationType.WRITE,
          `communityCircles/${selectedCircle.id}/members/${uid}`,
          'Unable to join circle.',
        ),
      );
    } finally {
      setMembershipBusy(false);
    }
  };

  const handleLeaveCircle = async () => {
    if (!selectedCircle || !uid || membershipBusy) return;
    setError(null);
    setMembershipBusy(true);

    try {
      const batch = writeBatch(db);
      const circleRef = doc(db, 'communityCircles', selectedCircle.id);
      const memberRef = doc(db, 'communityCircles', selectedCircle.id, 'members', uid);

      batch.delete(memberRef);
      batch.update(circleRef, {
        memberCount: Math.max(0, selectedCircle.memberCount - 1),
        updatedAt: serverTimestamp(),
      });

      await runWithTokenRetry(() => batch.commit());
      setJoinedCircleIds((prev) => {
        const next = new Set(prev);
        next.delete(selectedCircle.id);
        return next;
      });
    } catch (err) {
      setError(
        formatFirestoreActionError(
          err,
          OperationType.DELETE,
          `communityCircles/${selectedCircle.id}/members/${uid}`,
          'Unable to leave circle.',
        ),
      );
    } finally {
      setMembershipBusy(false);
    }
  };

  const handleArchiveCircle = async () => {
    if (!selectedCircle || selectedCircle.creatorId !== uid || membershipBusy) return;
    setError(null);
    setMembershipBusy(true);
    try {
      await runWithTokenRetry(() =>
        updateDoc(doc(db, 'communityCircles', selectedCircle.id), {
          status: 'archived',
          updatedAt: serverTimestamp(),
        }),
      );
    } catch (err) {
      setError(
        formatFirestoreActionError(
          err,
          OperationType.UPDATE,
          `communityCircles/${selectedCircle.id}`,
          'Unable to archive circle.',
        ),
      );
    } finally {
      setMembershipBusy(false);
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = messageInput.trim();
    if (!trimmed || !selectedCircle || !isMemberOfSelected || sendingMessage) return;

    setError(null);
    setSendingMessage(true);
    setMessageInput('');

    const msgId = `cmsg_${crypto.randomUUID().replace(/-/g, '')}`;
    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'communityCircles', selectedCircle.id, 'messages', msgId), {
        circleId: selectedCircle.id,
        senderId: uid,
        senderName: displayName,
        body: trimmed.slice(0, 1200),
        kind: messageKind,
        createdAt: serverTimestamp(),
      });
      await runWithTokenRetry(() => batch.commit());
      setMessageKind('chat');
    } catch (err) {
      setMessageInput(trimmed);
      setError(
        formatFirestoreActionError(
          err,
          OperationType.CREATE,
          `communityCircles/${selectedCircle.id}/messages/${msgId}`,
          'Unable to post message.',
        ),
      );
    } finally {
      setSendingMessage(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-[calc(100vh-5rem)] bg-white py-14 px-6">
        <div className="max-w-6xl mx-auto grid lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 h-72 rounded-2xl bg-[#b7c6c2] border-2 border-black animate-pulse" />
          <div className="lg:col-span-7 h-72 rounded-2xl bg-[#ffe17c] border-2 border-black animate-pulse" />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[calc(100vh-5rem)] bg-white py-12 px-6">
      <div className="max-w-6xl mx-auto">
        {/* Header */}
        <div className="mb-8 flex flex-col md:flex-row md:items-end justify-between gap-4 border-b-2 border-black pb-6">
          <div>
            <p className="font-mono text-xs font-bold uppercase text-black/70 mb-2">
              Community Circles · Beyond Dating
            </p>
            <h1 className="font-display text-4xl font-extrabold tracking-tighter text-black">
              Play, Read &amp; Connect Over Shared Interests
            </h1>
            <p className="text-sm font-medium text-black/75 mt-2 max-w-2xl">
              Join or start local and online circles to play sports or board games, swap books in mutual reading groups, or meet people for relaxed conversation.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setShowCreate((prev) => !prev)}
            className="nb-btn-primary inline-flex items-center gap-2 px-5 py-3 text-sm font-bold cursor-pointer whitespace-nowrap shrink-0"
          >
            {showCreate ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
            <span>{showCreate ? 'Close Form' : 'Start a Circle'}</span>
          </button>
        </div>

        {error && (
          <div className="mb-6 p-4 rounded-xl bg-white border-2 border-black nb-shadow-sm text-xs font-bold text-[#B91C1C]">
            {error}
          </div>
        )}

        {/* Create Circle Form */}
        {showCreate && (
          <form
            onSubmit={handleCreateCircle}
            className="mb-8 bg-[#ffe17c] border-2 border-black nb-shadow-lg rounded-2xl p-6 sm:p-8"
          >
            <h2 className="font-display text-2xl font-extrabold tracking-tight text-black mb-1">
              Start a Community Circle
            </h2>
            <p className="text-sm font-medium text-black/80 mb-6">
              Real members can discover your circle, join with one click, and coordinate meetups or games in the group chat.
            </p>

            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-4">
              <div className="sm:col-span-2">
                <label htmlFor="cir-title" className="block text-xs font-bold text-black mb-1.5">
                  Circle Title
                </label>
                <input
                  id="cir-title"
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., Sunday Tennis & Coffee, Sci-Fi Book Club, Catan Night"
                  required
                  maxLength={80}
                  className="w-full px-3.5 py-2.5 text-sm font-medium bg-white border-2 border-black rounded-xl focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="cir-cat" className="block text-xs font-bold text-black mb-1.5">
                  Interest Category
                </label>
                <select
                  id="cir-cat"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as CommunityCategory)}
                  className="w-full px-3.5 py-2.5 text-sm font-bold bg-white border-2 border-black rounded-xl focus:outline-none"
                >
                  {CATEGORY_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="cir-format" className="block text-xs font-bold text-black mb-1.5">
                  Format
                </label>
                <select
                  id="cir-format"
                  value={activityFormat}
                  onChange={(e) => setActivityFormat(e.target.value as CommunityFormat)}
                  className="w-full px-3.5 py-2.5 text-sm font-bold bg-white border-2 border-black rounded-xl focus:outline-none"
                >
                  <option value="play">Play Together (Sports / Games)</option>
                  <option value="meetup">In-Person Meetup</option>
                  <option value="discussion">Discussion &amp; Reading</option>
                </select>
              </div>

              <div>
                <label htmlFor="cir-city" className="block text-xs font-bold text-black mb-1.5">
                  City or Location
                </label>
                <input
                  id="cir-city"
                  type="text"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="San Francisco or Online"
                  required
                  maxLength={80}
                  className="w-full px-3.5 py-2.5 text-sm font-medium bg-white border-2 border-black rounded-xl focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="cir-sched" className="block text-xs font-bold text-black mb-1.5">
                  Schedule (Optional)
                </label>
                <input
                  id="cir-sched"
                  type="text"
                  value={scheduleNote}
                  onChange={(e) => setScheduleNote(e.target.value)}
                  placeholder="e.g., Saturdays 10 AM · Flexible"
                  maxLength={120}
                  className="w-full px-3.5 py-2.5 text-sm font-medium bg-white border-2 border-black rounded-xl focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="cir-desc" className="block text-xs font-bold text-black mb-1.5">
                  What You&apos;ll Do Together
                </label>
                <input
                  id="cir-desc"
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Share skill level, current book, game rules, or what vibe you're looking for..."
                  required
                  maxLength={600}
                  className="w-full px-3.5 py-2.5 text-sm font-medium bg-white border-2 border-black rounded-xl focus:outline-none"
                />
              </div>
            </div>

            <div className="flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="nb-btn-secondary px-5 py-2.5 text-xs font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={creating}
                className="nb-btn-primary px-6 py-2.5 text-xs font-bold cursor-pointer"
              >
                {creating ? 'Publishing Circle...' : 'Publish Circle'}
              </button>
            </div>
          </form>
        )}

        {/* Filter & Search Toolbar */}
        <div className="mb-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveCategory('all')}
              className={`px-3.5 py-2 text-xs font-bold rounded-xl border-2 border-black cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                activeCategory === 'all' ? 'bg-black text-[#ffe17c]' : 'bg-white text-black hover:bg-[#ffe17c]'
              }`}
            >
              All Circles ({circles.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveCategory('joined')}
              className={`px-3.5 py-2 text-xs font-bold rounded-xl border-2 border-black cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                activeCategory === 'joined' ? 'bg-black text-[#ffe17c]' : 'bg-white text-black hover:bg-[#ffe17c]'
              }`}
            >
              Joined ({joinedCircleIds.size})
            </button>
            {CATEGORY_OPTIONS.map((opt) => {
              const Icon = opt.icon;
              const active = activeCategory === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setActiveCategory(opt.id)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-xl border-2 border-black cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                    active ? 'bg-black text-[#ffe17c]' : 'bg-white text-black hover:bg-[#ffe17c]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>

          <div className="relative w-full lg:w-72">
            <Search className="w-4 h-4 text-black/60 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search sport, book, game, city..."
              className="w-full pl-9 pr-3.5 py-2 text-xs font-medium bg-white border-2 border-black rounded-xl focus:outline-none"
            />
          </div>
        </div>

        {/* Main 2-Column Workspace */}
        {circles.length === 0 ? (
          <div className="bg-[#ffe17c] border-2 border-black nb-shadow-lg rounded-2xl p-10 text-center max-w-2xl mx-auto">
            <div className="w-12 h-12 bg-black text-[#ffe17c] border-2 border-black rounded-xl flex items-center justify-center mx-auto mb-4">
              <Compass className="w-6 h-6" />
            </div>
            <h2 className="font-display text-2xl font-extrabold tracking-tight text-black mb-2">
              Be the first to open a Community Circle
            </h2>
            <p className="text-sm font-medium text-black/80 mb-6">
              Start a circle for weekend pickup sports, a mutual reading exchange, chess or board games, or casual coffee meetups. Other verified Resonance members can join and chat right away.
            </p>
            <button
              type="button"
              onClick={() => setShowCreate(true)}
              className="nb-btn-primary inline-flex items-center gap-2 px-6 py-3 text-sm font-bold cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Start the First Circle</span>
            </button>
          </div>
        ) : (
          <div className="grid lg:grid-cols-12 gap-6 items-start">
            {/* Left Column: Circle Directory */}
            <div className="lg:col-span-5 space-y-3">
              {filteredCircles.length === 0 ? (
                <div className="bg-[#b7c6c2] border-2 border-black rounded-2xl p-6 text-center">
                  <p className="text-sm font-bold text-black mb-2">No circles match that filter yet.</p>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveCategory('all');
                      setSearchTerm('');
                    }}
                    className="nb-btn-secondary px-4 py-2 text-xs font-bold cursor-pointer"
                  >
                    Reset Filters
                  </button>
                </div>
              ) : (
                filteredCircles.map((circle) => {
                  const selected = circle.id === selectedCircle?.id;
                  const joined = joinedCircleIds.has(circle.id);
                  return (
                    <button
                      key={circle.id}
                      type="button"
                      onClick={() => setSelectedCircleId(circle.id)}
                      className={`w-full text-left p-5 rounded-2xl border-2 border-black transition-all cursor-pointer ${
                        selected
                          ? 'bg-[#ffe17c] nb-shadow-lg'
                          : 'bg-white nb-shadow-sm hover:bg-[#b7c6c2]/30'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs font-mono font-bold text-black/70 mb-2 tabular-nums">
                        <span>
                          {CATEGORY_LABELS[circle.category]} · {FORMAT_LABELS[circle.activityFormat]}
                        </span>
                        <span>{joined ? 'Joined' : `${circle.memberCount} members`}</span>
                      </div>

                      <h3 className="font-display text-lg font-extrabold tracking-tight text-black mb-1.5">
                        {circle.title}
                      </h3>

                      <p className="text-xs font-medium text-black/80 line-clamp-2 mb-3">
                        {circle.description}
                      </p>

                      <div className="flex items-center justify-between gap-3 text-xs font-bold text-black/75 tabular-nums">
                        <span className="inline-flex items-center gap-1 truncate">
                          <MapPin className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">{circle.city}</span>
                        </span>
                        <span className="shrink-0">
                          {circle.scheduleNote || 'Open schedule'}
                        </span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            {/* Right Column: Selected Circle Workspace */}
            <div className="lg:col-span-7">
              {selectedCircle ? (
                <div className="bg-white border-2 border-black nb-shadow-lg rounded-2xl overflow-hidden">
                  {/* Circle Header */}
                  <div className="p-6 bg-[#b7c6c2] border-b-2 border-black">
                    <div className="flex flex-wrap items-center justify-between gap-3 mb-2">
                      <p className="font-mono text-xs font-bold text-black/80 tabular-nums">
                        {CATEGORY_LABELS[selectedCircle.category]} ·{' '}
                        {FORMAT_LABELS[selectedCircle.activityFormat]} ·{' '}
                        {selectedCircle.city} ·{' '}
                        {selectedCircle.memberCount}{' '}
                        {selectedCircle.memberCount === 1 ? 'member' : 'members'}
                      </p>
                      {selectedCircle.scheduleNote && (
                        <span className="font-mono text-xs font-bold text-black/80">
                          {selectedCircle.scheduleNote}
                        </span>
                      )}
                    </div>

                    <h2 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-black mb-2">
                      {selectedCircle.title}
                    </h2>
                    <p className="text-sm font-medium text-black/85 leading-relaxed mb-5">
                      {selectedCircle.description}
                    </p>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t-2 border-black">
                      <span className="text-xs font-bold text-black/80">
                        Started by {selectedCircle.creatorName}
                      </span>

                      <div className="flex flex-wrap items-center gap-2.5">
                        {selectedCircle.creatorId === uid && (
                          <button
                            type="button"
                            onClick={handleArchiveCircle}
                            disabled={membershipBusy}
                            className="nb-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold cursor-pointer"
                          >
                            <Archive className="w-3.5 h-3.5" />
                            <span>Archive Circle</span>
                          </button>
                        )}

                        {isMemberOfSelected ? (
                          <button
                            type="button"
                            onClick={handleLeaveCircle}
                            disabled={membershipBusy}
                            className="nb-btn-secondary px-4 py-2 text-xs font-bold cursor-pointer"
                          >
                            {membershipBusy ? 'Updating...' : 'Leave Circle'}
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={handleJoinCircle}
                            disabled={membershipBusy}
                            className="nb-btn-primary px-5 py-2 text-xs font-bold cursor-pointer"
                          >
                            {membershipBusy ? 'Joining...' : 'Join Circle'}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Active Member Roster */}
                  <div className="px-6 py-4 bg-[#ffe17c] border-b-2 border-black">
                    <div className="flex items-center gap-2 text-xs font-mono font-bold uppercase text-black/80 mb-2.5">
                      <Users className="w-3.5 h-3.5" />
                      <span>Members in This Circle ({members.length})</span>
                    </div>
                    <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs font-bold text-black">
                      {members.map((m) => (
                        <span key={m.userId}>
                          {m.firstName} · {m.city}
                          {m.note ? ` (${m.note})` : ''}
                        </span>
                      ))}
                    </div>
                  </div>

                  {/* Group Chat & Play/Meetup Coordination */}
                  {isMemberOfSelected ? (
                    <div className="flex flex-col">
                      <div className="p-6 space-y-3.5 max-h-[380px] overflow-y-auto bg-white">
                        {messages.length === 0 ? (
                          <p className="text-sm font-medium text-black/65 py-6 text-center">
                            No messages yet. Say hello, share what you&apos;re reading or playing, or send a quick meetup ping below.
                          </p>
                        ) : (
                          messages.map((msg) => {
                            const mine = msg.senderId === uid;
                            const isPing = msg.kind === 'activity_ping';
                            return (
                              <div
                                key={msg.id}
                                className={`flex ${mine ? 'justify-end' : 'justify-start'}`}
                              >
                                <div
                                  className={`max-w-md rounded-xl px-4 py-3 text-sm border-2 border-black nb-shadow-sm ${
                                    isPing
                                      ? 'bg-[#171e19] text-[#ffe17c]'
                                      : mine
                                        ? 'bg-[#ffe17c] text-black'
                                        : 'bg-[#b7c6c2] text-black'
                                  }`}
                                >
                                  <p
                                    className={`font-mono text-[11px] font-bold mb-1 ${
                                      isPing ? 'text-[#ffe17c]/85' : 'text-black/75'
                                    }`}
                                  >
                                    {msg.senderName}
                                    {isPing ? ' · Activity / Play Ping' : ''}
                                  </p>
                                  <p className="font-medium whitespace-pre-wrap">{msg.body}</p>
                                </div>
                              </div>
                            );
                          })
                        )}
                        <div ref={chatEndRef} />
                      </div>

                      <form
                        onSubmit={handleSendMessage}
                        className="p-4 border-t-2 border-black bg-[#ffe17c] space-y-2.5"
                      >
                        <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
                          <span className="text-black/75">Post as:</span>
                          <button
                            type="button"
                            onClick={() => setMessageKind('chat')}
                            className={`px-3 py-1 rounded-lg border-2 border-black cursor-pointer ${
                              messageKind === 'chat' ? 'bg-black text-[#ffe17c]' : 'bg-white text-black'
                            }`}
                          >
                            Message
                          </button>
                          <button
                            type="button"
                            onClick={() => setMessageKind('activity_ping')}
                            className={`px-3 py-1 rounded-lg border-2 border-black cursor-pointer ${
                              messageKind === 'activity_ping'
                                ? 'bg-black text-[#ffe17c]'
                                : 'bg-white text-black'
                            }`}
                          >
                            Play / Meetup Ping
                          </button>
                        </div>

                        <div className="flex gap-2.5">
                          <input
                            type="text"
                            value={messageInput}
                            onChange={(e) => setMessageInput(e.target.value)}
                            maxLength={1200}
                            placeholder={
                              messageKind === 'activity_ping'
                                ? 'e.g., Playing tennis at 6 PM today — anyone want to join?'
                                : 'Share a thought, book pick, or say hello...'
                            }
                            className="flex-1 px-4 py-2.5 text-sm font-medium bg-white border-2 border-black rounded-xl focus:outline-none"
                          />
                          <button
                            type="submit"
                            disabled={sendingMessage || !messageInput.trim()}
                            className="nb-btn-primary inline-flex items-center gap-1.5 px-5 py-2.5 text-xs font-bold cursor-pointer whitespace-nowrap shrink-0"
                          >
                            <Send className="w-3.5 h-3.5" />
                            <span>{sendingMessage ? 'Posting...' : 'Post'}</span>
                          </button>
                        </div>
                      </form>
                    </div>
                  ) : (
                    <div className="p-8 bg-white text-center space-y-4">
                      <p className="text-sm font-medium text-black/80 max-w-md mx-auto">
                        Join <strong>{selectedCircle.title}</strong> to view the group conversation, see meetup pings, and coordinate games, reading sessions, or hangouts.
                      </p>

                      <div className="max-w-md mx-auto flex flex-col sm:flex-row gap-2.5">
                        <input
                          type="text"
                          value={joinNote}
                          onChange={(e) => setJoinNote(e.target.value)}
                          maxLength={160}
                          placeholder="Optional intro note (e.g., Reading sci-fi · free Sundays)"
                          className="flex-1 px-3.5 py-2.5 text-xs font-medium bg-white border-2 border-black rounded-xl focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={handleJoinCircle}
                          disabled={membershipBusy}
                          className="nb-btn-primary px-5 py-2.5 text-xs font-bold cursor-pointer whitespace-nowrap shrink-0"
                        >
                          {membershipBusy ? 'Joining...' : 'Join & Open Chat'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="bg-[#b7c6c2] border-2 border-black rounded-2xl p-8 text-center">
                  <p className="text-sm font-bold text-black">
                    Select a circle on the left to view members and join the conversation.
                  </p>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
