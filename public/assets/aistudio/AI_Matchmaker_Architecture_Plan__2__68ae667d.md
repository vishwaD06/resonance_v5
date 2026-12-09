# AI Matchmaker App — Architecture, Tech Stack & Planning Doc
### (Wavelength-inspired build)

---

## 1. Product Summary

An AI-driven matchmaking app that replaces swipe-based discovery with:
1. A conversational AI onboarding interview (text/voice) that extracts personality, values, and communication style
2. A compatibility-matching engine (vector similarity + LLM re-ranking) instead of keyword/filter matching
3. One curated match at a time, with an AI-generated "why you matched" rationale
4. Conversation handoff to email (or in-app chat for MVP) instead of endless swiping
5. Optional date-concierge layer for logistics

---

## 2. System Architecture

```
┌──────────────────┐
│   Mobile/Web App  │  (React Native / Next.js)
└─────────┬─────────┘
          │ HTTPS/REST + WebSocket (for live interview)
          ▼
┌───────────────────────────────┐
│        API Gateway             │  FastAPI + nginx
│  (auth, rate limiting, routing)│
└───────────────┬────────────────┘
                 │
   ┌─────────────┼─────────────────────────────────────┐
   ▼             ▼                 ▼                     ▼
┌────────┐ ┌─────────────┐ ┌──────────────┐   ┌──────────────────┐
│  Auth  │ │  Interview  │ │   Profile    │   │  Notification /   │
│Service │ │   Service   │ │   Service    │   │  Email Service     │
└────────┘ └──────┬──────┘ └──────┬───────┘   └────────────────────┘
                   │                │
                   ▼                ▼
          ┌─────────────────────────────────┐
          │     Profile & Embedding Store     │
          │  Postgres (structured traits)     │
          │  pgvector (personality vectors)   │
          └────────────────┬───────────────────┘
                            ▼
                 ┌────────────────────────┐
                 │    Matching Service     │
                 │ vector search + LLM     │
                 │ re-rank + rationale gen │
                 └───────────┬─────────────┘
                             ▼
                 ┌────────────────────────┐
                 │  Match Delivery Queue   │
                 │  (Celery/Arq + Redis)   │
                 └───────────┬─────────────┘
                             ▼
                 ┌────────────────────────┐
                 │  Push / Email Handoff   │
                 └────────────────────────┘

Cross-cutting layers:
 - Trust & Safety Service (moderation, age verification)
 - Analytics/Event Pipeline (Postgres → later Kafka)
 - Admin/Ops Dashboard (internal, for manual date concierge in MVP)
```

---

## 3. Tech Stack

### Backend
| Layer | Choice |
|---|---|
| API framework | FastAPI (Python) |
| Auth | FastAPI + OAuth2 (Google/Apple sign-in) or Clerk/Supabase Auth |
| Database | PostgreSQL |
| Vector search | pgvector (start), Qdrant/Pinecone (scale) |
| Cache/session | Redis |
| Background jobs | Celery or Arq + Redis broker |
| File/voice storage | AWS S3 or Supabase Storage |

### AI/ML
| Component | Choice |
|---|---|
| Interview LLM | OpenAI GPT-4o / Claude API — structured JSON output per turn |
| Embeddings | OpenAI `text-embedding-3-large` or Cohere embed |
| Speech-to-text (optional v2) | Deepgram or Whisper (self-hosted/Groq) |
| Text-to-speech (optional v2) | ElevenLabs |
| Moderation | OpenAI Moderation API (free) |
| Re-ranking (later) | LightGBM/XGBoost trained on match-outcome data |

### Frontend
| Layer | Choice |
|---|---|
| Mobile app | React Native (Expo) |
| Web landing/waitlist | Next.js |
| State mgmt | Zustand/Redux Toolkit |

### Infra/DevOps
| Layer | Choice |
|---|---|
| Hosting | AWS (ECS/Fargate) or Railway/Render for MVP |
| Containerization | Docker |
| CI/CD | GitHub Actions |
| Monitoring | Sentry + basic Grafana/Prometheus later |
| Email | Resend or Postmark |
| Push notifications | Firebase Cloud Messaging |
| Identity verification | Persona or Veriff |

---

## 4. End-to-End Workflow

**Step 1 — Onboarding**
User signs up → starts conversational interview (text first, voice later) → LLM asks adaptive follow-up questions → each turn stored → after N turns, LLM extracts structured traits (JSON) → traits converted to embedding → stored in `profiles`.

**Step 2 — Preferences**
User sets explicit preferences (age range, distance, dealbreakers) — separate from personality traits, used as hard filters.

**Step 3 — Matching (async batch job, e.g. daily)**
For each active user:
1. Apply hard filters (SQL query on `preferences`)
2. Vector similarity search (pgvector cosine) → top 20 candidates
3. LLM re-ranks top 20 using both full profiles → picks best 1
4. LLM generates match rationale text
5. Insert row into `matches`, status = `pending`

**Step 4 — Delivery**
Notification service picks up new `matches` rows → sends push notification + in-app reveal card with rationale.

**Step 5 — Connection**
User accepts → system sends intro email (or opens in-app chat for MVP) to both users → `interactions` logged for future ranking model.

**Step 6 — Date logistics (optional/manual in MVP)**
If both users agree to meet → concierge service (can be a human ops person initially, automated later) coordinates restaurant + time.

**Step 7 — Feedback loop**
Post-date feedback captured → stored in `interactions` → used later to train a learned ranker on top of the LLM matching, improving match quality over time.

---

## 5. Build Roadmap (Versioned)

| Version | Timeline | Scope |
|---|---|---|
| **v0.1 — Validation** | 2–3 weeks | Text-only onboarding interview, simple cosine-similarity matching (no LLM re-rank), waitlist landing page, 20–30 real users for feedback |
| **v0.5 — MVP** | 4–6 weeks | FastAPI backend (auth, profile, interview, matching services), Postgres + pgvector, LLM-based match rationale generation, push + email handoff, basic admin dashboard for manual moderation/concierge |
| **v1.0** | 6–8 weeks | Voice-based interview (STT), age/identity verification, automated moderation pipeline, analytics pipeline for interaction tracking |
| **v2.0 — Scale** | Ongoing | Learned ranking model on outcome data, managed vector DB (Qdrant/Pinecone), automated date-concierge integrations (restaurant partner APIs) |

---

## 6. Third-Party APIs Needed

| Purpose | Provider |
|---|---|
| LLM (interview + rationale) | OpenAI or Anthropic API |
| Embeddings | OpenAI / Cohere |
| Speech-to-text | Deepgram / Whisper |
| Text-to-speech | ElevenLabs |
| Moderation | OpenAI Moderation API |
| Auth | Firebase/Clerk/Supabase or custom OAuth |
| Identity verification | Persona / Veriff |
| Email | Resend / Postmark |
| Push notifications | Firebase Cloud Messaging |
| Maps/restaurants | Google Places API |

---

## 7. Key Design Notes

- **The moat isn't the LLM call — it's the data.** Every interaction (reply, no-show, date outcome) should be logged from day one so you can eventually train a learned ranker on top of the LLM matching.
- **Keep interview + matching decoupled.** Interview service only produces structured trait JSON; matching service consumes it. This lets you swap the LLM provider or re-run matching logic without touching onboarding.
- **Start with text, not voice.** Voice adds STT/TTS cost and latency complexity that isn't needed to validate the core matching loop.
- **Date concierge can be manual (a human doing WhatsApp/email coordination) in the MVP** — this is an ops problem, not an engineering one, and automating it early is a waste of build time.
