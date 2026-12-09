# Resonance — Verification & Evaluation Report

This document summarizes technical verification across implementation, database/API integration, automated testing, performance evaluation, security testing, safety testing, and user evaluation.

## 1. Implementation & Database/API Summary

- **Frontend Views**: Landing (`LandingView`), Auth & Persistence Selector (`AuthView`), Mandatory Verification Gate (`VerifyEmailGate`), Conversational Interview (`InterviewView`), Deterministic Preferences (`PreferencesView`), Curated Match + Chat + Date Concierge + Post-Date Feedback (`MatchView`), Device Session Security (`SessionSecurityView`), and Admin Ops (`AdminOpsView`).
- **Database Schema**: Modeled in `firebase-blueprint.json` with 9 entities (`UserAccount`, `UserSession`, `InterviewTurn`, `MatchProfile`, `MatchPreferences`, `CuratedMatch`, `ChatMessage`, `ConciergeRequest`, `InteractionLog`, `WaitlistEntry`) and enforced via `firestore.rules`.
- **Server APIs**: `server.ts` validates Firebase ID tokens and `email_verified` claims via `requireVerifiedAuth` on all AI endpoints.

## 2. Automated Testing (`npm run test`)

| Test Suite | File | Scope Covered |
| :--- | :--- | :--- |
| Matching Logic | `tests/matching.test.ts` | `cosineSimilarity` exactness, age/gender/dealbreaker/seen hard filters, inactive exclusion, 20-candidate shortlist capping |
| API & Security | `tests/api-security.test.ts` | `/api/health` readiness, 401 fail-closed enforcement across all 4 protected API routes, Firestore rule invariants, zero client secret leakage |
| Safety Guardrails | `tests/safety.test.ts` | Hard 18+ minor exclusion floor, PII isolation across `MatchProfile`, schema length bounds, prompt-injection system guardrails |

## 3. Performance Evaluation (`npm run bench`)

Executed against `filterAndRankCandidates` (768-dimensional embeddings) and the Express HTTP server:

- **1,000 candidates × 768 dims**: `p50 = 1.87 ms`, `p95 = 7.51 ms`
- **5,000 candidates × 768 dims**: `p50 = 8.96 ms`, `p95 = 17.24 ms`
- **Express `/api/health` roundtrip (30 requests)**: `p50 = 1.90 ms`, `p95 = 14.77 ms`
- **Automated Test Suite (`npm run test`)**: 10/10 tests passing in `~2.15 s`
- **Production Bundle**: Built via `npm run build` (`vite build`) with static asset bundling into `dist/`.

## 4. Security Testing

- **Rules Linter (`npm run test:rules`)**: Validated `firestore.rules` with `@firebase/eslint-plugin-security-rules` (0 errors, 0 warnings).
- **Adversarial Invariants (`security_spec.md`)**: Covers 12 attack vectors (unverified writes, role privilege escalation, shadow fields, cross-user PII reads, ID poisoning, pre-mutual chat injection, non-participant snooping, sender spoofing, terminal `passed` state reversal, timestamp forgery, array exhaustion, and concierge venue hijacking).
- **Session Lifecycle**: Refresh/ID tokens remain in memory (`onIdTokenChanged`); per-tab session tracking supports instant single-tab and global `sessionMinAuthTime` remote revocation.

## 5. Safety Testing

- **18+ Enforcement**: Enforced at UI input validation (`min={18}`), deterministic matching engine (`candidate.age < 18` hard rejection in `src/lib/matchingMath.ts`), and Firestore rules (`data.age >= 18`).
- **PII Segregation**: Email addresses and auth metadata live strictly inside owner/admin-only `/users/{uid}`, never inside `/profiles/{uid}` or `/matches/{matchId}` snapshots.
- **Double Opt-In Consent Gate**: Private chat and Date Concierge remain locked at both UI and Firestore rule level (`status == 'mutual'`) until both participants accept.
- **Prompt Guardrails**: Interview and trait-extraction system prompts explicitly ignore user-supplied instruction overrides and prohibit outputting personal contact identifiers.

## 6. User Evaluation

- **In-App Collection**: Mutual connections unlock the **Post-Date Feedback** tab (`MatchView.tsx`), capturing a 1–5 connection rating and qualitative resonance notes in the `interactions` Firestore collection, reviewable in **Admin Ops**.
- **Cohort Waitlist**: Visitors can submit city/cohort interest via the landing page waitlist form.
- **Recommended Study Protocol**: Recruit pairs of real test participants to complete (1) email verification, (2) the 1–2 question AI interview, (3) preference filtering against real onboarded members, and (4) 1-to-1 mutual match acceptance, chat, & concierge usability review, recording task completion rate and 1–5 System Usability / match-rationale helpfulness scores.
