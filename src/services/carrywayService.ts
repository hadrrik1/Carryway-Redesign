import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  ConversationContextType,
  Delivery,
  DeliveryStatus,
  DirectConversation,
  formatIsoDate,
  GENERATED_ASSETS,
  generateSafeId,
  isIdDateExpired,
  isValidIsoDate,
  LIMITS,
  PackageCategory,
  PackageListing,
  PublicProfile,
  sanitizeStr,
  TransportMode,
  TravelTrip,
  UserPrivate,
  VerificationDocumentMimeType,
  VerificationRequest,
} from '../types/models';
import {
  maybeQueueNewMessageEmail,
  queueExpiredIdEmail,
} from './emailAndPresenceService';

export function isUserBootstrappedAdmin(user: User | null): boolean {
  return Boolean(
    user?.email &&
      user.emailVerified &&
      user.email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase(),
  );
}

export async function checkIsAdmin(user: User | null): Promise<boolean> {
  if (!user) return false;
  if (isUserBootstrappedAdmin(user)) return true;
  const path = `admins/${user.uid}`;
  try {
    const snap = await getDoc(doc(db, 'admins', user.uid));
    return snap.exists();
  } catch {
    return false;
  }
}

export async function adminGrantAdminRole(targetUid: string): Promise<void> {
  const path = `admins/${targetUid}`;
  try {
    await setDoc(doc(db, 'admins', targetUid), {
      uid: targetUid,
      grantedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function adminRevokeAdminRole(targetUid: string): Promise<void> {
  const path = `admins/${targetUid}`;
  try {
    await deleteDoc(doc(db, 'admins', targetUid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function ensureUserAccount(user: User): Promise<{
  publicProfile: PublicProfile;
  privateProfile: UserPrivate;
}> {
  const pubRef = doc(db, 'publicProfiles', user.uid);
  const privRef = doc(db, 'userPrivate', user.uid);
  const isAdmin = isUserBootstrappedAdmin(user);

  let pubSnap;
  try {
    pubSnap = await getDoc(pubRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `publicProfiles/${user.uid}`);
  }

  let publicProfile: PublicProfile;
  if (!pubSnap.exists()) {
    const initialPub = {
      uid: user.uid,
      displayName: sanitizeStr(user.displayName || user.email?.split('@')[0] || 'CarryWay Member', LIMITS.displayName),
      avatarUrl: sanitizeStr(user.photoURL || GENERATED_ASSETS.avatarSarah, LIMITS.avatarUrl),
      homeCity: 'Toronto',
      bio: 'Verified traveler and sender on the New York — Toronto corridor.',
      verificationStatus: isAdmin ? 'verified' : 'unverified',
      ratingAvg: isAdmin ? 4.9 : 5.0,
      reviewCount: isAdmin ? 6 : 0,
      completedDeliveries: isAdmin ? 6 : 0,
      preferredRole: 'sender',
      isPublic: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    try {
      await setDoc(pubRef, initialPub);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `publicProfiles/${user.uid}`);
    }
    publicProfile = {
      ...initialPub,
      verificationStatus: isAdmin ? 'verified' : 'unverified',
      preferredRole: 'sender',
    } as unknown as PublicProfile;
  } else {
    publicProfile = pubSnap.data() as PublicProfile;
  }

  let privSnap;
  try {
    privSnap = await getDoc(privRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `userPrivate/${user.uid}`);
  }

  let privateProfile: UserPrivate;
  if (!privSnap.exists()) {
    const initialPriv = {
      uid: user.uid,
      email: sanitizeStr(user.email || '', 160),
      phone: '+1 (416) 555-0194',
      address: 'Downtown Toronto, ON',
      payoutMethod: 'Direct Deposit •••• 4821',
      notifyRouteMatches: true,
      notifyStatusUpdates: true,
      notifyMessages: true,
      notifyEscrow: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    try {
      await setDoc(privRef, initialPriv);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `userPrivate/${user.uid}`);
    }
    privateProfile = initialPriv as unknown as UserPrivate;
  } else {
    privateProfile = privSnap.data() as UserPrivate;
  }

  return { publicProfile, privateProfile };
}

export async function seedInitialCorridorIfEmpty(user: User, profile: PublicProfile): Promise<boolean> {
  if (!isUserBootstrappedAdmin(user)) {
    return false;
  }

  let existingTrips;
  try {
    existingTrips = await getDocs(
      query(collection(db, 'trips'), where('visibility', '==', 'public')),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'trips');
  }

  if (!existingTrips.empty) {
    return false;
  }

  const batch1 = writeBatch(db);
  const batch2 = writeBatch(db);
  const now = serverTimestamp();

  // Sample community public profiles (no PII)
  const sampleProfiles = [
    {
      uid: 'sample_john_mercer',
      displayName: 'John Mercer',
      avatarUrl: GENERATED_ASSETS.avatarJohn,
      homeCity: 'New York',
      bio: 'Weekly product consultant flying between JFK and Toronto Pearson. Happy to carry family care packages and documents.',
      verificationStatus: 'verified',
      ratingAvg: 4.95,
      reviewCount: 28,
      completedDeliveries: 31,
      preferredRole: 'traveler',
      isPublic: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      uid: 'sample_sarah_chen',
      displayName: 'Sarah Chen',
      avatarUrl: GENERATED_ASSETS.avatarSarah,
      homeCity: 'Toronto',
      bio: 'Originally from Brooklyn, now living in Toronto. Regularly sends family goods between NYC and downtown Toronto.',
      verificationStatus: 'verified',
      ratingAvg: 4.92,
      reviewCount: 14,
      completedDeliveries: 15,
      preferredRole: 'sender',
      isPublic: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      uid: 'sample_priya_nair',
      displayName: 'Priya Nair',
      avatarUrl: GENERATED_ASSETS.avatarPriya,
      homeCity: 'Newark / NYC',
      bio: 'Frequent cross-border traveler on Newark → Toronto and Boston → Montreal corridors. Careful with fragile gifts.',
      verificationStatus: 'verified',
      ratingAvg: 4.88,
      reviewCount: 19,
      completedDeliveries: 20,
      preferredRole: 'traveler',
      isPublic: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      uid: 'sample_marcus_vance',
      displayName: 'Marcus Vance',
      avatarUrl: GENERATED_ASSETS.avatarMarcus,
      homeCity: 'New York',
      bio: 'Architect traveling regularly by train and flight along the Northeast & Canadian corridors.',
      verificationStatus: 'pending',
      ratingAvg: 4.8,
      reviewCount: 9,
      completedDeliveries: 10,
      preferredRole: 'traveler',
      isPublic: true,
      createdAt: now,
      updatedAt: now,
    },
  ];

  for (const sp of sampleProfiles) {
    batch1.set(doc(db, 'publicProfiles', sp.uid), sp);
  }

  // Sample active trips (including John Mercer NYC -> Toronto, Priya NYC -> Toronto, and current user's own route)
  const sampleTrips = [
    {
      id: 'trip_nyc_yyz_john',
      travelerId: 'sample_john_mercer',
      travelerName: 'John Mercer',
      travelerAvatar: GENERATED_ASSETS.avatarJohn,
      travelerVerified: true,
      travelerRating: 4.95,
      originCity: 'New York',
      destinationCity: 'Toronto',
      departureDate: '2026-12-03',
      departureTime: '09:30 AM',
      arrivalDate: '2026-12-03',
      transportMode: 'flight',
      availableSpaceKg: 12,
      pricePerKgUsd: 11,
      pickupArea: 'Midtown Manhattan / JFK Terminal 4',
      notes: 'Direct Air Canada flight JFK → YYZ. Can meet in Midtown Manhattan the evening prior or near Union Station upon landing.',
      status: 'active',
      visibility: 'public',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'trip_nyc_yyz_priya',
      travelerId: 'sample_priya_nair',
      travelerName: 'Priya Nair',
      travelerAvatar: GENERATED_ASSETS.avatarPriya,
      travelerVerified: true,
      travelerRating: 4.88,
      originCity: 'New York',
      destinationCity: 'Toronto',
      departureDate: '2026-12-05',
      departureTime: '02:15 PM',
      arrivalDate: '2026-12-05',
      transportMode: 'flight',
      availableSpaceKg: 8,
      pricePerKgUsd: 13,
      pickupArea: 'Brooklyn Heights / Newark EWR',
      notes: 'Carry-on space ideal for sealed family care parcels, bakery treats, or legal documents.',
      status: 'active',
      visibility: 'public',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'trip_nyc_mtl_marcus',
      travelerId: 'sample_marcus_vance',
      travelerName: 'Marcus Vance',
      travelerAvatar: GENERATED_ASSETS.avatarMarcus,
      travelerVerified: false,
      travelerRating: 4.8,
      originCity: 'New York',
      destinationCity: 'Toronto',
      departureDate: '2026-12-07',
      departureTime: '07:15 AM',
      arrivalDate: '2026-12-07',
      transportMode: 'train',
      availableSpaceKg: 18,
      pricePerKgUsd: 9,
      pickupArea: 'Moynihan Train Hall, Penn Station',
      notes: 'Amtrak Maple Leaf route with ample luggage rack space. Great for heavier boxes up to 18 kg.',
      status: 'active',
      visibility: 'public',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'trip_user_yyz_nyc',
      travelerId: user.uid,
      travelerName: profile.displayName,
      travelerAvatar: profile.avatarUrl,
      travelerVerified: profile.verificationStatus === 'verified',
      travelerRating: profile.ratingAvg,
      originCity: 'New York',
      destinationCity: 'Toronto',
      departureDate: '2026-12-06',
      departureTime: '05:45 PM',
      arrivalDate: '2026-12-06',
      transportMode: 'flight',
      availableSpaceKg: 10,
      pricePerKgUsd: 12,
      pickupArea: 'Lower Manhattan / LaGuardia Terminal B',
      notes: 'Evening flight LGA → YYZ. Flexible drop-off near King West or Union Station.',
      status: 'active',
      visibility: 'public',
      createdAt: now,
      updatedAt: now,
    },
  ];

  for (const trip of sampleTrips) {
    const { id, ...data } = trip;
    batch1.set(doc(db, 'trips', id), data);
  }

  // Sample open package listings (for Travelers to browse and accept)
  const samplePackages = [
    {
      id: 'pkg_sarah_family_care',
      senderId: 'sample_sarah_chen',
      senderName: 'Sarah Chen',
      senderAvatar: GENERATED_ASSETS.avatarSarah,
      senderVerified: true,
      title: 'Family Care Box — Homemade Spices & Winter Scarf',
      category: 'family_care',
      originCity: 'New York',
      destinationCity: 'Toronto',
      weightKg: 3.5,
      dimensions: '32 x 24 x 16 cm',
      preferredPickupDate: '2026-12-03',
      preferredPickupWindow: 'Morning (8:00 AM - 12:00 PM)',
      offeredFeeUsd: 48,
      notes: 'My parents in Queens packed sealed dry spices and a knitted scarf for me in Toronto. Easy curbside handoff.',
      status: 'open',
      visibility: 'public',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'pkg_legal_docs_nyc_yyz',
      senderId: 'sample_sarah_chen',
      senderName: 'Sarah Chen',
      senderAvatar: GENERATED_ASSETS.avatarSarah,
      senderVerified: true,
      title: 'Signed University Transcripts & Legal Folder',
      category: 'documents',
      originCity: 'New York',
      destinationCity: 'Toronto',
      weightKg: 0.8,
      dimensions: '35 x 25 x 3 cm',
      preferredPickupDate: '2026-12-06',
      preferredPickupWindow: 'Afternoon (1:00 PM - 5:00 PM)',
      offeredFeeUsd: 35,
      notes: 'Waterproof rigid envelope, fits easily in a laptop sleeve. Needs hand-delivery in downtown Toronto.',
      status: 'open',
      visibility: 'public',
      createdAt: now,
      updatedAt: now,
    },
  ];

  for (const pkg of samplePackages) {
    const { id, ...data } = pkg;
    batch1.set(doc(db, 'packages', id), data);
  }

  // Sample Deliveries:
  // 1) Active In-Transit Delivery where Current User is SENDER (John Mercer carrying parcel NYC -> Toronto)
  const delSenderActiveId = 'del_sender_live_nyc_yyz';
  batch1.set(doc(db, 'deliveries', delSenderActiveId), {
    senderId: user.uid,
    travelerId: 'sample_john_mercer',
    senderName: profile.displayName,
    travelerName: 'John Mercer',
    senderAvatar: profile.avatarUrl,
    travelerAvatar: GENERATED_ASSETS.avatarJohn,
    tripId: 'trip_nyc_yyz_john',
    packageId: '',
    packageTitle: 'Brooklyn Family Heirloom Tea Set & Photo Album',
    originCity: 'New York',
    destinationCity: 'Toronto',
    weightKg: 4,
    pickupWindow: 'Dec 3, 9:30 AM EST',
    etaLabel: 'Today · 1:15 PM EST',
    amountUsd: 52,
    platformFeeUsd: 4.16,
    travelerPayoutUsd: 47.84,
    escrowStatus: 'funded_in_escrow',
    escrowReference: 'ESC-NY-88412',
    status: 'delivered',
    currentLocation: 'Union Station Concourse, Toronto',
    progressPercent: 90,
    lastCheckpointNote: 'Parcel handed off at Toronto Union Station locker. Ready for sender confirmation to release escrow.',
    senderReviewed: false,
    travelerReviewed: false,
    createdAt: now,
    updatedAt: now,
  });

  batch2.set(doc(db, 'deliveries', delSenderActiveId, 'checkpoints', 'chk_1'), {
    actorId: user.uid,
    deliverySenderId: user.uid,
    deliveryTravelerId: 'sample_john_mercer',
    status: 'requested',
    location: 'Brooklyn, New York',
    note: 'Escrow funded ($52.00 locked in CarryWay Escrow).',
    createdAt: now,
  });
  batch2.set(doc(db, 'deliveries', delSenderActiveId, 'checkpoints', 'chk_2'), {
    actorId: 'sample_john_mercer',
    deliverySenderId: user.uid,
    deliveryTravelerId: 'sample_john_mercer',
    status: 'in_transit',
    location: 'JFK Terminal 4 → YYZ Pearson',
    note: 'Boarded flight AC 8971 with parcel safely stowed in cabin carry-on.',
    createdAt: now,
  });
  batch2.set(doc(db, 'deliveries', delSenderActiveId, 'checkpoints', 'chk_3'), {
    actorId: 'sample_john_mercer',
    deliverySenderId: user.uid,
    deliveryTravelerId: 'sample_john_mercer',
    status: 'delivered',
    location: 'Union Station Concourse, Toronto',
    note: 'Arrived in Toronto and dropped off parcel safely. Confirm receipt to release escrow.',
    createdAt: now,
  });

  batch2.set(doc(db, 'deliveries', delSenderActiveId, 'messages', 'msg_1'), {
    authorId: 'sample_john_mercer',
    authorName: 'John Mercer',
    deliverySenderId: user.uid,
    deliveryTravelerId: 'sample_john_mercer',
    text: 'Hi! I picked up the wrapped box from your family in Brooklyn — everything is padded nicely in my carry-on.',
    createdAt: now,
  });
  batch2.set(doc(db, 'deliveries', delSenderActiveId, 'messages', 'msg_2'), {
    authorId: 'sample_john_mercer',
    authorName: 'John Mercer',
    deliverySenderId: user.uid,
    deliveryTravelerId: 'sample_john_mercer',
    text: 'Just landed at Pearson and brought it down to Union Station. Let me know once you confirm receipt!',
    createdAt: now,
  });

  // 2) Incoming Booking Request where Current User is TRAVELER (Sarah Chen requesting space on your NYC -> Toronto flight)
  const delTravelerReqId = 'del_traveler_incoming_sarah';
  batch1.set(doc(db, 'deliveries', delTravelerReqId), {
    senderId: 'sample_sarah_chen',
    travelerId: user.uid,
    senderName: 'Sarah Chen',
    travelerName: profile.displayName,
    senderAvatar: GENERATED_ASSETS.avatarSarah,
    travelerAvatar: profile.avatarUrl,
    tripId: 'trip_user_yyz_nyc',
    packageId: '',
    packageTitle: 'Mom’s Holiday Pastry Tin & Birthday Cards',
    originCity: 'New York',
    destinationCity: 'Toronto',
    weightKg: 2.5,
    pickupWindow: 'Dec 6, 3:00 PM EST',
    etaLabel: 'Dec 6 · 8:30 PM EST',
    amountUsd: 42,
    platformFeeUsd: 3.36,
    travelerPayoutUsd: 38.64,
    escrowStatus: 'funded_in_escrow',
    escrowReference: 'ESC-NY-90315',
    status: 'requested',
    currentLocation: 'Lower Manhattan, New York',
    progressPercent: 10,
    lastCheckpointNote: 'Sarah funded $42.00 in escrow and requested space on your New York → Toronto flight.',
    senderReviewed: false,
    travelerReviewed: false,
    createdAt: now,
    updatedAt: now,
  });

  batch2.set(doc(db, 'deliveries', delTravelerReqId, 'checkpoints', 'chk_req_1'), {
    actorId: 'sample_sarah_chen',
    deliverySenderId: 'sample_sarah_chen',
    deliveryTravelerId: user.uid,
    status: 'requested',
    location: 'Lower Manhattan, New York',
    note: 'Booking requested and escrow funded ($42.00). Waiting for traveler acceptance.',
    createdAt: now,
  });

  batch2.set(doc(db, 'deliveries', delTravelerReqId, 'messages', 'msg_req_1'), {
    authorId: 'sample_sarah_chen',
    authorName: 'Sarah Chen',
    deliverySenderId: 'sample_sarah_chen',
    deliveryTravelerId: user.uid,
    text: 'Hi! My sister can meet you right outside Fulton St subway at 3 PM before your flight to Toronto. Would love if you can carry this small gift tin!',
    createdAt: now,
  });

  // 3) Completed Delivery where Current User was TRAVELER (populates Traveler Earnings Report immediately!)
  const delTravelerDoneId = 'del_traveler_completed_01';
  batch1.set(doc(db, 'deliveries', delTravelerDoneId), {
    senderId: 'sample_sarah_chen',
    travelerId: user.uid,
    senderName: 'Sarah Chen',
    travelerName: profile.displayName,
    senderAvatar: GENERATED_ASSETS.avatarSarah,
    travelerAvatar: profile.avatarUrl,
    tripId: 'trip_user_yyz_nyc',
    packageId: '',
    packageTitle: 'Vintage Film Camera & Lenses (Insured)',
    originCity: 'New York',
    destinationCity: 'Toronto',
    weightKg: 3,
    pickupWindow: 'Nov 24, 11:00 AM EST',
    etaLabel: 'Delivered Nov 24',
    amountUsd: 68,
    platformFeeUsd: 5.44,
    travelerPayoutUsd: 62.56,
    escrowStatus: 'released',
    escrowReference: 'ESC-NY-77104',
    status: 'completed',
    currentLocation: 'King West, Toronto',
    progressPercent: 100,
    lastCheckpointNote: 'Recipient confirmed safe delivery. Automated escrow payout of $62.56 released.',
    senderReviewed: true,
    travelerReviewed: false,
    createdAt: now,
    updatedAt: now,
  });

  // 4) Disputed Delivery for Admin Escrow Dispute Center
  const delDisputedId = 'del_admin_dispute_demo';
  batch1.set(doc(db, 'deliveries', delDisputedId), {
    senderId: 'sample_sarah_chen',
    travelerId: 'sample_priya_nair',
    senderName: 'Sarah Chen',
    travelerName: 'Priya Nair',
    senderAvatar: GENERATED_ASSETS.avatarSarah,
    travelerAvatar: GENERATED_ASSETS.avatarPriya,
    tripId: 'trip_nyc_yyz_priya',
    packageId: '',
    packageTitle: 'Artisanal Ceramic Mug Set (Fragile)',
    originCity: 'New York',
    destinationCity: 'Toronto',
    weightKg: 2,
    pickupWindow: 'Nov 27, 4:00 PM EST',
    etaLabel: 'On Hold — Dispute Review',
    amountUsd: 58,
    platformFeeUsd: 4.64,
    travelerPayoutUsd: 53.36,
    escrowStatus: 'disputed',
    escrowReference: 'ESC-NY-81290',
    status: 'disputed',
    currentLocation: 'Toronto Pearson Terminal 1',
    progressPercent: 80,
    lastCheckpointNote: 'Flight delayed 5 hours; sender requested partial escrow review before release.',
    senderReviewed: false,
    travelerReviewed: false,
    createdAt: now,
    updatedAt: now,
  });

  // Sample Pending Verification in Admin Queue (Marcus Vance)
  batch1.set(doc(db, 'verifications', 'ver_marcus_vance'), {
    userId: 'sample_marcus_vance',
    userName: 'Marcus Vance',
    documentType: 'passport',
    documentLast4: '8492',
    issuingCountry: 'United States',
    selfieConfirmed: true,
    status: 'pending',
    adminNote: '',
    createdAt: now,
    updatedAt: now,
  });

  // Sample Public Reviews (depends on delTravelerDoneId existing in batch1)
  batch2.set(doc(db, 'reviews', 'rev_john_mercer_01'), {
    deliveryId: delTravelerDoneId,
    reviewerId: 'sample_sarah_chen',
    reviewerName: 'Sarah Chen',
    revieweeId: 'sample_john_mercer',
    revieweeName: 'John Mercer',
    roleReviewed: 'traveler',
    rating: 5,
    comment: 'John met my parents in Brooklyn right on time and brought my care package to Toronto the exact same evening. Super responsive in chat!',
    visibility: 'public',
    createdAt: now,
  });

  batch2.set(doc(db, 'reviews', 'rev_user_traveler_01'), {
    deliveryId: delTravelerDoneId,
    reviewerId: 'sample_sarah_chen',
    reviewerName: 'Sarah Chen',
    revieweeId: user.uid,
    revieweeName: profile.displayName,
    roleReviewed: 'traveler',
    rating: 5,
    comment: 'Handled my vintage camera with extreme care and sent live checkpoint updates at LGA and Pearson. Escrow released immediately.',
    visibility: 'public',
    createdAt: now,
  });

  // Sample Real-Time Notifications for current user
  batch1.set(doc(db, 'notifications', 'notif_welcome_req'), {
    recipientId: user.uid,
    actorId: 'sample_sarah_chen',
    title: 'New delivery request on your New York → Toronto trip',
    body: 'Sarah Chen funded $42.00 in escrow for "Mom’s Holiday Pastry Tin" (2.5 kg). Review and accept in Traveler mode.',
    type: 'booking_request',
    relatedId: delTravelerReqId,
    read: false,
    createdAt: now,
  });

  batch1.set(doc(db, 'notifications', 'notif_parcel_arrived'), {
    recipientId: user.uid,
    actorId: 'sample_john_mercer',
    title: 'Your parcel from New York has arrived in Toronto',
    body: 'John Mercer dropped off "Brooklyn Family Heirloom Tea Set" at Union Station. Confirm receipt to release escrow.',
    type: 'status_update',
    relatedId: delSenderActiveId,
    read: false,
    createdAt: now,
  });

  try {
    await batch1.commit();
    await batch2.commit();
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'seedInitialCorridor');
  }
}

export interface CreateTripInput {
  originCity: string;
  destinationCity: string;
  departureDate: string;
  departureTime: string;
  arrivalDate: string;
  transportMode: TransportMode;
  availableSpaceKg: number;
  pricePerKgUsd: number;
  pickupArea: string;
  notes: string;
}

export async function createTravelTrip(
  user: User,
  profile: PublicProfile,
  input: CreateTripInput,
  openPackages: PackageListing[],
): Promise<string> {
  const tripId = generateSafeId('trip');
  const originCity = sanitizeStr(input.originCity, LIMITS.city);
  const destinationCity = sanitizeStr(input.destinationCity, LIMITS.city);

  const payload = {
    travelerId: user.uid,
    travelerName: sanitizeStr(profile.displayName, LIMITS.displayName),
    travelerAvatar: sanitizeStr(profile.avatarUrl, LIMITS.avatarUrl),
    travelerVerified: profile.verificationStatus === 'verified',
    travelerRating: profile.ratingAvg || 5,
    originCity,
    destinationCity,
    departureDate: sanitizeStr(input.departureDate, 32),
    departureTime: sanitizeStr(input.departureTime, 20),
    arrivalDate: sanitizeStr(input.arrivalDate, 32),
    transportMode: input.transportMode,
    availableSpaceKg: Math.max(1, Math.min(100, Number(input.availableSpaceKg) || 5)),
    pricePerKgUsd: Math.max(1, Math.min(500, Number(input.pricePerKgUsd) || 10)),
    pickupArea: sanitizeStr(input.pickupArea, LIMITS.pickupArea),
    notes: sanitizeStr(input.notes, LIMITS.notes),
    status: 'active',
    visibility: 'public',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'trips', tripId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `trips/${tripId}`);
  }

  // Real-time route match notification for senders with matching open packages
  const matches = openPackages.filter(
    (p) =>
      p.status === 'open' &&
      p.senderId !== user.uid &&
      p.originCity.toLowerCase().includes(originCity.toLowerCase()) &&
      p.destinationCity.toLowerCase().includes(destinationCity.toLowerCase()),
  );

  for (const pkg of matches.slice(0, 3)) {
    const notifId = generateSafeId('notif');
    try {
      await setDoc(doc(db, 'notifications', notifId), {
        recipientId: pkg.senderId,
        actorId: user.uid,
        title: `New traveler on ${originCity} → ${destinationCity}`,
        body: `${profile.displayName} posted ${payload.availableSpaceKg} kg space departing ${payload.departureDate}.`,
        type: 'route_match',
        relatedId: tripId,
        read: false,
        createdAt: serverTimestamp(),
      });
    } catch {
      // Non-fatal notification failure
    }
  }

  return tripId;
}

export interface CreatePackageInput {
  title: string;
  category: PackageCategory;
  originCity: string;
  destinationCity: string;
  weightKg: number;
  dimensions: string;
  preferredPickupDate: string;
  preferredPickupWindow: string;
  offeredFeeUsd: number;
  notes: string;
}

export async function createPackageListing(
  user: User,
  profile: PublicProfile,
  input: CreatePackageInput,
  activeTrips: TravelTrip[],
): Promise<string> {
  const packageId = generateSafeId('pkg');
  const originCity = sanitizeStr(input.originCity, LIMITS.city);
  const destinationCity = sanitizeStr(input.destinationCity, LIMITS.city);

  const payload = {
    senderId: user.uid,
    senderName: sanitizeStr(profile.displayName, LIMITS.displayName),
    senderAvatar: sanitizeStr(profile.avatarUrl, LIMITS.avatarUrl),
    senderVerified: profile.verificationStatus === 'verified',
    title: sanitizeStr(input.title, LIMITS.title),
    category: input.category,
    originCity,
    destinationCity,
    weightKg: Math.max(0.2, Math.min(100, Number(input.weightKg) || 1)),
    dimensions: sanitizeStr(input.dimensions, LIMITS.dimensions),
    preferredPickupDate: sanitizeStr(input.preferredPickupDate, 32),
    preferredPickupWindow: sanitizeStr(input.preferredPickupWindow, 60),
    offeredFeeUsd: Math.max(5, Math.min(5000, Number(input.offeredFeeUsd) || 30)),
    notes: sanitizeStr(input.notes, LIMITS.notes),
    status: 'open',
    visibility: 'public',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'packages', packageId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `packages/${packageId}`);
  }

  // Real-time route match notifications for travelers traveling the same route
  const matchingTrips = activeTrips.filter(
    (t) =>
      t.status === 'active' &&
      t.travelerId !== user.uid &&
      t.originCity.toLowerCase().includes(originCity.toLowerCase()) &&
      t.destinationCity.toLowerCase().includes(destinationCity.toLowerCase()),
  );

  for (const trip of matchingTrips.slice(0, 3)) {
    const notifId = generateSafeId('notif');
    try {
      await setDoc(doc(db, 'notifications', notifId), {
        recipientId: trip.travelerId,
        actorId: user.uid,
        title: `New package request matches your ${originCity} → ${destinationCity} trip`,
        body: `${profile.displayName} is offering $${payload.offeredFeeUsd} for "${payload.title}" (${payload.weightKg} kg).`,
        type: 'route_match',
        relatedId: packageId,
        read: false,
        createdAt: serverTimestamp(),
      });
    } catch {
      // Non-fatal
    }
  }

  return packageId;
}

export async function cancelPackageListing(packageId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'packages', packageId), {
      status: 'cancelled',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `packages/${packageId}`);
  }
}

export async function cancelTrip(tripId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'trips', tripId), {
      status: 'cancelled',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `trips/${tripId}`);
  }
}

export async function removeCancelledTrip(tripId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'trips', tripId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `trips/${tripId}`);
  }
}

