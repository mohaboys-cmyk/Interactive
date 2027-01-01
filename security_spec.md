# Security Specification — interactive Firestore Rules

## 1. Data Invariants
1. A user's private PII (`email`, `phone`, `countryCode`, `preferences`) in `/users/{userId}/private/info` can ONLY be read or written by `request.auth.uid == userId`.
2. Public profiles in `/users/{userId}/public/profile` never contain `email` or `phone`.
3. A message in `/conversations/{conversationId}/messages/{messageId}` can ONLY be read or created by an authenticated, email-verified user who exists in `/conversations/{conversationId}/members/{request.auth.uid}`.
4. `senderId` on a message must equal `request.auth.uid` on create and is immutable thereafter.
5. `ownerId` and `createdAt` on conversations and `createdAt` on messages are immutable and validated against `request.time`.
6. All document IDs must satisfy `isValidId(id)` (`^[a-zA-Z0-9_\-]+$`, max 128 chars).
7. Every string field has strict `.size()` bounds matching `firebase-blueprint.json`.
8. No shadow fields are allowed on create (`keys().hasOnly(...)`) or update (`diff().affectedKeys().hasOnly(...)`).
9. List queries are strictly bounded to owned subcollections or membership-checked parent paths — zero blanket `allow list: if isSignedIn()`.

## 2. Dirty Dozen Adversarial Payloads
1. **Cross-user PII Read**: User B reads `/users/userA/private/info` -> `PERMISSION_DENIED`.
2. **Email Spoofing Write**: User with `email_verified == false` creates a message -> `PERMISSION_DENIED`.
3. **Sender Spoofing**: User A creates message with `senderId: 'userB'` -> `PERMISSION_DENIED`.
4. **Shadow Field Injection**: User A creates message with `{ ..., isAdmin: true }` -> `PERMISSION_DENIED`.
5. **Non-member Message Read**: User C reads `/conversations/grp1/messages/m1` without member doc -> `PERMISSION_DENIED`.
6. **Non-member Message Write**: User C posts to `/conversations/grp1/messages/m2` -> `PERMISSION_DENIED`.
7. **ID Poisoning**: Creating `/conversations/${'a'.repeat(300)}` -> `PERMISSION_DENIED`.
8. **Oversized Message Body**: Creating message with `text` > 8000 chars -> `PERMISSION_DENIED`.
9. **Timestamp Forgery**: Creating message with backdated `createdAt` != `request.time` -> `PERMISSION_DENIED`.
10. **Owner Hijack**: Updating conversation `ownerId` to another UID -> `PERMISSION_DENIED`.
11. **Member Escalation**: Regular member changing their `role` from `member` to `owner` -> `PERMISSION_DENIED`.
12. **Blanket Conversation Scrape**: Listing `/conversations` without ownership/membership gate -> `PERMISSION_DENIED`.
