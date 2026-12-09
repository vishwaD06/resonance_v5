# Resonance Firestore Security Specification

## 1. Data Invariants
1. **Verified Identity Gate**: No member profile, preference, match, chat message, concierge request, or interaction log may be written unless `request.auth != null && request.auth.token.email_verified == true`.
2. **PII Isolation**: User emails and session records live strictly under `/users/{userId}` and `/users/{userId}/sessions/{sessionId}`, readable only by the owning user or an admin.
3. **Self-Assigned Role Prevention**: A user creating `/users/{userId}` may only assign `role == 'member'` (unless they match the verified bootstrap admin email). Users can never escalate their own `role` during updates.
4. **Master Gate for Chat**: Messages under `/matches/{matchId}/messages/{messageId}` require the parent match document to exist, have `status == 'mutual'`, and include `request.auth.uid` in `participants`.
5. **Terminal State Locking**: Once a match reaches `status == 'passed'`, members cannot mutate it back to `accepted` or `mutual`.
6. **Temporal Integrity & Size Bounds**: Every `createdAt` and `updatedAt` field must equal `request.time`, and every string/array field enforces strict length limits.

## 2. Dirty Dozen Adversarial Payloads
1. **Unverified Email Profile Write**: `email_verified: false` attempting `setDoc(/profiles/{uid}, ...)`. -> `PERMISSION_DENIED`.
2. **Role Privilege Escalation**: Member creating `/users/{uid}` with `role: 'admin'`. -> `PERMISSION_DENIED`.
3. **Shadow Field Injection**: Updating `/profiles/{uid}` with extra ghost key `isVerifiedAdmin: true`. -> `PERMISSION_DENIED`.
4. **Cross-User PII Read**: Authenticated user A reading `/users/{userB}`. -> `PERMISSION_DENIED`.
5. **ID Poisoning Attack**: Writing `/profiles/<1500-char-junk-id>` bypassing `isValidId()`. -> `PERMISSION_DENIED`.
6. **Pre-Mutual Chat Injection**: Creating `/matches/{matchId}/messages/{msgId}` when parent match has `status: 'pending'`. -> `PERMISSION_DENIED`.
7. **Non-Participant Match Snooping**: User C reading or listing `/matches/{matchAB}`. -> `PERMISSION_DENIED`.
8. **Spoofed Sender ID**: User A writing a message with `senderId: userB`. -> `PERMISSION_DENIED`.
9. **Terminal Match Reversal**: Updating `/matches/{matchId}` from `status: 'passed'` to `status: 'mutual'`. -> `PERMISSION_DENIED`.
10. **Client Timestamp Forgery**: Creating an interaction log with `createdAt` backdated to 2020 instead of `request.time`. -> `PERMISSION_DENIED`.
11. **Array Exhaustion**: Writing `embedding` or `coreValues` exceeding array bounds. -> `PERMISSION_DENIED`.
12. **Member Concierge Venue Hijack**: Non-admin member attempting to update `proposedVenue` or `status: 'confirmed'` on `/conciergeRequests/{id}`. -> `PERMISSION_DENIED`.
13. **Community Non-Member Message Injection**: Verified user who has NOT joined `/communityCircles/{id}/members/{uid}` attempting to create a message in `/communityCircles/{id}/messages/{msgId}`. -> `PERMISSION_DENIED`.
14. **Community Count Desync**: Creating or updating `memberCount` on `/communityCircles/{id}` without atomically adding or removing `/members/{uid}` in the same batch. -> `PERMISSION_DENIED`.
