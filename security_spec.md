# Chess98 Firestore Security Specification

## Data Invariants
1. Every `/userProfiles/{userId}` document can only be read, created, updated, or deleted by its verified Firebase owner (`request.auth.uid == userId`).
2. PII (`email`) is strictly isolated in `/userProfiles/{userId}/private/account` and requires parent profile existence (`exists(...)`) plus strict owner-only access.
3. No client may inject extra/ghost fields (`hasOnly` + `affectedKeys().hasOnly`), forge `uid` or `createdAt`, or pass client-forged timestamps (`request.time` enforced).
4. Document IDs are strictly validated via `isValidId()` regex (`^[a-zA-Z0-9_\-]+$`, max 128 chars).

## Dirty Dozen Adversarial Payloads (All Must Return PERMISSION_DENIED)
1. Unauthenticated read of `/userProfiles/uid123`.
2. Authenticated user A reading user B's `/userProfiles/uidB/private/account` (PII leak test).
3. Creating `/userProfiles/uidA` with `uid: "uidB"` (Identity spoofing).
4. Creating `/userProfiles/uidA` with ghost field `isAdmin: true` (Shadow field injection).
5. Updating `/userProfiles/uidA` to change `createdAt` or `uid` (Immutable field tampering).
6. Updating `/userProfiles/uidA` with `displayName` exceeding 64 chars (Value/resource poisoning).
7. Creating `/userProfiles/uidA` with invalid `uiTheme: "hacked"` (Enum violation).
8. Creating `/userProfiles/uidA` with client-forged `createdAt` not matching `request.time`.
9. Creating `/userProfiles/bad..id/private/account` (Path traversal / ID poisoning).
10. Listing `/userProfiles` without owner filter (Blanket list scraping).
11. Unverified email user writing to `/userProfiles/uidA/private/account` (Email spoofing test).
12. Creating `/userProfiles/uidA/private/account` when parent `/userProfiles/uidA` does not exist (Orphaned subcollection write).