export async function removeCancelledPackageListing(packageId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'packages', packageId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `packages/${packageId}`);
  }
}

export async function removeCancelledDelivery(deliveryId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'deliveries', deliveryId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `deliveries/${deliveryId}`);
  }
}

export interface BookTripInput {
  packageTitle: string;
  weightKg: number;
  pickupWindow: string;
  introMessage: string;
}

export async function bookTripAsSender(
  user: User,
  profile: PublicProfile,
  trip: TravelTrip,
  input: BookTripInput,
): Promise<string> {
  if (profile.verificationStatus !== 'verified') {
    throw new Error('Please verify your account before booking space.');
  }
  const deliveryId = generateSafeId('del');
  const weightKg = Math.max(0.5, Math.min(trip.availableSpaceKg || 25, Number(input.weightKg) || 1));
  const baseSubtotal = Math.max(15, Math.round(weightKg * trip.pricePerKgUsd * 100) / 100);
  const platformFeeUsd = Math.round(baseSubtotal * 0.08 * 100) / 100;
  const amountUsd = Math.round((baseSubtotal + platformFeeUsd) * 100) / 100;
  const travelerPayoutUsd = Math.round((amountUsd - platformFeeUsd) * 100) / 100;
  const escrowRef = `ESC-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;

  const deliveryPayload = {
    senderId: user.uid,
    travelerId: trip.travelerId,
    senderName: sanitizeStr(profile.displayName, LIMITS.displayName),
    travelerName: sanitizeStr(trip.travelerName, LIMITS.displayName),
    senderAvatar: sanitizeStr(profile.avatarUrl, LIMITS.avatarUrl),
    travelerAvatar: sanitizeStr(trip.travelerAvatar, LIMITS.avatarUrl),
    tripId: trip.id,
    packageId: '',
    packageTitle: sanitizeStr(input.packageTitle, LIMITS.title),
    originCity: trip.originCity,
    destinationCity: trip.destinationCity,
    weightKg,
    pickupWindow: sanitizeStr(input.pickupWindow || `${trip.departureDate} ${trip.departureTime}`, 80),
    etaLabel: `${trip.arrivalDate} · Est. Arrival`,
    amountUsd,
    platformFeeUsd,
    travelerPayoutUsd,
    escrowStatus: 'funded_in_escrow',
    escrowReference: escrowRef,
    status: 'requested',
    currentLocation: sanitizeStr(trip.pickupArea || trip.originCity, LIMITS.location),
    progressPercent: 10,
    lastCheckpointNote: `Sender funded $${amountUsd.toFixed(2)} into CarryWay Escrow (${escrowRef}). Awaiting traveler confirmation.`,
    senderReviewed: false,
    travelerReviewed: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'deliveries', deliveryId), deliveryPayload);

    await setDoc(doc(db, 'deliveries', deliveryId, 'checkpoints', generateSafeId('chk')), {
      actorId: user.uid,
      deliverySenderId: user.uid,
      deliveryTravelerId: trip.travelerId,
      status: 'requested',
      location: deliveryPayload.currentLocation,
      note: deliveryPayload.lastCheckpointNote,
      createdAt: serverTimestamp(),
    });

    if (input.introMessage.trim()) {
      const cleanIntro = sanitizeStr(input.introMessage, LIMITS.chatText);
      await setDoc(doc(db, 'deliveries', deliveryId, 'messages', generateSafeId('msg')), {
        authorId: user.uid,
        authorName: sanitizeStr(profile.displayName, LIMITS.displayName),
        deliverySenderId: user.uid,
        deliveryTravelerId: trip.travelerId,
        text: cleanIntro,
        createdAt: serverTimestamp(),
      });

      void maybeQueueNewMessageEmail({
        senderId: user.uid,
        senderName: profile.displayName,
        recipientId: trip.travelerId,
        messagePreview: cleanIntro,
        threadKey: `del:${deliveryId}`,
        contextLabel: `${deliveryPayload.packageTitle} (${trip.originCity} → ${trip.destinationCity})`,
      });
    }

    await setDoc(doc(db, 'notifications', generateSafeId('notif')), {
      recipientId: trip.travelerId,
      actorId: user.uid,
      title: `New delivery request: ${trip.originCity} → ${trip.destinationCity}`,
      body: `${profile.displayName} funded $${amountUsd.toFixed(2)} in escrow for "${deliveryPayload.packageTitle}" (${weightKg} kg).`,
      type: 'booking_request',
      relatedId: deliveryId,
      read: false,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `deliveries/${deliveryId}`);
  }

  return deliveryId;
}

export async function claimPackageAsTraveler(
  user: User,
  profile: PublicProfile,
  pkg: PackageListing,
): Promise<string> {
  if (profile.verificationStatus !== 'verified') {
    throw new Error('Please verify your account before accepting a job.');
  }
  const deliveryId = generateSafeId('del');
  const amountUsd = Math.max(5, pkg.offeredFeeUsd);
  const platformFeeUsd = Math.round(amountUsd * 0.08 * 100) / 100;
  const travelerPayoutUsd = Math.round((amountUsd - platformFeeUsd) * 100) / 100;
  const escrowRef = `ESC-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'packages', pkg.id), {
      status: 'matched',
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'deliveries', deliveryId), {
      senderId: pkg.senderId,
      travelerId: user.uid,
      senderName: pkg.senderName,
      travelerName: sanitizeStr(profile.displayName, LIMITS.displayName),
      senderAvatar: pkg.senderAvatar,
      travelerAvatar: sanitizeStr(profile.avatarUrl, LIMITS.avatarUrl),
      tripId: '',
      packageId: pkg.id,
      packageTitle: pkg.title,
      originCity: pkg.originCity,
      destinationCity: pkg.destinationCity,
      weightKg: pkg.weightKg,
      pickupWindow: `${pkg.preferredPickupDate} · ${pkg.preferredPickupWindow}`,
      etaLabel: `Pending Escrow Funding`,
      amountUsd,
      platformFeeUsd,
      travelerPayoutUsd,
      escrowStatus: 'pending_funding',
      escrowReference: escrowRef,
      status: 'accepted',
      currentLocation: pkg.originCity,
      progressPercent: 20,
      lastCheckpointNote: `${profile.displayName} accepted this delivery job. Awaiting sender escrow deposit.`,
      senderReviewed: false,
      travelerReviewed: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await batch.commit();

    await setDoc(doc(db, 'deliveries', deliveryId, 'checkpoints', generateSafeId('chk')), {
      actorId: user.uid,
      deliverySenderId: pkg.senderId,
      deliveryTravelerId: user.uid,
      status: 'accepted',
      location: pkg.originCity,
      note: `${profile.displayName} claimed your listing. Please fund escrow to begin pickup.`,
      createdAt: serverTimestamp(),
    });

    await setDoc(doc(db, 'notifications', generateSafeId('notif')), {
      recipientId: pkg.senderId,
      actorId: user.uid,
      title: `Traveler matched for "${pkg.title}"`,
      body: `${profile.displayName} accepted your ${pkg.originCity} → ${pkg.destinationCity} delivery. Fund escrow to confirm pickup.`,
      type: 'booking_request',
      relatedId: deliveryId,
      read: false,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `deliveries/${deliveryId}`);
  }

  return deliveryId;
}

