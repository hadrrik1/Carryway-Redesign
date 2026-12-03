# CarryWay Security Specification (Phase 0: Payload-First Security TDD)

## 1. Core Data Invariants
1. **PII Isolation**: Email, phone number, residential address, and payout methods live exclusively in `/userPrivate/{userId}` and are readable/writable only by `userId` or a verified Admin. `/publicProfiles/{userId}` stores zero PII.
2. **Identity Integrity**: Every user-authored entity (`trips`, `packages`, `verifications`, `messages`, `checkpoints`, `reviews`, `notifications`) binds its owner/actor UID strictly to `request.auth.uid` (with verified email), except bootstrapped admin seeding/moderation.
3. **Verification Anti-Escalation**: A standard user can never set `verificationStatus: "verified"` on `/publicProfiles/{userId}` or `status: "approved"` on `/verifications/{verificationId}`. Only verified Admins can approve or reject identity checks.
4. **Escrow & State Machine Integrity**: A delivery cannot jump directly from `requested` to `completed`/`released`. Only the traveler can accept/reject or advance transit checkpoints (`picked_up` → `in_transit` → `arrived` → `delivered`), and only the sender can confirm receipt to trigger `completed` + `released` escrow (or Admin for dispute resolution).
5. **Terminal State Locking**: Once a delivery reaches `completed`, `rejected`, or `cancelled` (or a verification reaches `approved`/`rejected`), non-admin state mutations are blocked (only post-completion `senderReviewed`/`travelerReviewed` flags may flip once).
6. **Master Gate Subcollections**: `/deliveries/{deliveryId}/messages` and `/deliveries/{deliveryId}/checkpoints` verify parent delivery existence and participant membership via `get()` on `get`/`create`, and enforce `resource.data` participant filters on `list` without `get()`.
7. **Temporal & Structural Integrity**: All `createdAt` and `updatedAt` timestamps must equal `request.time`. All IDs pass `isValidId()`, every string enforces `.size()`, and every write checks `hasAll` / `hasOnly` or `affectedKeys().hasOnly()`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **P1 — Self-Verification Escalation**: User updates `/publicProfiles/{uid}` with `{ verificationStatus: "verified", updatedAt: serverTimestamp() }`. Must return `PERMISSION_DENIED`.
2. **P2 — Shadow Field Injection**: User creates `/trips/{tripId}` with all valid fields plus `{ isFeaturedAdminBoost: true }`. Must return `PERMISSION_DENIED`.
3. **P3 — PII Cross-User Snooping**: Authenticated user B attempts `get` on `/userPrivate/{userA}`. Must return `PERMISSION_DENIED`.
4. **P4 — PII Collection Scraping**: Non-admin user attempts `list` on `/userPrivate`. Must return `PERMISSION_DENIED`.
5. **P5 — Escrow Release Hijack by Traveler**: Traveler attempts to update `/deliveries/{id}` setting `{ status: "completed", escrowStatus: "released", progressPercent: 100 }`. Must return `PERMISSION_DENIED`.
6. **P6 — State Shortcutting**: Sender attempts to confirm delivery and release escrow while `existing().status == "in_transit"` instead of `"delivered"`. Must return `PERMISSION_DENIED`.
7. **P7 — Terminal State Reopen**: Non-admin participant attempts to change a `"completed"` delivery back to `"disputed"`. Must return `PERMISSION_DENIED`.
8. **P8 — Identity Spoofing on Trip Creation**: User A tries to publish a `/trips/{id}` with `travelerId: "user_b"`. Must return `PERMISSION_DENIED`.
9. **P9 — Orphan / Non-Participant Chat Injection**: User C (neither sender nor traveler on `delivery_1`) attempts to create `/deliveries/delivery_1/messages/{msgId}`. Must return `PERMISSION_DENIED`.
10. **P10 — Client Timestamp Forgery**: User submits a delivery or package with a backdated `createdAt: Timestamp(2020-01-01)` instead of `request.time`. Must return `PERMISSION_DENIED`.
11. **P11 — Resource Poisoning / Oversized Payload**: User attempts to create a chat message with a 5,000-character `text` string or a 200-character malformed document ID containing `$` / spaces. Must return `PERMISSION_DENIED`.
12. **P12 — Unverified Email Admin Spoof**: Attacker signs in with `email: "hardikjoshi2512@gmail.com"` and `email_verified: false` and attempts to approve `/verifications/{id}`. Must return `PERMISSION_DENIED`.
