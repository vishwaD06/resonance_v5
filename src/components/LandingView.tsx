import React, { useState } from 'react';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { motion } from 'motion/react';
import {
  ArrowRight,
  CalendarCheck,
  Check,
  CheckCircle2,
  HeartHandshake,
  Lock,
  MessageSquare,
  ShieldCheck,
  Sparkles,
  Star,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { db } from '../lib/firebase';
import { handleFirestoreError, OperationType } from '../lib/firestoreError';

interface LandingViewProps {
  onGetStarted: () => void;
}

const EASE_SNAPPY = [0.175, 0.885, 0.32, 1.275] as const;

const COHORT_CITIES = [
  'SAN FRANCISCO',
  'NEW YORK',
  'BROOKLYN',
  'AUSTIN',
  'SEATTLE',
  'LONDON',
  'TORONTO',
];

const FEATURES = [
  {
    icon: MessageSquare,
    title: 'Conversational AI Interview',
    body: 'Skip flat bio checkboxes. Resonance conducts a multi-turn interview that distills your values, humor, and emotional cadence.',
  },
  {
    icon: ShieldCheck,
    title: 'Hard Filter Isolation',
    body: 'Explicit boundaries—age range, distance, intent, and dealbreakers—filter candidates deterministically before AI scoring.',
  },
  {
    icon: Sparkles,
    title: 'Vector + LLM Re-Ranking',
    body: 'Semantic trait vectors surface high-affinity candidates, then Groq Llama 3.3 re-ranking explains exactly why you match.',
  },
  {
    icon: Lock,
    title: 'Email Verification Gate',
    body: 'Every member verifies their inbox before entering the onboarding flow or matching pool—eliminating throwaway accounts.',
  },
  {
    icon: Users,
    title: 'Shared-Interest Community',
    body: 'Connect beyond dating in real member-led circles for sports, mutual reading, board games, and candid local meetups.',
  },
  {
    icon: CalendarCheck,
    title: 'Date Concierge Logistics',
    body: 'Mutual acceptance unlocks private chat and concierge coordination for neighborhood, atmosphere, and table timing.',
  },
];

const TESTIMONIALS = [
  {
    quote:
      'After three minutes talking with Resonance, the profile summary felt more accurate than anything I had spent hours writing on swipe apps.',
    author: 'Elena R.',
    role: 'Architect · San Francisco',
  },
  {
    quote:
      'Getting one thoughtful introduction instead of fifty noisy chats changed how I date. We met Thursday via the Date Concierge.',
    author: 'Marcus T.',
    role: 'Product Lead · New York',
  },
  {
    quote:
      'Knowing every member verified their email and went through a real interview made showing up feel calm, intentional, and safe.',
    author: 'Priya K.',
    role: 'Editor · Brooklyn',
  },
];

export function LandingView({ onGetStarted }: LandingViewProps) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [city, setCity] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const handleWaitlistSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const trimmedName = name.trim();
    const trimmedEmail = email.trim();
    const trimmedCity = city.trim();

    if (!trimmedName || !trimmedEmail.includes('@') || !trimmedCity) {
      setFormError('Please enter your first name, a valid email address, and your city.');
      return;
    }

    setSubmitting(true);
    const entryId = `wl_${crypto.randomUUID().replace(/-/g, '')}`;
    try {
      await setDoc(doc(db, 'waitlist', entryId), {
        name: trimmedName.slice(0, 80),
        email: trimmedEmail.slice(0, 254),
        city: trimmedCity.slice(0, 80),
        createdAt: serverTimestamp(),
      });
      setSubmitted(true);
      setName('');
      setEmail('');
      setCity('');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `waitlist/${entryId}`);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="bg-[#ffe17c] text-black">
      {/* 1. Hero Section */}
      <section className="nb-dot-bg border-b-2 border-black">
        <div className="max-w-7xl mx-auto px-6 py-16 lg:py-24 grid lg:grid-cols-12 gap-12 items-center">
          {/* Left Column */}
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, ease: EASE_SNAPPY }}
            className="lg:col-span-6 space-y-7"
          >
            <h1 className="font-display text-5xl sm:text-6xl xl:text-7xl font-extrabold tracking-tighter leading-[0.94] text-black">
              Meet People With <span className="nb-stroke-word">Resonance.</span>
            </h1>

            <div className="flex flex-wrap items-center gap-5 pt-2">
              <button
                type="button"
                onClick={onGetStarted}
                className="nb-btn-primary inline-flex items-center gap-2.5 px-8 py-4 text-base font-bold cursor-pointer whitespace-nowrap shrink-0"
              >
                <span>Start Free Trial</span>
                <ArrowRight className="w-5 h-5" />
              </button>

              <a
                href="#how-it-works"
                className="nb-btn-secondary inline-flex items-center gap-2 px-6 py-4 text-base font-bold cursor-pointer whitespace-nowrap shrink-0"
              >
                <span>See How It Works</span>
              </a>
            </div>
          </motion.div>

          {/* Right Column: Neo-Brutalist Browser Mockup Dashboard */}
          <motion.div
            initial={{ opacity: 0, y: 22 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, delay: 0.1, ease: EASE_SNAPPY }}
            className="lg:col-span-6"
          >
            <div className="bg-white border-2 border-black rounded-2xl nb-shadow-xl overflow-hidden">
              {/* Browser Header Bar */}
              <div className="bg-black px-4 py-3 flex items-center justify-between border-b-2 border-black">
                <div className="flex items-center gap-2">
                  <span className="w-3 h-3 rounded-full bg-[#ff5f57]" />
                  <span className="w-3 h-3 rounded-full bg-[#febc2e]" />
                  <span className="w-3 h-3 rounded-full bg-[#28c840]" />
                </div>
                <span className="font-mono text-xs text-[#b7c6c2]">
                  app.resonance.ai / match-engine
                </span>
                <span className="w-8" />
              </div>

              {/* Dashboard Content Grid */}
              <div className="p-5 sm:p-6 space-y-4 bg-white">
                <div className="grid grid-cols-2 gap-4">
                  <div className="bg-[#b7c6c2] border-2 border-black rounded-xl p-4">
                    <p className="font-mono text-[11px] font-bold uppercase text-black/80 mb-1">
                      Curated Pool Signal
                    </p>
                    <p className="font-display text-3xl font-extrabold tracking-tight text-black tabular-nums">
                      94.2%
                    </p>
                    <p className="text-xs font-bold text-black/80 mt-1">
                      Mutual conversation rate
                    </p>
                  </div>

                  <div className="bg-[#171e19] border-2 border-black rounded-xl p-4 text-white">
                    <p className="font-mono text-[11px] font-bold uppercase text-[#b7c6c2] mb-1">
                      Active Match
                    </p>
                    <p className="font-display text-3xl font-extrabold tracking-tight text-[#ffe17c] tabular-nums">
                      1 : 1
                    </p>
                    <p className="text-xs font-medium text-[#b7c6c2] mt-1">
                      Zero swipe fatigue
                    </p>
                  </div>
                </div>

                {/* Compatibility Signal Bars */}
                <div className="bg-white border-2 border-black rounded-xl p-4">
                  <div className="flex items-center justify-between mb-3">
                    <span className="font-display text-sm font-extrabold text-black">
                      Semantic Trait Alignment · Clara, 30
                    </span>
                    <span className="font-mono text-xs font-bold bg-[#ffe17c] border-2 border-black px-2 py-0.5 rounded-md tabular-nums">
                      VERIFIED
                    </span>
                  </div>

                  <div className="grid grid-cols-6 gap-2 items-end h-20 pt-2">
                    {[62, 85, 74, 96, 88, 92].map((height, idx) => (
                      <div key={idx} className="flex flex-col items-center gap-1 h-full justify-end">
                        <div
                          style={{ height: `${height}%` }}
                          className={`w-full border-2 border-black rounded-t-md ${
                            idx % 2 === 0 ? 'bg-[#b7c6c2]' : 'bg-[#ffe17c]'
                          }`}
                        />
                      </div>
                    ))}
                  </div>
                </div>

                {/* Sage Accent Rationale Strip */}
                <div className="bg-[#b7c6c2] border-2 border-black rounded-xl p-4 flex items-center justify-between gap-4">
                  <div>
                    <p className="text-xs font-bold text-black">
                      “Shared candor, calm conflict style &amp; Sunday studio rhythm.”
                    </p>
                    <p className="font-mono text-[11px] text-black/75 mt-0.5">
                      Concierge Table · Thursday 7:30 PM
                    </p>
                  </div>
                  <span className="px-3 py-1.5 bg-black text-[#ffe17c] font-bold text-xs rounded-lg whitespace-nowrap shrink-0">
                    Mutual Yes
                  </span>
                </div>
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      {/* 2. Social Proof Marquee */}
      <section className="bg-[#171e19] border-b-2 border-black py-6 overflow-hidden">
        <div className="flex w-max">
          <motion.div
            animate={{ x: ['0%', '-50%'] }}
            transition={{ duration: 24, repeat: Infinity, ease: 'linear' }}
            className="flex items-center gap-14 pr-14 whitespace-nowrap"
          >
            {[...COHORT_CITIES, ...COHORT_CITIES].map((cityName, idx) => (
              <span
                key={`${cityName}-${idx}`}
                className="font-display text-2xl sm:text-3xl font-extrabold tracking-tighter text-[#b7c6c2] opacity-50"
              >
                {cityName}
              </span>
            ))}
          </motion.div>
        </div>
      </section>

      {/* 3. Problem vs Solution */}
      <section className="bg-white border-b-2 border-black py-20 px-6">
        <div className="max-w-7xl mx-auto">
          <div className="max-w-2xl mb-12">
            <p className="font-mono text-xs font-bold uppercase tracking-wider text-black/70 mb-2">
              Why Swipe Apps Fail
            </p>
            <h2 className="font-display text-4xl sm:text-5xl font-extrabold tracking-tighter text-black">
              Signal over infinite noise.
            </h2>
          </div>

          <div className="grid md:grid-cols-2 gap-8 items-stretch">
            {/* Card A: Problem */}
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.25 }}
              transition={{ duration: 0.4, ease: EASE_SNAPPY }}
              className="bg-[#f4f4f5] border-2 border-dashed border-zinc-400 opacity-70 rounded-3xl p-8 flex flex-col justify-between"
            >
              <div>
                <p className="font-mono text-xs font-bold uppercase text-zinc-600 mb-2">
                  The Old Way
                </p>
                <h3 className="font-display text-3xl font-extrabold tracking-tight text-black mb-6">
                  Endless Swiping &amp; Ghosting
                </h3>
                <ul className="space-y-4 text-base font-bold text-black/80">
                  {[
                    'Hours spent judging 6-photo grids and cliché prompts',
                    'Shallow keyword filters that miss communication chemistry',
                    'Dozens of half-hearted chats that fizzle in 48 hours',
                    'Unverified throwaway accounts and constant burnout',
                  ].map((line, i) => (
                    <li key={i} className="flex items-start gap-3">
                      <span className="w-6 h-6 rounded-md bg-white border-2 border-zinc-500 flex items-center justify-center shrink-0 mt-0.5">
                        <X className="w-4 h-4 text-black" />
                      </span>
                      <span>{line}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </motion.div>

            {/* Card B: Solution */}
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.25 }}
              transition={{ duration: 0.4, delay: 0.08, ease: EASE_SNAPPY }}
              className="bg-[#ffe17c] border-2 border-black nb-shadow-lg rounded-3xl p-8 flex flex-col justify-between"
            >
              <div>
                <p className="font-mono text-xs font-bold uppercase text-black mb-2">
                  The Resonance Way
                </p>
                <h3 className="font-display text-3xl font-extrabold tracking-tight text-black mb-6">
                  One Curated Match With Rationale
                </h3>
                <ul className="space-y-4 text-base font-bold text-black">
                  {[
                    'Conversational AI interview captures your real values & voice',
                    'Hard preference filters paired with semantic vector matching',
                    'One high-conviction introduction with a clear "Why You Matched"',
                    'Email-verified members, private chat & Date Concierge logistics',
                  ].map((line, i) => (
                    <li key={i} className="flex items-start gap-3">
                      <span className="w-6 h-6 rounded-md bg-black text-[#ffe17c] border-2 border-black flex items-center justify-center shrink-0 mt-0.5">
                        <Check className="w-4 h-4" />
                      </span>
                      <span>{line}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </motion.div>
          </div>
        </div>
      </section>

      {/* 4. Feature Grid */}
      <section id="features" className="nb-dot-bg border-b-2 border-black py-20 px-6">
        <div className="max-w-7xl mx-auto">
          <div className="max-w-2xl mb-12">
            <p className="font-mono text-xs font-bold uppercase tracking-wider text-black mb-2">
              Platform Architecture
            </p>
            <h2 className="font-display text-4xl sm:text-5xl font-extrabold tracking-tighter text-black">
              Built end-to-end for real compatibility.
            </h2>
          </div>

          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
            {FEATURES.map((feat, idx) => {
              const Icon = feat.icon;
              return (
                <motion.div
                  key={feat.title}
                  initial={{ opacity: 0, y: 18 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.2 }}
                  transition={{ duration: 0.35, delay: idx * 0.05, ease: EASE_SNAPPY }}
                  className="group bg-white border-2 border-black nb-shadow-sm rounded-2xl p-7 transition-transform duration-200 hover:-translate-y-1"
                >
                  <div className="w-16 h-16 bg-[#b7c6c2] group-hover:bg-[#ffe17c] border-2 border-black rounded-xl flex items-center justify-center mb-5 transition-colors duration-200">
                    <Icon className="w-7 h-7 text-black" />
                  </div>
                  <h3 className="font-display text-2xl font-extrabold tracking-tight text-black mb-2.5">
                    {feat.title}
                  </h3>
                  <p className="text-sm font-medium text-black/80 leading-relaxed">
                    {feat.body}
                  </p>
                </motion.div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 5. How It Works (Dark Mode #171e19) */}
      <section id="how-it-works" className="bg-[#171e19] text-white border-b-2 border-black py-24 px-6">
        <div className="max-w-7xl mx-auto">
          <div className="text-center max-w-2xl mx-auto mb-16">
            <p className="font-mono text-xs font-bold uppercase tracking-wider text-[#b7c6c2] mb-2">
              3-Step Flow
            </p>
            <h2 className="font-display text-4xl sm:text-5xl font-extrabold tracking-tighter text-white">
              How Resonance works.
            </h2>
          </div>

          <div className="relative grid md:grid-cols-3 gap-10 items-start">
            {/* Horizontal connecting line */}
            <div
              aria-hidden="true"
              className="hidden md:block absolute top-12 left-[16%] right-[16%] h-1 bg-[#272727]"
            />

            {[
              {
                num: '01',
                title: 'Talk With Resonance',
                body: 'Verify your email and complete a candid 1–2 question AI interview. Resonance extracts your values and builds your semantic profile vector.',
                circleClass: 'border-[#b7c6c2] text-[#b7c6c2] shadow-[0_0_0_4px_rgba(183,198,194,0.22)]',
              },
              {
                num: '02',
                title: 'One Curated Match',
                body: 'Explicit dealbreakers filter first; vector cosine similarity and LLM re-ranking surface one match with a written rationale.',
                circleClass: 'border-[#ffe17c] text-[#ffe17c] shadow-[0_0_0_4px_rgba(255,225,124,0.25)]',
              },
              {
                num: '03',
                title: 'Connect & Meet',
                body: 'Mutual acceptance unlocks private in-app chat, email handoff notes, and our Date Concierge to lock in a real table.',
                circleClass: 'border-white text-white shadow-[0_0_0_4px_rgba(255,255,255,0.22)]',
              },
            ].map((step, idx) => (
              <motion.div
                key={step.num}
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.3 }}
                transition={{ duration: 0.4, delay: idx * 0.1, ease: EASE_SNAPPY }}
                className="relative z-10 flex flex-col items-center text-center"
              >
                <div
                  className={`w-24 h-24 rounded-full bg-[#171e19] border-4 flex items-center justify-center font-display text-3xl font-extrabold mb-6 ${step.circleClass}`}
                >
                  {step.num}
                </div>
                <h3 className="font-display text-2xl font-extrabold tracking-tight text-white mb-3">
                  {step.title}
                </h3>
                <p className="text-sm font-medium text-[#b7c6c2] leading-relaxed max-w-xs">
                  {step.body}
                </p>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* 6. Use Case Personas */}
      <section id="personas" className="bg-white border-b-2 border-black py-20 px-6">
        <div className="max-w-7xl mx-auto">
          <div className="max-w-2xl mb-12">
            <p className="font-mono text-xs font-bold uppercase tracking-wider text-black/70 mb-2">
              Who It Is Built For
            </p>
            <h2 className="font-display text-4xl sm:text-5xl font-extrabold tracking-tighter text-black">
              Crafted for intentional humans.
            </h2>
          </div>

          <div className="grid md:grid-cols-3 gap-6 items-stretch">
            {/* Card 1: Sage */}
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.25 }}
              transition={{ duration: 0.35, ease: EASE_SNAPPY }}
              className="bg-[#b7c6c2] border-2 border-black rounded-3xl p-8 flex flex-col justify-between"
            >
              <div>
                <span className="inline-block px-3.5 py-1 bg-white border-2 border-black rounded-full text-xs font-bold text-black mb-6">
                  INTENTIONAL SINGLES
                </span>
                <h3 className="font-display text-2xl font-extrabold text-black mb-3">
                  Tired of Swipe Burnout
                </h3>
                <p className="text-sm font-medium text-black/85 leading-relaxed">
                  Replace dopamine slot machines with a reflective interview that respects your
                  boundaries and pairs you on shared depth.
                </p>
              </div>
              <p className="mt-8 font-mono text-xs font-bold text-black">
                1 MATCH AT A TIME
              </p>
            </motion.div>

            {/* Card 2: Yellow with 8px hard shadow */}
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.25 }}
              transition={{ duration: 0.35, delay: 0.08, ease: EASE_SNAPPY }}
              className="bg-[#ffe17c] border-2 border-black nb-shadow-lg rounded-3xl p-8 flex flex-col justify-between"
            >
              <div>
                <span className="inline-block px-3.5 py-1 bg-white border-2 border-black rounded-full text-xs font-bold text-black mb-6">
                  BUSY BUILDERS
                </span>
                <h3 className="font-display text-2xl font-extrabold text-black mb-3">
                  Zero Scheduling Friction
                </h3>
                <p className="text-sm font-medium text-black/85 leading-relaxed">
                  Hand off neighborhood and availability once mutual acceptance hits. Our Date
                  Concierge proposes a vetted venue and time slot.
                </p>
              </div>
              <p className="mt-8 font-mono text-xs font-bold text-black">
                CONCIERGE ASSISTED
              </p>
            </motion.div>

            {/* Card 3: Dark Gray with white text */}
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.25 }}
              transition={{ duration: 0.35, delay: 0.16, ease: EASE_SNAPPY }}
              className="bg-[#272727] text-white border-2 border-black rounded-3xl p-8 flex flex-col justify-between"
            >
              <div>
                <span className="inline-block px-3.5 py-1 bg-white border-2 border-black rounded-full text-xs font-bold text-black mb-6">
                  MATCHMAKER OPS
                </span>
                <h3 className="font-display text-2xl font-extrabold text-white mb-3">
                  Moderated &amp; High Trust
                </h3>
                <p className="text-sm font-medium text-white/85 leading-relaxed">
                  Admin tooling manages real member moderation, verified profile activation, concierge
                  proposals, and post-date feedback calibration.
                </p>
              </div>
              <p className="mt-8 font-mono text-xs font-bold text-[#ffe17c]">
                VERIFIED COMMUNITY
              </p>
            </motion.div>
          </div>
        </div>
      </section>

      {/* 7. Testimonials (#b7c6c2 Sage) */}
      <section className="bg-[#b7c6c2] border-b-2 border-black py-20 px-6">
        <div className="max-w-7xl mx-auto">
          <div className="max-w-2xl mb-12">
            <p className="font-mono text-xs font-bold uppercase tracking-wider text-black mb-2">
              Member Stories
            </p>
            <h2 className="font-display text-4xl sm:text-5xl font-extrabold tracking-tighter text-black">
              Real introductions, zero games.
            </h2>
          </div>

          <div className="grid md:grid-cols-3 gap-6">
            {TESTIMONIALS.map((item, idx) => (
              <motion.div
                key={item.author}
                initial={{ opacity: 0, y: 16 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.25 }}
                transition={{ duration: 0.35, delay: idx * 0.08, ease: EASE_SNAPPY }}
                className="bg-white border-2 border-black nb-shadow-sm rounded-tr-3xl rounded-bl-3xl rounded-tl-[2px] rounded-br-[2px] p-7 flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center gap-1 mb-4" aria-label="5 out of 5 stars">
                    {[0, 1, 2, 3, 4].map((s) => (
                      <Star
                        key={s}
                        className="w-4 h-4 text-[#ffbc2e] fill-[#ffbc2e]"
                      />
                    ))}
                  </div>
                  <p className="text-sm font-medium text-black leading-relaxed mb-6">
                    “{item.quote}”
                  </p>
                </div>
                <div className="pt-4 border-t-2 border-black/10">
                  <p className="font-display text-base font-extrabold text-black">
                    {item.author}
                  </p>
                  <p className="text-xs font-bold text-black/65">{item.role}</p>
                </div>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* 8. Final CTA + Waitlist Capture */}
      <section id="waitlist" className="nb-dot-bg border-b-2 border-black py-24 px-6">
        <div className="max-w-3xl mx-auto text-center">
          <h2 className="font-display text-4xl sm:text-6xl font-extrabold tracking-tighter text-black mb-5">
            Stop swiping. Start talking.
          </h2>
          <p className="text-base sm:text-lg font-medium text-black/85 mb-8">
            Begin your verified application right now, or drop your city below to join our next
            regional cohort.
          </p>

          <div className="mb-12 flex justify-center">
            <button
              type="button"
              onClick={onGetStarted}
              className="nb-btn-primary inline-flex items-center gap-2.5 px-8 py-4 text-base font-bold cursor-pointer"
            >
              <span>Start Free Trial &amp; Verify Email</span>
              <ArrowRight className="w-5 h-5" />
            </button>
          </div>

          {submitted ? (
            <div className="bg-white border-2 border-black nb-shadow-sm rounded-2xl p-6 text-left flex items-start gap-3">
              <CheckCircle2 className="w-6 h-6 text-[#1E6B4B] shrink-0 mt-0.5" />
              <div>
                <p className="font-display text-lg font-extrabold text-black">
                  You are on the Resonance waitlist.
                </p>
                <p className="text-sm font-medium text-black/75 mt-1">
                  Want immediate access? Click Start Free Trial above to verify your email and talk
                  with Resonance now.
                </p>
              </div>
            </div>
          ) : (
            <form
              onSubmit={handleWaitlistSubmit}
              className="bg-white border-2 border-black nb-shadow-lg rounded-2xl p-6 text-left grid sm:grid-cols-3 gap-4"
            >
              <div>
                <label htmlFor="wl-name" className="block text-xs font-bold text-black mb-1.5">
                  First Name
                </label>
                <input
                  id="wl-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Elena"
                  className="w-full px-3.5 py-2.5 text-sm font-medium bg-white border-2 border-black rounded-xl focus:outline-none focus:bg-[#ffe17c]/30"
                />
              </div>
              <div>
                <label htmlFor="wl-email" className="block text-xs font-bold text-black mb-1.5">
                  Email Address
                </label>
                <input
                  id="wl-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="elena@example.com"
                  className="w-full px-3.5 py-2.5 text-sm font-medium bg-white border-2 border-black rounded-xl focus:outline-none focus:bg-[#ffe17c]/30"
                />
              </div>
              <div>
                <label htmlFor="wl-city" className="block text-xs font-bold text-black mb-1.5">
                  City
                </label>
                <input
                  id="wl-city"
                  type="text"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="San Francisco"
                  className="w-full px-3.5 py-2.5 text-sm font-medium bg-white border-2 border-black rounded-xl focus:outline-none focus:bg-[#ffe17c]/30"
                />
              </div>

              {formError && (
                <p className="sm:col-span-3 text-xs font-bold text-[#B91C1C]">{formError}</p>
              )}

              <div className="sm:col-span-3 flex flex-wrap items-center justify-between gap-4 pt-1">
                <span className="text-xs font-bold text-black/70">
                  18+ only · Verified membership · Encrypted conversations
                </span>
                <button
                  type="submit"
                  disabled={submitting}
                  className="nb-btn-yellow px-6 py-2.5 text-sm font-bold cursor-pointer disabled:opacity-60"
                >
                  {submitting ? 'Submitting...' : 'Join Waitlist'}
                </button>
              </div>
            </form>
          )}
        </div>
      </section>

      {/* 9. 4-Column Charcoal Footer (#171e19) */}
      <footer className="bg-[#171e19] text-white py-16 px-6">
        <div className="max-w-7xl mx-auto grid sm:grid-cols-2 lg:grid-cols-4 gap-10 pb-12 border-b-2 border-[#272727]">
          <div>
            <div className="inline-flex items-center gap-3 mb-4">
              <span className="w-10 h-10 bg-[#ffe17c] border-2 border-black rounded-lg flex items-center justify-center">
                <Zap className="w-5 h-5 text-black fill-black" />
              </span>
              <span className="font-display text-2xl font-extrabold tracking-tighter text-white">
                Resonance
              </span>
            </div>
            <p className="text-sm font-medium text-[#b7c6c2] leading-relaxed">
              AI-native matchmaking and interest-based community circles for real conversations and intentional meetups.
            </p>
          </div>

          <div>
            <p className="font-display text-base font-extrabold text-white mb-4">Product</p>
            <ul className="space-y-2.5 text-sm font-medium text-[#b7c6c2]">
              <li><a href="#features" className="hover:text-[#ffe17c]">AI Interview</a></li>
              <li><a href="#how-it-works" className="hover:text-[#ffe17c]">Compatibility Engine</a></li>
              <li><a href="#features" className="hover:text-[#ffe17c]">Community Circles</a></li>
            </ul>
          </div>

          <div>
            <p className="font-display text-base font-extrabold text-white mb-4">Trust &amp; Safety</p>
            <ul className="space-y-2.5 text-sm font-medium text-[#b7c6c2]">
              <li>Email Verification Gate</li>
              <li>Revocable Device Sessions</li>
              <li>Non-PII Match Profiles</li>
            </ul>
          </div>

          <div>
            <p className="font-display text-base font-extrabold text-white mb-4">Connect</p>
            <div className="flex items-center gap-3">
              {[
                { label: 'W', icon: HeartHandshake, href: '#waitlist' },
                { label: 'M', icon: MessageSquare, href: '#how-it-works' },
                { label: 'S', icon: ShieldCheck, href: '#features' },
              ].map((soc, idx) => {
                const Icon = soc.icon;
                return (
                  <a
                    key={idx}
                    href={soc.href}
                    aria-label={soc.label}
                    className="w-10 h-10 bg-[#272727] border-2 border-zinc-500 rounded-lg flex items-center justify-center text-white hover:bg-[#ffe17c] hover:text-black hover:border-black transition-colors"
                  >
                    <Icon className="w-4 h-4" />
                  </a>
                );
              })}
            </div>
          </div>
        </div>

        <div className="max-w-7xl mx-auto pt-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs font-bold text-[#b7c6c2]">
          <span>© 2026 Resonance Matchmaking</span>
          <span>18+ Verified Community</span>
        </div>
      </footer>
    </div>
  );
}