export async function fundDeliveryEscrow(user: User, delivery: Delivery): Promise<void> {
  const newRef = delivery.escrowReference || `ESC-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
  try {
    await updateDoc(doc(db, 'deliveries', delivery.id), {
      escrowStatus: 'funded_in_escrow',
      escrowReference: newRef,
      updatedAt: serverTimestamp(),
    });

    await setDoc(doc(db, 'deliveries', delivery.id, 'checkpoints', generateSafeId('chk')), {
      actorId: user.uid,
      deliverySenderId: delivery.senderId,
      deliveryTravelerId: delivery.travelerId,
      status: 'accepted',
      location: delivery.currentLocation,
      note: `Sender funded $${delivery.amountUsd.toFixed(2)} into CarryWay Escrow (${newRef}). Ready for pickup.`,
      createdAt: serverTimestamp(),
    });

    await setDoc(doc(db, 'notifications', generateSafeId('notif')), {
      recipientId: delivery.travelerId,
      actorId: user.uid,
      title: `Escrow funded for ${delivery.packageTitle}`,
      body: `$${delivery.amountUsd.toFixed(2)} is locked in escrow (${newRef}). You are cleared to coordinate pickup.`,
      type: 'status_update',
      relatedId: delivery.id,
      read: false,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `deliveries/${delivery.id}`);
  }
}

export async function respondToDeliveryRequest(
  user: User,
  delivery: Delivery,
  decision: 'accepted' | 'rejected',
): Promise<void> {
  const isAccept = decision === 'accepted';
  const note = isAccept
    ? `Traveler accepted delivery request. Ready to coordinate pickup in ${delivery.originCity}.`
    : `Traveler declined request. Escrow funds ($${delivery.amountUsd.toFixed(2)}) automatically refunded to sender.`;

  try {
    await updateDoc(doc(db, 'deliveries', delivery.id), {
      status: decision,
      escrowStatus: isAccept ? delivery.escrowStatus : 'refunded',
      currentLocation: delivery.currentLocation,
      progressPercent: isAccept ? 25 : 0,
      lastCheckpointNote: sanitizeStr(note, LIMITS.checkpointNote),
      updatedAt: serverTimestamp(),
    });

    await setDoc(doc(db, 'deliveries', delivery.id, 'checkpoints', generateSafeId('chk')), {
      actorId: user.uid,
      deliverySenderId: delivery.senderId,
      deliveryTravelerId: delivery.travelerId,
      status: decision,
      location: delivery.currentLocation,
      note: sanitizeStr(note, LIMITS.checkpointNote),
      createdAt: serverTimestamp(),
    });

    await setDoc(doc(db, 'notifications', generateSafeId('notif')), {
      recipientId: delivery.senderId,
      actorId: user.uid,
      title: isAccept
        ? `Request accepted by ${delivery.travelerName}`
        : `Request declined — Escrow refunded`,
      body: note,
      type: 'status_update',
      relatedId: delivery.id,
      read: false,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `deliveries/${delivery.id}`);
  }
}

const PROGRESS_BY_STATUS: Record<string, number> = {
  picked_up: 40,
  in_transit: 65,
  arrived: 85,
  delivered: 92,
};

export async function advanceTrackingCheckpoint(
  user: User,
  delivery: Delivery,
  nextStatus: Extract<DeliveryStatus, 'picked_up' | 'in_transit' | 'arrived' | 'delivered'>,
  location: string,
  note: string,
  etaLabel: string,
): Promise<void> {
  const cleanLoc = sanitizeStr(location || delivery.currentLocation, LIMITS.location);
  const cleanNote = sanitizeStr(note || `Parcel status updated to ${nextStatus.replace('_', ' ')}.`, LIMITS.checkpointNote);
  const cleanEta = sanitizeStr(etaLabel || delivery.etaLabel, 80);
  const progressPercent = PROGRESS_BY_STATUS[nextStatus] ?? delivery.progressPercent;

  try {
    await updateDoc(doc(db, 'deliveries', delivery.id), {
      status: nextStatus,
      currentLocation: cleanLoc,
      progressPercent,
      lastCheckpointNote: cleanNote,
      etaLabel: cleanEta,
      updatedAt: serverTimestamp(),
    });

    await setDoc(doc(db, 'deliveries', delivery.id, 'checkpoints', generateSafeId('chk')), {
      actorId: user.uid,
      deliverySenderId: delivery.senderId,
      deliveryTravelerId: delivery.travelerId,
      status: nextStatus,
      location: cleanLoc,
      note: cleanNote,
      createdAt: serverTimestamp(),
    });

    await setDoc(doc(db, 'notifications', generateSafeId('notif')), {
      recipientId: delivery.senderId,
      actorId: user.uid,
      title: `Parcel update: ${nextStatus.replace('_', ' ')} (${cleanLoc})`,
      body: cleanNote,
      type: 'status_update',
      relatedId: delivery.id,
      read: false,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `deliveries/${delivery.id}`);
  }
}

export async function confirmDeliveryAndReleaseEscrow(
  user: User,
  delivery: Delivery,
): Promise<void> {
  const note = `Sender confirmed safe delivery. Automated escrow payout of $${delivery.travelerPayoutUsd.toFixed(2)} released to ${delivery.travelerName}.`;
  try {
    await updateDoc(doc(db, 'deliveries', delivery.id), {
      status: 'completed',
      escrowStatus: 'released',
      progressPercent: 100,
      lastCheckpointNote: sanitizeStr(note, LIMITS.checkpointNote),
      updatedAt: serverTimestamp(),
    });

    await setDoc(doc(db, 'deliveries', delivery.id, 'checkpoints', generateSafeId('chk')), {
      actorId: user.uid,
      deliverySenderId: delivery.senderId,
      deliveryTravelerId: delivery.travelerId,
      status: 'completed',
      location: delivery.destinationCity,
      note: sanitizeStr(note, LIMITS.checkpointNote),
      createdAt: serverTimestamp(),
    });

    await setDoc(doc(db, 'notifications', generateSafeId('notif')), {
      recipientId: delivery.travelerId,
      actorId: user.uid,
      title: `Escrow released: $${delivery.travelerPayoutUsd.toFixed(2)}`,
      body: `${delivery.senderName} confirmed receipt of "${delivery.packageTitle}". Payout has been released. Please rate and review ${delivery.senderName} to help build trust in the community.`,
      type: 'escrow_release',
      relatedId: delivery.id,
      read: false,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `deliveries/${delivery.id}`);
  }
}

export async function cancelDeliveryBeforePickup(user: User, delivery: Delivery): Promise<void> {
  const note = `Sender cancelled booking prior to pickup. $${delivery.amountUsd.toFixed(2)} refunded from escrow.`;
  try {
    await updateDoc(doc(db, 'deliveries', delivery.id), {
      status: 'cancelled',
      escrowStatus: 'refunded',
      lastCheckpointNote: note,
      updatedAt: serverTimestamp(),
    });

    await setDoc(doc(db, 'deliveries', delivery.id, 'checkpoints', generateSafeId('chk')), {
      actorId: user.uid,
      deliverySenderId: delivery.senderId,
      deliveryTravelerId: delivery.travelerId,
      status: 'cancelled',
      location: delivery.originCity,
      note,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `deliveries/${delivery.id}`);
  }
}

export async function openEscrowDispute(
  user: User,
  delivery: Delivery,
  reason: string,
): Promise<void> {
  const note = sanitizeStr(`Dispute opened: ${reason}`, LIMITS.checkpointNote);
  try {
    await updateDoc(doc(db, 'deliveries', delivery.id), {
      status: 'disputed',
      escrowStatus: 'disputed',
      lastCheckpointNote: note,
      updatedAt: serverTimestamp(),
    });

    await setDoc(doc(db, 'deliveries', delivery.id, 'checkpoints', generateSafeId('chk')), {
      actorId: user.uid,
      deliverySenderId: delivery.senderId,
      deliveryTravelerId: delivery.travelerId,
      status: 'disputed',
      location: delivery.currentLocation,
      note,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `deliveries/${delivery.id}`);
  }
}

export async function adminResolveDispute(
  adminUser: User,
  delivery: Delivery,
  resolution: 'release_to_traveler' | 'refund_sender',
  adminNote: string,
): Promise<void> {
  const isRelease = resolution === 'release_to_traveler';
  const note = sanitizeStr(
    `Admin resolution: ${isRelease ? 'Released escrow to traveler' : 'Refunded escrow to sender'}. ${adminNote}`,
    LIMITS.checkpointNote,
  );

  try {
    await updateDoc(doc(db, 'deliveries', delivery.id), {
      status: isRelease ? 'completed' : 'cancelled',
      escrowStatus: isRelease ? 'released' : 'refunded',
      currentLocation: delivery.currentLocation,
      progressPercent: isRelease ? 100 : delivery.progressPercent,
      lastCheckpointNote: note,
      etaLabel: isRelease ? 'Resolved — Completed' : 'Resolved — Refunded',
      updatedAt: serverTimestamp(),
    });

    await setDoc(doc(db, 'deliveries', delivery.id, 'checkpoints', generateSafeId('chk')), {
      actorId: adminUser.uid,
      deliverySenderId: delivery.senderId,
      deliveryTravelerId: delivery.travelerId,
      status: isRelease ? 'completed' : 'cancelled',
      location: delivery.currentLocation,
      note,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `deliveries/${delivery.id}`);
  }
}

export async function sendChatMessage(
  user: User,
  profile: PublicProfile,
  delivery: Delivery,
  text: string,
): Promise<boolean> {
  const cleanText = sanitizeStr(text, LIMITS.chatText);
  if (!cleanText) return false;

  const msgId = generateSafeId('msg');
  let emailQueued = false;
  try {
    await setDoc(doc(db, 'deliveries', delivery.id, 'messages', msgId), {
      authorId: user.uid,
      authorName: sanitizeStr(profile.displayName, LIMITS.displayName),
      deliverySenderId: delivery.senderId,
      deliveryTravelerId: delivery.travelerId,
      text: cleanText,
      createdAt: serverTimestamp(),
    });

    const isSender = user.uid === delivery.senderId;
    const isTraveler = user.uid === delivery.travelerId;
    if (isSender || isTraveler) {
      try {
        await updateDoc(
          doc(db, 'deliveries', delivery.id),
          isSender
            ? { senderTypingAt: null, senderLastReadAt: serverTimestamp() }
            : { travelerTypingAt: null, travelerLastReadAt: serverTimestamp() },
        );
      } catch {
        // Non-fatal typing/read metadata update
      }
    }

    const recipientId = isSender ? delivery.travelerId : delivery.senderId;
    if (recipientId !== user.uid) {
      await setDoc(doc(db, 'notifications', generateSafeId('notif')), {
        recipientId,
        actorId: user.uid,
        title: `New message from ${profile.displayName}`,
        body: sanitizeStr(cleanText, LIMITS.notifBody),
        type: 'message',
        relatedId: delivery.id,
        read: false,
        createdAt: serverTimestamp(),
      });

      try {
        emailQueued = await maybeQueueNewMessageEmail({
          senderId: user.uid,
          senderName: profile.displayName,
          recipientId,
          messagePreview: cleanText,
          threadKey: `del:${delivery.id}`,
          contextLabel: `${delivery.packageTitle} (${delivery.originCity} → ${delivery.destinationCity})`,
        });
      } catch {
        // Non-fatal email notification error
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `deliveries/${delivery.id}/messages/${msgId}`);
  }
  return emailQueued;
}

export async function submitReview(
  user: User,
  profile: PublicProfile,
  delivery: Delivery,
  rating: number,
  comment: string,
): Promise<void> {
  const isSenderReviewing = user.uid === delivery.senderId;
  const reviewId = generateSafeId('rev');
  const cleanComment = sanitizeStr(comment, LIMITS.reviewComment);
  const clampedRating = Math.max(1, Math.min(5, Math.round(rating)));

  try {
    await setDoc(doc(db, 'reviews', reviewId), {
      deliveryId: delivery.id,
      reviewerId: user.uid,
      reviewerName: sanitizeStr(profile.displayName, LIMITS.displayName),
      revieweeId: isSenderReviewing ? delivery.travelerId : delivery.senderId,
      revieweeName: isSenderReviewing ? delivery.travelerName : delivery.senderName,
      roleReviewed: isSenderReviewing ? 'traveler' : 'sender',
      rating: clampedRating,
      comment: cleanComment,
      visibility: 'public',
      createdAt: serverTimestamp(),
    });

    await updateDoc(
      doc(db, 'deliveries', delivery.id),
      isSenderReviewing
        ? { senderReviewed: true, updatedAt: serverTimestamp() }
        : { travelerReviewed: true, updatedAt: serverTimestamp() },
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `reviews/${reviewId}`);
  }
}

export async function submitIdentityVerification(
  user: User,
  profile: PublicProfile,
  input: {
    documentType: 'passport' | 'drivers_license' | 'national_id';
    documentLast4: string;
    issuingCountry: string;
    documentExpiryDate: string;
    documentFileName: string;
    documentMimeType: VerificationDocumentMimeType;
    documentDataUrl: string;
    selfieConfirmed: boolean;
  },
): Promise<string> {
  const verId = generateSafeId('ver');
  const cleanLast4 = input.documentLast4.replace(/[^a-zA-Z0-9]/g, '').slice(0, 4).padStart(4, '0');
  const cleanExpiry = isValidIsoDate(input.documentExpiryDate)
    ? input.documentExpiryDate.trim()
    : '';

  if (!cleanExpiry) {
    throw new Error('Please enter a valid ID expiry date.');
  }
  if (isIdDateExpired(cleanExpiry)) {
    throw new Error('Your ID expiry date has already passed. Please upload a valid, unexpired ID.');
  }
  if (!input.documentDataUrl || !input.documentMimeType) {
    throw new Error('Please upload a JPG, PNG, or PDF copy of your government ID.');
  }

  try {
    await setDoc(doc(db, 'verifications', verId), {
      userId: user.uid,
      userName: sanitizeStr(profile.displayName, LIMITS.displayName),
      documentType: input.documentType,
      documentLast4: cleanLast4,
      issuingCountry: sanitizeStr(input.issuingCountry, 60),
      documentExpiryDate: cleanExpiry,
      documentFileName: sanitizeStr(input.documentFileName, LIMITS.documentFileName),
      documentMimeType: input.documentMimeType,
      documentDataUrl: input.documentDataUrl.slice(0, LIMITS.documentDataUrl),
      selfieConfirmed: Boolean(input.selfieConfirmed),
      status: 'pending',
      adminNote: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (profile.verificationStatus === 'unverified' || profile.verificationStatus === 'rejected') {
      await updateDoc(doc(db, 'publicProfiles', user.uid), {
        verificationStatus: 'pending',
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `verifications/${verId}`);
  }

  return verId;
}

export async function adminReviewVerification(
  adminUser: User,
  verification: VerificationRequest,
  decision: 'approved' | 'rejected',
  adminNote: string,
): Promise<void> {
  const cleanNote = sanitizeStr(
    adminNote ||
      (decision === 'approved'
        ? 'Government ID and selfie verified.'
        : 'Document mismatch — please resubmit.'),
    LIMITS.adminNote,
  );
  try {
    await updateDoc(doc(db, 'verifications', verification.id), {
      status: decision,
      adminNote: cleanNote,
      updatedAt: serverTimestamp(),
    });

    const profileUpdate: Record<string, unknown> = {
      verificationStatus: decision === 'approved' ? 'verified' : 'rejected',
      updatedAt: serverTimestamp(),
    };
    if (decision === 'approved' && isValidIsoDate(verification.documentExpiryDate)) {
      profileUpdate.idExpiryDate = verification.documentExpiryDate!.trim();
    }

    await updateDoc(doc(db, 'publicProfiles', verification.userId), profileUpdate);

    // Clear previous expiry-notification marker when a new ID is approved
    if (decision === 'approved') {
      try {
        const privRef = doc(db, 'userPrivate', verification.userId);
        const privSnap = await getDoc(privRef);
        if (privSnap.exists()) {
          await updateDoc(privRef, {
            idExpiryNotifiedFor: '',
            updatedAt: serverTimestamp(),
          });
        }
      } catch {
        // Non-fatal (e.g., dummy test profiles without userPrivate docs)
      }
    }

    await setDoc(doc(db, 'notifications', generateSafeId('notif')), {
      recipientId: verification.userId,
      actorId: adminUser.uid,
      title:
        decision === 'approved'
          ? 'Identity verification approved'
          : 'Identity verification requires attention',
      body: cleanNote,
      type: 'verification',
      relatedId: verification.id,
      read: false,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `verifications/${verification.id}`);
  }
}

/**
 * Checks if the signed-in user's approved ID has passed its expiry date.
 * If expired, automatically downgrades verificationStatus to 'unverified',
 * creates an in-app notification, and queues an email with a login button.
 */
export async function expireUserVerificationIfNeeded(
  user: User,
  publicProfile: PublicProfile,
  privateProfile: UserPrivate | null,
): Promise<boolean> {
  if (publicProfile.verificationStatus !== 'verified') return false;
  if (!isIdDateExpired(publicProfile.idExpiryDate)) return false;

  const expiryDate = publicProfile.idExpiryDate!.trim();
  const formattedExpiry = formatIsoDate(expiryDate) || expiryDate;

  try {
    await updateDoc(doc(db, 'publicProfiles', user.uid), {
      verificationStatus: 'unverified',
      updatedAt: serverTimestamp(),
    });

    const alreadyNotified = privateProfile?.idExpiryNotifiedFor === expiryDate;
    if (!alreadyNotified) {
      await setDoc(doc(db, 'notifications', generateSafeId('notif')), {
        recipientId: user.uid,
        actorId: user.uid,
        title: 'Your ID verification has expired',
        body: `Your government ID expired on ${formattedExpiry}. Your account is now unverified — please upload a new ID to re-verify.`,
        type: 'verification',
        relatedId: '',
        read: false,
        createdAt: serverTimestamp(),
      });

      await queueExpiredIdEmail({
        recipientId: user.uid,
        recipientEmail: privateProfile?.email || user.email || undefined,
        recipientName: publicProfile.displayName,
        expiryDate,
        actorId: user.uid,
      });

      try {
        await updateDoc(doc(db, 'userPrivate', user.uid), {
          idExpiryNotifiedFor: expiryDate,
          updatedAt: serverTimestamp(),
        });
      } catch {
        // Non-fatal marker update
      }
    }
    return true;
  } catch (err) {
    console.warn('Unable to expire overdue ID verification:', err);
    return false;
  }
}

/**
 * Admin sweep: checks platform profiles for any verified non-admin users whose ID
 * expiry date has passed, marks them unverified, and queues the expired-ID email.
 */
export async function adminExpireOverdueVerifications(
  adminUser: User,
  profiles: PublicProfile[],
  adminUids: string[],
): Promise<number> {
  const adminSet = new Set(adminUids);
  let expiredCount = 0;

  for (const profile of profiles) {
    if (profile.uid === adminUser.uid || adminSet.has(profile.uid)) continue;
    if (profile.verificationStatus !== 'verified') continue;
    if (!isIdDateExpired(profile.idExpiryDate)) continue;

    const expiryDate = profile.idExpiryDate!.trim();
    const formattedExpiry = formatIsoDate(expiryDate) || expiryDate;

    try {
      await updateDoc(doc(db, 'publicProfiles', profile.uid), {
        verificationStatus: 'unverified',
        updatedAt: serverTimestamp(),
      });
      expiredCount += 1;

      let recipientEmail: string | undefined;
      let alreadyNotified = false;
      const privRef = doc(db, 'userPrivate', profile.uid);
      try {
        const privSnap = await getDoc(privRef);
        if (privSnap.exists()) {
          const privData = privSnap.data() as UserPrivate;
          recipientEmail = privData.email || undefined;
          alreadyNotified = privData.idExpiryNotifiedFor === expiryDate;
        }
      } catch {
        // Dummy/test profiles may not have userPrivate docs
      }

      if (!alreadyNotified) {
        await setDoc(doc(db, 'notifications', generateSafeId('notif')), {
          recipientId: profile.uid,
          actorId: adminUser.uid,
          title: 'Your ID verification has expired',
          body: `Your government ID expired on ${formattedExpiry}. Your account is now unverified — please upload a new ID to re-verify.`,
          type: 'verification',
          relatedId: '',
          read: false,
          createdAt: serverTimestamp(),
        });

        await queueExpiredIdEmail({
          recipientId: profile.uid,
          recipientEmail,
          recipientName: profile.displayName,
          expiryDate,
          actorId: adminUser.uid,
        });

        try {
          const privSnap = await getDoc(privRef);
          if (privSnap.exists()) {
            await updateDoc(privRef, {
              idExpiryNotifiedFor: expiryDate,
              updatedAt: serverTimestamp(),
            });
          }
        } catch {
          // Non-fatal
        }
      }
    } catch {
      // Continue processing remaining profiles
    }
  }

  return expiredCount;
}

export async function updateUserProfileAndSettings(
  uid: string,
  publicData: {
    displayName: string;
    avatarUrl: string;
    homeCity: string;
    bio: string;
    preferredRole: 'sender' | 'traveler';
  },
  privateData: {
    email: string;
    phone: string;
    address: string;
    payoutMethod: string;
    notifyRouteMatches: boolean;
    notifyStatusUpdates: boolean;
    notifyMessages: boolean;
    notifyEscrow: boolean;
  },
): Promise<void> {
  try {
    await updateDoc(doc(db, 'publicProfiles', uid), {
      displayName: sanitizeStr(publicData.displayName, LIMITS.displayName),
      avatarUrl: sanitizeStr(publicData.avatarUrl, LIMITS.avatarUrl),
      homeCity: sanitizeStr(publicData.homeCity, LIMITS.city),
      bio: sanitizeStr(publicData.bio, LIMITS.bio),
      preferredRole: publicData.preferredRole,
      updatedAt: serverTimestamp(),
    });

    await updateDoc(doc(db, 'userPrivate', uid), {
      email: sanitizeStr(privateData.email, 160),
      phone: sanitizeStr(privateData.phone, LIMITS.phone),
      address: sanitizeStr(privateData.address, LIMITS.address),
      payoutMethod: sanitizeStr(privateData.payoutMethod, LIMITS.payoutMethod),
      notifyRouteMatches: Boolean(privateData.notifyRouteMatches),
      notifyStatusUpdates: Boolean(privateData.notifyStatusUpdates),
      notifyMessages: Boolean(privateData.notifyMessages),
      notifyEscrow: Boolean(privateData.notifyEscrow),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `publicProfiles/${uid}`);
  }
}

export async function markNotificationRead(notificationId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'notifications', notificationId), {
      read: true,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `notifications/${notificationId}`);
  }
}

export interface UpdateDeliveryDetailsInput {
  packageTitle: string;
  weightKg: number;
  pickupWindow: string;
  originCity: string;
  destinationCity: string;
  note: string;
}

export async function updateDeliveryDetails(
  user: User,
  delivery: Delivery,
  input: UpdateDeliveryDetailsInput,
): Promise<void> {
  const cleanTitle = sanitizeStr(input.packageTitle, LIMITS.title);
  const cleanOrigin = sanitizeStr(input.originCity, LIMITS.city);
  const cleanDest = sanitizeStr(input.destinationCity, LIMITS.city);
  const cleanPickup = sanitizeStr(input.pickupWindow, 80);
  const cleanWeight = Math.max(0.2, Math.min(100, Number(input.weightKg) || delivery.weightKg));
  const cleanNote = sanitizeStr(
    input.note.trim() || `Sender updated package details (${cleanTitle}, ${cleanWeight} kg, pickup ${cleanPickup}).`,
    LIMITS.checkpointNote,
  );

  try {
    await updateDoc(doc(db, 'deliveries', delivery.id), {
      packageTitle: cleanTitle,
      weightKg: cleanWeight,
      pickupWindow: cleanPickup,
      originCity: cleanOrigin,
      destinationCity: cleanDest,
      lastCheckpointNote: cleanNote,
      updatedAt: serverTimestamp(),
    });

    await setDoc(doc(db, 'deliveries', delivery.id, 'checkpoints', generateSafeId('chk')), {
      actorId: user.uid,
      deliverySenderId: delivery.senderId,
      deliveryTravelerId: delivery.travelerId,
      status: delivery.status,
      location: delivery.currentLocation,
      note: cleanNote,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `deliveries/${delivery.id}`);
  }
}

export interface UpdatePackageInput {
  title: string;
  category: PackageCategory;
  weightKg: number;
  dimensions: string;
  preferredPickupDate: string;
  preferredPickupWindow: string;
  offeredFeeUsd: number;
  notes: string;
}

export async function updatePackageListing(
  packageId: string,
  input: UpdatePackageInput,
): Promise<void> {
  try {
    await updateDoc(doc(db, 'packages', packageId), {
      title: sanitizeStr(input.title, LIMITS.title),
      category: input.category,
      weightKg: Math.max(0.2, Math.min(100, Number(input.weightKg) || 1)),
      dimensions: sanitizeStr(input.dimensions, LIMITS.dimensions),
      preferredPickupDate: sanitizeStr(input.preferredPickupDate, 32),
      preferredPickupWindow: sanitizeStr(input.preferredPickupWindow, 60),
      offeredFeeUsd: Math.max(5, Math.min(5000, Number(input.offeredFeeUsd) || 30)),
      notes: sanitizeStr(input.notes, LIMITS.notes),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `packages/${packageId}`);
  }
}

export interface UpdateTripInput {
  originCity: string;
  destinationCity: string;
  departureDate: string;
  departureTime: string;
  arrivalDate: string;
  transportMode: TransportMode;
  availableSpaceKg: number;
  pricePerKgUsd: number;
  pickupArea: string;
  notes: string;
  status: 'active' | 'full';
}

export async function updateTravelTrip(tripId: string, input: UpdateTripInput): Promise<void> {
  try {
    await updateDoc(doc(db, 'trips', tripId), {
      originCity: sanitizeStr(input.originCity, LIMITS.city),
      destinationCity: sanitizeStr(input.destinationCity, LIMITS.city),
      departureDate: sanitizeStr(input.departureDate, 32),
      departureTime: sanitizeStr(input.departureTime, 20),
      arrivalDate: sanitizeStr(input.arrivalDate, 32),
      transportMode: input.transportMode,
      availableSpaceKg: Math.max(0, Math.min(100, Number(input.availableSpaceKg) || 0)),
      pricePerKgUsd: Math.max(1, Math.min(500, Number(input.pricePerKgUsd) || 10)),
      pickupArea: sanitizeStr(input.pickupArea, LIMITS.pickupArea),
      notes: sanitizeStr(input.notes, LIMITS.notes),
      status: input.status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `trips/${tripId}`);
  }
}

export interface CreateDummyMemberInput {
  role: 'sender' | 'traveler';
  displayName: string;
  homeCity: string;
  bio: string;
  verificationStatus: 'verified' | 'pending' | 'unverified';
  ratingAvg: number;
  createSampleListing: boolean;
  sampleOriginCity?: string;
  sampleDestinationCity?: string;
  sampleDepartureDate?: string;
  sampleSpaceOrWeightKg?: number;
  sampleRateOrFeeUsd?: number;
}

const DUMMY_AVATAR_POOL = [
  GENERATED_ASSETS.avatarJohn,
  GENERATED_ASSETS.avatarSarah,
  GENERATED_ASSETS.avatarPriya,
  GENERATED_ASSETS.avatarMarcus,
];

export async function adminCreateDummyMember(input: CreateDummyMemberInput): Promise<string> {
  const uid = generateSafeId(input.role === 'traveler' ? 'test_traveler' : 'test_sender');
  const cleanName = sanitizeStr(input.displayName, LIMITS.displayName);
  const cleanCity = sanitizeStr(input.homeCity || 'New York', LIMITS.city);
  const cleanBio = sanitizeStr(
    input.bio || `Test ${input.role} account created by Admin for end-to-end testing.`,
    LIMITS.bio,
  );
  const avatarUrl =
    DUMMY_AVATAR_POOL[Math.floor(Math.random() * DUMMY_AVATAR_POOL.length)] ||
    GENERATED_ASSETS.avatarJohn;
  const rating = Math.max(1, Math.min(5, Number(input.ratingAvg) || 4.85));

  const batch = writeBatch(db);
  const now = serverTimestamp();

  batch.set(doc(db, 'publicProfiles', uid), {
    uid,
    displayName: cleanName,
    avatarUrl,
    homeCity: cleanCity,
    bio: cleanBio,
    verificationStatus: input.verificationStatus,
    ratingAvg: rating,
    reviewCount: input.verificationStatus === 'verified' ? 8 : 2,
    completedDeliveries: input.verificationStatus === 'verified' ? 10 : 1,
    preferredRole: input.role,
    isPublic: true,
    createdAt: now,
    updatedAt: now,
  });

  if (input.verificationStatus === 'pending') {
    const verId = generateSafeId('ver');
    const last4 = String(Math.floor(1000 + Math.random() * 9000));
    batch.set(doc(db, 'verifications', verId), {
      userId: uid,
      userName: cleanName,
      documentType: 'passport',
      documentLast4: last4,
      issuingCountry: 'United States',
      selfieConfirmed: true,
      status: 'pending',
      adminNote: '',
      createdAt: now,
      updatedAt: now,
    });
  }

  if (input.createSampleListing) {
    const origin = sanitizeStr(input.sampleOriginCity || cleanCity || 'New York', LIMITS.city);
    const dest = sanitizeStr(input.sampleDestinationCity || 'Toronto', LIMITS.city);
    const dateStr = sanitizeStr(input.sampleDepartureDate || '2026-12-12', 32);

    if (input.role === 'traveler') {
      const tripId = generateSafeId('trip');
      batch.set(doc(db, 'trips', tripId), {
        travelerId: uid,
        travelerName: cleanName,
        travelerAvatar: avatarUrl,
        travelerVerified: input.verificationStatus === 'verified',
        travelerRating: rating,
        originCity: origin,
        destinationCity: dest,
        departureDate: dateStr,
        departureTime: '11:00 AM',
        arrivalDate: dateStr,
        transportMode: 'flight',
        availableSpaceKg: Math.max(1, Math.min(50, Number(input.sampleSpaceOrWeightKg) || 10)),
        pricePerKgUsd: Math.max(5, Math.min(200, Number(input.sampleRateOrFeeUsd) || 11)),
        pickupArea: `${origin} Central / Airport Terminal`,
        notes: `Test route posted for ${cleanName} (${origin} → ${dest}).`,
        status: 'active',
        visibility: 'public',
        createdAt: now,
        updatedAt: now,
      });
    } else {
      const pkgId = generateSafeId('pkg');
      batch.set(doc(db, 'packages', pkgId), {
        senderId: uid,
        senderName: cleanName,
        senderAvatar: avatarUrl,
        senderVerified: input.verificationStatus === 'verified',
        title: `Test Parcel from ${cleanName} (${origin} → ${dest})`,
        category: 'family_care',
        originCity: origin,
        destinationCity: dest,
        weightKg: Math.max(0.5, Math.min(30, Number(input.sampleSpaceOrWeightKg) || 3)),
        dimensions: '30 x 22 x 15 cm',
        preferredPickupDate: dateStr,
        preferredPickupWindow: 'Morning (9:00 AM - 12:00 PM)',
        offeredFeeUsd: Math.max(15, Math.min(1000, Number(input.sampleRateOrFeeUsd) || 45)),
        notes: `Test shipping request created by Admin for ${cleanName}.`,
        status: 'open',
        visibility: 'public',
        createdAt: now,
        updatedAt: now,
      });
    }
  }

  try {
    await batch.commit();
    return uid;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `publicProfiles/${uid}`);
  }
}

export async function adminSeedDummyTestPack(): Promise<{ travelers: number; senders: number }> {
  const batch = writeBatch(db);
  const now = serverTimestamp();

  const dummyTravelers = [
    {
      name: 'Elena Rostova',
      city: 'New York',
      avatar: GENERATED_ASSETS.avatarPriya,
      verified: true,
      rating: 4.94,
      origin: 'New York',
      dest: 'Toronto',
      date: '2026-12-11',
      time: '08:45 AM',
      mode: 'flight' as TransportMode,
      spaceKg: 14,
      rate: 10,
      pickup: 'Upper West Side / JFK Terminal 4',
      bio: 'Frequent flyer on the New York → Toronto route with spare checked baggage allowance.',
    },
    {
      name: 'David Kim',
      city: 'Boston',
      avatar: GENERATED_ASSETS.avatarJohn,
      verified: true,
      rating: 4.89,
      origin: 'Boston',
      dest: 'Toronto',
      date: '2026-12-14',
      time: '01:20 PM',
      mode: 'flight' as TransportMode,
      spaceKg: 9,
      rate: 12,
      pickup: 'Back Bay / Logan Terminal B',
      bio: 'Management consultant flying weekly between Boston Logan and Toronto Pearson.',
    },
    {
      name: 'Mateo Silva',
      city: 'Chicago',
      avatar: GENERATED_ASSETS.avatarMarcus,
      verified: false,
      rating: 4.78,
      origin: 'Chicago',
      dest: 'Montreal',
      date: '2026-12-16',
      time: '06:30 PM',
      mode: 'train' as TransportMode,
      spaceKg: 16,
      rate: 9,
      pickup: 'Chicago Union Station',
      bio: 'Rail commuter with large luggage space suitable for family boxes and winter clothing.',
    },
  ];

  const dummySenders = [
    {
      name: 'Claire Bennett',
      city: 'Toronto',
      avatar: GENERATED_ASSETS.avatarSarah,
      verified: true,
      rating: 4.96,
      origin: 'New York',
      dest: 'Toronto',
      date: '2026-12-11',
      title: 'Brooklyn Bakery Gift Box & Handwritten Notes',
      category: 'gifts' as PackageCategory,
      weightKg: 2.5,
      fee: 42,
      bio: 'Originally from New York, regularly sends sealed treats and gifts to family in Toronto.',
    },
    {
      name: 'Omar Farooq',
      city: 'Toronto',
      avatar: GENERATED_ASSETS.avatarMarcus,
      verified: true,
      rating: 4.87,
      origin: 'Boston',
      dest: 'Toronto',
      date: '2026-12-14',
      title: 'Sealed Engineering Textbooks & Hardcover Notes',
      category: 'documents' as PackageCategory,
      weightKg: 4.0,
      fee: 55,
      bio: 'Graduate researcher shipping reference books between Boston and Toronto campuses.',
    },
    {
      name: 'Hannah Park',
      city: 'Montreal',
      avatar: GENERATED_ASSETS.avatarPriya,
      verified: false,
      rating: 4.82,
      origin: 'Chicago',
      dest: 'Montreal',
      date: '2026-12-16',
      title: 'Winter Wool Coat & Family Care Parcel',
      category: 'clothing' as PackageCategory,
      weightKg: 3.2,
      fee: 48,
      bio: 'Sending seasonal clothing and family care packages across Great Lakes cities.',
    },
  ];

  for (const t of dummyTravelers) {
    const uid = generateSafeId('test_traveler');
    const tripId = generateSafeId('trip');

    batch.set(doc(db, 'publicProfiles', uid), {
      uid,
      displayName: t.name,
      avatarUrl: t.avatar,
      homeCity: t.city,
      bio: t.bio,
      verificationStatus: t.verified ? 'verified' : 'pending',
      ratingAvg: t.rating,
      reviewCount: t.verified ? 12 : 3,
      completedDeliveries: t.verified ? 14 : 3,
      preferredRole: 'traveler',
      isPublic: true,
      createdAt: now,
      updatedAt: now,
    });

    if (!t.verified) {
      batch.set(doc(db, 'verifications', generateSafeId('ver')), {
        userId: uid,
        userName: t.name,
        documentType: 'drivers_license',
        documentLast4: String(Math.floor(1000 + Math.random() * 9000)),
        issuingCountry: 'United States',
        selfieConfirmed: true,
        status: 'pending',
        adminNote: '',
        createdAt: now,
        updatedAt: now,
      });
    }

    batch.set(doc(db, 'trips', tripId), {
      travelerId: uid,
      travelerName: t.name,
      travelerAvatar: t.avatar,
      travelerVerified: t.verified,
      travelerRating: t.rating,
      originCity: t.origin,
      destinationCity: t.dest,
      departureDate: t.date,
      departureTime: t.time,
      arrivalDate: t.date,
      transportMode: t.mode,
      availableSpaceKg: t.spaceKg,
      pricePerKgUsd: t.rate,
      pickupArea: t.pickup,
      notes: `Dummy test route seeded by Admin (${t.origin} → ${t.dest}).`,
      status: 'active',
      visibility: 'public',
      createdAt: now,
      updatedAt: now,
    });
  }

  for (const s of dummySenders) {
    const uid = generateSafeId('test_sender');
    const pkgId = generateSafeId('pkg');

    batch.set(doc(db, 'publicProfiles', uid), {
      uid,
      displayName: s.name,
      avatarUrl: s.avatar,
      homeCity: s.city,
      bio: s.bio,
      verificationStatus: s.verified ? 'verified' : 'unverified',
      ratingAvg: s.rating,
      reviewCount: s.verified ? 9 : 1,
      completedDeliveries: s.verified ? 11 : 1,
      preferredRole: 'sender',
      isPublic: true,
      createdAt: now,
      updatedAt: now,
    });

    batch.set(doc(db, 'packages', pkgId), {
      senderId: uid,
      senderName: s.name,
      senderAvatar: s.avatar,
      senderVerified: s.verified,
      title: s.title,
      category: s.category,
      originCity: s.origin,
      destinationCity: s.dest,
      weightKg: s.weightKg,
      dimensions: '32 x 24 x 16 cm',
      preferredPickupDate: s.date,
      preferredPickupWindow: 'Morning (9:00 AM - 12:00 PM)',
      offeredFeeUsd: s.fee,
      notes: `Dummy test package seeded by Admin for ${s.name}.`,
      status: 'open',
      visibility: 'public',
      createdAt: now,
      updatedAt: now,
    });
  }

  try {
    await batch.commit();
    return { travelers: dummyTravelers.length, senders: dummySenders.length };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'adminSeedDummyTestPack');
  }
}

export async function adminDeleteDummyMember(
  uid: string,
  allTrips: TravelTrip[],
  allPackages: PackageListing[],
  allVerifications: VerificationRequest[],
): Promise<void> {
  const batch = writeBatch(db);
  batch.delete(doc(db, 'publicProfiles', uid));

  for (const t of allTrips) {
    if (t.travelerId === uid) {
      batch.delete(doc(db, 'trips', t.id));
    }
  }
  for (const p of allPackages) {
    if (p.senderId === uid) {
      batch.delete(doc(db, 'packages', p.id));
    }
  }
  for (const v of allVerifications) {
    if (v.userId === uid) {
      batch.delete(doc(db, 'verifications', v.id));
    }
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `publicProfiles/${uid}`);
  }
}

export interface StartConversationInput {
  senderId: string;
  travelerId: string;
  senderName: string;
  travelerName: string;
  senderAvatar: string;
  travelerAvatar: string;
  contextType: ConversationContextType;
  contextId: string;
  contextTitle: string;
  routeLabel: string;
  initialMessage?: string;
}

export async function startOrGetDirectConversation(
  user: User,
  profile: PublicProfile,
  input: StartConversationInput,
  existingConversations: DirectConversation[],
): Promise<string> {
  const existing = existingConversations.find((c) => {
    if (c.contextType !== input.contextType || c.contextId !== input.contextId) {
      return false;
    }
    const exactMatch = c.senderId === input.senderId && c.travelerId === input.travelerId;
    if (exactMatch) return true;
    if (input.contextType === 'general') {
      return c.senderId === input.travelerId && c.travelerId === input.senderId;
    }
    return false;
  });

  if (existing) {
    if (input.initialMessage && input.initialMessage.trim()) {
      await sendDirectMessage(user, profile, existing, input.initialMessage);
    }
    return existing.id;
  }

  const convId = generateSafeId('conv');
  const cleanInitial = input.initialMessage?.trim()
    ? sanitizeStr(input.initialMessage, LIMITS.chatText)
    : '';
  const cleanPreview = cleanInitial
    ? sanitizeStr(cleanInitial, LIMITS.lastMessageText)
    : '';

  const payload = {
    senderId: input.senderId,
    travelerId: input.travelerId,
    senderName: sanitizeStr(input.senderName, LIMITS.displayName),
    travelerName: sanitizeStr(input.travelerName, LIMITS.displayName),
    senderAvatar: sanitizeStr(input.senderAvatar, LIMITS.avatarUrl),
    travelerAvatar: sanitizeStr(input.travelerAvatar, LIMITS.avatarUrl),
    contextType: input.contextType,
    contextId: input.contextId,
    contextTitle: sanitizeStr(input.contextTitle, LIMITS.contextTitle),
    routeLabel: sanitizeStr(input.routeLabel, LIMITS.routeLabel),
    lastMessageText: cleanPreview,
    lastMessageSenderId: cleanInitial ? user.uid : '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'conversations', convId), payload);

    if (cleanInitial) {
      const msgId = generateSafeId('dmsg');
      await setDoc(doc(db, 'conversations', convId, 'messages', msgId), {
        authorId: user.uid,
        authorName: sanitizeStr(profile.displayName, LIMITS.displayName),
        conversationSenderId: input.senderId,
        conversationTravelerId: input.travelerId,
        text: cleanInitial,
        createdAt: serverTimestamp(),
      });

      const recipientId = user.uid === input.senderId ? input.travelerId : input.senderId;
      if (recipientId !== user.uid) {
        await setDoc(doc(db, 'notifications', generateSafeId('notif')), {
          recipientId,
          actorId: user.uid,
          title: `New message from ${sanitizeStr(profile.displayName, 60)}`,
          body: sanitizeStr(cleanInitial, LIMITS.notifBody),
          type: 'message',
          relatedId: convId,
          read: false,
          createdAt: serverTimestamp(),
        });

        try {
          await maybeQueueNewMessageEmail({
            senderId: user.uid,
            senderName: profile.displayName,
            recipientId,
            messagePreview: cleanInitial,
            threadKey: `conv:${convId}`,
            contextLabel: `${payload.contextTitle} (${payload.routeLabel})`,
          });
        } catch {
          // Non-fatal email notification error
        }
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `conversations/${convId}`);
  }

  return convId;
}

export async function sendDirectMessage(
  user: User,
  profile: PublicProfile,
  conversation: DirectConversation,
  text: string,
): Promise<boolean> {
  const cleanText = sanitizeStr(text, LIMITS.chatText);
  if (!cleanText) return false;

  const msgId = generateSafeId('dmsg');
  let emailQueued = false;
  try {
    await setDoc(doc(db, 'conversations', conversation.id, 'messages', msgId), {
      authorId: user.uid,
      authorName: sanitizeStr(profile.displayName, LIMITS.displayName),
      conversationSenderId: conversation.senderId,
      conversationTravelerId: conversation.travelerId,
      text: cleanText,
      createdAt: serverTimestamp(),
    });

    const isSender = user.uid === conversation.senderId;
    const isTraveler = user.uid === conversation.travelerId;
    await updateDoc(doc(db, 'conversations', conversation.id), {
      lastMessageText: sanitizeStr(cleanText, LIMITS.lastMessageText),
      lastMessageSenderId: user.uid,
      ...(isSender
        ? { senderTypingAt: null, senderLastReadAt: serverTimestamp() }
        : isTraveler
          ? { travelerTypingAt: null, travelerLastReadAt: serverTimestamp() }
          : {}),
      updatedAt: serverTimestamp(),
    });

    const recipientId = isSender ? conversation.travelerId : conversation.senderId;
    if (recipientId !== user.uid) {
      await setDoc(doc(db, 'notifications', generateSafeId('notif')), {
        recipientId,
        actorId: user.uid,
        title: `New message from ${sanitizeStr(profile.displayName, 60)}`,
        body: sanitizeStr(cleanText, LIMITS.notifBody),
        type: 'message',
        relatedId: conversation.id,
        read: false,
        createdAt: serverTimestamp(),
      });

      try {
        emailQueued = await maybeQueueNewMessageEmail({
          senderId: user.uid,
          senderName: profile.displayName,
          recipientId,
          messagePreview: cleanText,
          threadKey: `conv:${conversation.id}`,
          contextLabel: `${conversation.contextTitle} (${conversation.routeLabel})`,
        });
      } catch {
        // Non-fatal email notification error
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `conversations/${conversation.id}/messages/${msgId}`);
  }
  return emailQueued;
}

export async function markThreadAsRead(
  kind: 'conversation' | 'delivery',
  threadId: string,
  participantRole: 'sender' | 'traveler',
): Promise<void> {
  const col = kind === 'conversation' ? 'conversations' : 'deliveries';
  const field = participantRole === 'sender' ? 'senderLastReadAt' : 'travelerLastReadAt';
  try {
    await updateDoc(doc(db, col, threadId), {
      [field]: serverTimestamp(),
    });
  } catch {
    // Non-fatal read receipt update
  }
}

export async function updateThreadTypingStatus(
  kind: 'conversation' | 'delivery',
  threadId: string,
  participantRole: 'sender' | 'traveler',
  isTyping: boolean,
): Promise<void> {
  const col = kind === 'conversation' ? 'conversations' : 'deliveries';
  const field = participantRole === 'sender' ? 'senderTypingAt' : 'travelerTypingAt';
  try {
    await updateDoc(doc(db, col, threadId), {
      [field]: isTyping ? serverTimestamp() : null,
    });
  } catch {
    // Non-fatal typing indicator update
  }
}

