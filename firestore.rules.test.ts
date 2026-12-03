/**
 * Phase 0: Security Rules Specification & Dirty Dozen Verification Harness
 * Maps each of the 12 adversarial payloads in security_spec.md to the exact
 * Firestore rule guard enforced in firestore.rules.
 */

export interface AdversarialTestCase {
  id: string;
  name: string;
  collectionPath: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expectedResult: 'PERMISSION_DENIED';
  enforcingGuard: string;
  payload: Record<string, unknown>;
}

export const DIRTY_DOZEN_TESTS: AdversarialTestCase[] = [
  {
    id: 'P1',
    name: 'Self-Verification Escalation',
    collectionPath: '/publicProfiles/user_a',
    operation: 'update',
    expectedResult: 'PERMISSION_DENIED',
    enforcingGuard: 'affectedKeys().hasOnly([...]) excludes verificationStatus=verified for non-admin',
    payload: { verificationStatus: 'verified' },
  },
  {
    id: 'P2',
    name: 'Shadow Field Injection on Trip Create',
    collectionPath: '/trips/trip_001',
    operation: 'create',
    expectedResult: 'PERMISSION_DENIED',
    enforcingGuard: 'isValidTravelTrip enforces data.keys().hasOnly([...])',
    payload: { originCity: 'New York', destinationCity: 'Toronto', isFeaturedAdminBoost: true },
  },
  {
    id: 'P3',
    name: 'PII Cross-User Snooping',
    collectionPath: '/userPrivate/user_a',
    operation: 'get',
    expectedResult: 'PERMISSION_DENIED',
    enforcingGuard: 'request.auth.uid == userId || isAdmin()',
    payload: {},
  },
  {
    id: 'P4',
    name: 'PII Collection Scraping',
    collectionPath: '/userPrivate',
    operation: 'list',
    expectedResult: 'PERMISSION_DENIED',
    enforcingGuard: 'allow list: if isBootstrappedAdmin()',
    payload: {},
  },
  {
    id: 'P5',
    name: 'Escrow Release Hijack by Traveler',
    collectionPath: '/deliveries/del_001',
    operation: 'update',
    expectedResult: 'PERMISSION_DENIED',
    enforcingGuard: 'Action confirmReceipt requires existing().senderId == request.auth.uid',
    payload: { status: 'completed', escrowStatus: 'released', progressPercent: 100 },
  },
  {
    id: 'P6',
    name: 'State Shortcutting Before Delivery',
    collectionPath: '/deliveries/del_001',
    operation: 'update',
    expectedResult: 'PERMISSION_DENIED',
    enforcingGuard: 'existing().status == "delivered" required before completed/released',
    payload: { status: 'completed', escrowStatus: 'released' },
  },
  {
    id: 'P7',
    name: 'Terminal State Reopen',
    collectionPath: '/deliveries/del_completed',
    operation: 'update',
    expectedResult: 'PERMISSION_DENIED',
    enforcingGuard: 'Terminal state lock blocks updates once status is completed/rejected/cancelled',
    payload: { status: 'disputed', escrowStatus: 'disputed' },
  },
  {
    id: 'P8',
    name: 'Identity Spoofing on Trip Creation',
    collectionPath: '/trips/trip_spoof',
    operation: 'create',
    expectedResult: 'PERMISSION_DENIED',
    enforcingGuard: 'data.travelerId == request.auth.uid || isBootstrappedAdmin()',
    payload: { travelerId: 'victim_uid', originCity: 'New York', destinationCity: 'Toronto' },
  },
  {
    id: 'P9',
    name: 'Non-Participant Chat Injection',
    collectionPath: '/deliveries/del_001/messages/msg_intruder',
    operation: 'create',
    expectedResult: 'PERMISSION_DENIED',
    enforcingGuard: 'Master Gate get() on /deliveries/del_001 rejects non-participants',
    payload: { authorId: 'intruder_uid', text: 'Send money elsewhere' },
  },
  {
    id: 'P10',
    name: 'Client Timestamp Forgery',
    collectionPath: '/packages/pkg_backdated',
    operation: 'create',
    expectedResult: 'PERMISSION_DENIED',
    enforcingGuard: 'incoming().createdAt == request.time && incoming().updatedAt == request.time',
    payload: { createdAt: '2020-01-01T00:00:00Z' },
  },
  {
    id: 'P11',
    name: 'Resource Poisoning / Oversized Payload & Malformed ID',
    collectionPath: '/deliveries/del_001/messages/bad id $$$',
    operation: 'create',
    expectedResult: 'PERMISSION_DENIED',
    enforcingGuard: 'isValidId(messageId) && data.text.size() <= 1000',
    payload: { text: 'X'.repeat(5000) },
  },
  {
    id: 'P12',
    name: 'Unverified Email Admin Spoof',
    collectionPath: '/verifications/ver_001',
    operation: 'update',
    expectedResult: 'PERMISSION_DENIED',
    enforcingGuard: 'isBootstrappedAdmin() strictly requires request.auth.token.email_verified == true',
    payload: { status: 'approved', adminNote: 'spoofed' },
  },
];
