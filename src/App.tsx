import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { collection, doc, onSnapshot, query, where } from 'firebase/firestore';
import {
  BarChart3,
  Bell,
  Briefcase,
  Database,
  FileCheck2,
  Lock,
  LogOut,
  Menu,
  MessageSquare,
  Package,
  Plane,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { AdminTab, AdminWorkspace } from './components/AdminWorkspace';
import { Avatar } from './components/Avatar';
import { DeliveryDetailDrawer } from './components/DeliveryDetailDrawer';
import { LandingView } from './components/LandingView';
import { MessagesView } from './components/MessagesView';
import { NotificationsView } from './components/NotificationsView';
import { ProfileSettingsView } from './components/ProfileSettingsView';
import { SenderTab, SenderWorkspace } from './components/SenderWorkspace';
import { SessionTimeoutModal } from './components/SessionTimeoutModal';
import { TravelerTab, TravelerWorkspace } from './components/TravelerWorkspace';
import { UserProfileView } from './components/UserProfileView';
import {
  auth,
  db,
  handleFirestoreError,
  logOutUser,
  OperationType,
  resetUserPassword,
  signInWithEmail,
  signInWithGoogle,
  signUpWithEmail,
} from './firebase';
import {
  adminExpireOverdueVerifications,
  checkIsAdmin,
  ensureUserAccount,
  expireUserVerificationIfNeeded,
  isUserBootstrappedAdmin,
  seedInitialCorridorIfEmpty,
  startOrGetDirectConversation,
} from './services/carrywayService';
import { updateUserPresence } from './services/emailAndPresenceService';
import {
  AppNotification,
  Delivery,
  DirectConversation,
  isIdDateExpired,
  PackageListing,
  PublicProfile,
  Review,
  timestampToMillis,
  TravelTrip,
  UserPrivate,
  VerificationRequest,
  WorkspaceRole,
} from './types/models';

type UtilityView = null | 'messages' | 'notifications' | 'profile';

const SESSION_WARNING_MS = 8 * 60 * 1000; // 8 minutes of inactivity -> show countdown popup
const SESSION_TIMEOUT_MS = 10 * 60 * 1000; // 10 minutes of inactivity -> auto logout
const SESSION_WARNING_SECONDS = Math.round((SESSION_TIMEOUT_MS - SESSION_WARNING_MS) / 1000);
const PRESENCE_HEARTBEAT_INTERVAL_MS = 60 * 1000; // Throttle Firestore presence writes to 1/min when active

interface PendingEmailDeepLink {
  view: 'messages' | 'profile';
  thread?: string;
  reason?: string;
}

function readInitialDeepLink(): PendingEmailDeepLink | null {
  if (typeof window === 'undefined') return null;
  try {
    const params = new URLSearchParams(window.location.search);
    const view = params.get('view');
    const thread = params.get('thread') || undefined;
    const reason = params.get('reason') || undefined;
    if (view === 'messages') {
      return { view: 'messages', thread };
    }
    if (view === 'profile') {
      return { view: 'profile', reason };
    }
  } catch {
    // Ignore malformed query string
  }
  return null;
}

function clearDeepLinkQueryParams() {
  if (typeof window === 'undefined' || !window.location.search) return;
  try {
    const cleanUrl = `${window.location.pathname}${window.location.hash || ''}`;
    window.history.replaceState({}, document.title, cleanUrl);
  } catch {
    // Non-fatal
  }
}

const LAST_PAGE_STORAGE_PREFIX = 'carryway:lastPage:';
const VALID_SENDER_TABS: ReadonlySet<SenderTab> = new Set([
  'find_travelers',
  'my_shipments',
  'my_packages',
]);
const VALID_TRAVELER_TABS: ReadonlySet<TravelerTab> = new Set([
  'deliveries',
  'my_trips',
  'browse_packages',
  'earnings',
]);
const VALID_ADMIN_TABS: ReadonlySet<AdminTab> = new Set([
  'overview',
  'verifications',
  'escrow',
  'directory',
  'test_data',
]);
const VALID_UTILITY_VIEWS: ReadonlySet<NonNullable<UtilityView>> = new Set([
  'messages',
  'notifications',
  'profile',
]);

interface PersistedSessionPage {
  activeRole: WorkspaceRole;
  senderTab: SenderTab;
  travelerTab: TravelerTab;
  adminTab: AdminTab;
  utilityView: UtilityView;
}

function readPersistedSessionPage(uid: string, allowAdmin: boolean): PersistedSessionPage | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(`${LAST_PAGE_STORAGE_PREFIX}${uid}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PersistedSessionPage>;
    const role: WorkspaceRole =
      parsed.activeRole === 'admin' && allowAdmin
        ? 'admin'
        : parsed.activeRole === 'traveler'
          ? 'traveler'
          : 'sender';
    const senderTab: SenderTab =
      parsed.senderTab && VALID_SENDER_TABS.has(parsed.senderTab)
        ? parsed.senderTab
        : 'find_travelers';
    const travelerTab: TravelerTab =
      parsed.travelerTab && VALID_TRAVELER_TABS.has(parsed.travelerTab)
        ? parsed.travelerTab
        : 'deliveries';
    const adminTab: AdminTab =
      parsed.adminTab && VALID_ADMIN_TABS.has(parsed.adminTab) ? parsed.adminTab : 'overview';
    const utilityView: UtilityView =
      parsed.utilityView && VALID_UTILITY_VIEWS.has(parsed.utilityView)
        ? parsed.utilityView
        : null;
    return { activeRole: role, senderTab, travelerTab, adminTab, utilityView };
  } catch {
    return null;
  }
}

function writePersistedSessionPage(uid: string, page: PersistedSessionPage): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(`${LAST_PAGE_STORAGE_PREFIX}${uid}`, JSON.stringify(page));
  } catch {
    // Non-fatal
  }
}

function clearPersistedSessionPage(uid: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(`${LAST_PAGE_STORAGE_PREFIX}${uid}`);
  } catch {
    // Non-fatal
  }
}

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  // User profiles
  const [publicProfile, setPublicProfile] = useState<PublicProfile | null>(null);
  const [privateProfile, setPrivateProfile] = useState<UserPrivate | null>(null);

  // Live Firestore collections
  const [trips, setTrips] = useState<TravelTrip[]>([]);
  const [packages, setPackages] = useState<PackageListing[]>([]);
  const [deliveries, setDeliveries] = useState<Delivery[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [allProfiles, setAllProfiles] = useState<PublicProfile[]>([]);
  const [verifications, setVerifications] = useState<VerificationRequest[]>([]);
  const [conversations, setConversations] = useState<DirectConversation[]>([]);
  const [adminUids, setAdminUids] = useState<string[]>([]);

  // Navigation & role state
  const [activeRole, setActiveRole] = useState<WorkspaceRole>('sender');
  const [senderTab, setSenderTab] = useState<SenderTab>('find_travelers');
  const [travelerTab, setTravelerTab] = useState<TravelerTab>('deliveries');
  const [adminTab, setAdminTab] = useState<AdminTab>('overview');
  const [utilityView, setUtilityView] = useState<UtilityView>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Modals, Drawer, ID expiry alert & Messages deep-link
  const [selectedDeliveryId, setSelectedDeliveryId] = useState<string | null>(null);
  const [viewingUserId, setViewingUserId] = useState<string | null>(null);
  const [pendingMessageThreadKey, setPendingMessageThreadKey] = useState<string | null>(null);
  const [pendingTripDetailsId, setPendingTripDetailsId] = useState<string | null>(null);
  const [pendingPackageDetailsId, setPendingPackageDetailsId] = useState<string | null>(null);
  const [showCreatePackageModal, setShowCreatePackageModal] = useState(false);
  const [showCreateTripModal, setShowCreateTripModal] = useState(false);
  const [idExpiredBanner, setIdExpiredBanner] = useState(false);

  // Session inactivity timeout state (10-min logout, 8th-min warning popup)
  const [showTimeoutWarning, setShowTimeoutWarning] = useState(false);
  const [timeoutRemainingSec, setTimeoutRemainingSec] = useState(SESSION_WARNING_SECONDS);
  const lastActivityMsRef = useRef<number>(Date.now());
  const lastPresenceWriteMsRef = useRef<number>(0);
  const lastPointerPosRef = useRef<{ x: number; y: number } | null>(null);
  const timeoutTriggeredRef = useRef(false);
  const pendingDeepLinkRef = useRef<PendingEmailDeepLink | null>(readInitialDeepLink());
  const adminSweepDoneKeyRef = useRef<string>('');

  const resetSessionNavigationAndData = useCallback(() => {
    setActiveRole('sender');
    setSenderTab('find_travelers');
    setTravelerTab('deliveries');
    setAdminTab('overview');
    setUtilityView(null);
    setViewingUserId(null);
    setMobileMenuOpen(false);
    setSelectedDeliveryId(null);
    setPendingMessageThreadKey(null);
    setPendingTripDetailsId(null);
    setPendingPackageDetailsId(null);
    setShowCreatePackageModal(false);
    setShowCreateTripModal(false);
    setIdExpiredBanner(false);
    setShowTimeoutWarning(false);
    setTimeoutRemainingSec(SESSION_WARNING_SECONDS);
    setDeliveries([]);
    setNotifications([]);
    setConversations([]);
    setVerifications([]);
    setAdminUids([]);
    adminSweepDoneKeyRef.current = '';
  }, []);

  const handleSignOut = useCallback(async (reason?: 'timeout') => {
    const uid = auth.currentUser?.uid;
    if (uid) {
      clearPersistedSessionPage(uid);
      await updateUserPresence(uid, false);
    }
    setShowTimeoutWarning(false);
    await logOutUser();
    if (reason === 'timeout') {
      setAuthError(null);
      setAuthNotice(
        'Your session timed out after 10 minutes of inactivity. Please sign in again to continue.',
      );
    }
  }, []);

  // Auth lifecycle
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      if (!user || !user.emailVerified) {
        setCurrentUser(null);
        setIsAdmin(false);
        setPublicProfile(null);
        setPrivateProfile(null);
        resetSessionNavigationAndData();
        setAuthReady(true);
        return;
      }

      // Reset any prior user's view/tabs before initializing the newly signed-in user
      resetSessionNavigationAndData();
      setAuthReady(false);
      setCurrentUser(user);
      timeoutTriggeredRef.current = false;
      lastActivityMsRef.current = Date.now();
      lastPresenceWriteMsRef.current = Date.now();

      try {
        const adminFlag = await checkIsAdmin(user);
        setIsAdmin(adminFlag);
        const { publicProfile: pub, privateProfile: priv } = await ensureUserAccount(user);
        setPublicProfile(pub);
        setPrivateProfile(priv);

        // Restore last active page in this session, or fall back to user's default role
        const persisted = readPersistedSessionPage(user.uid, adminFlag);
        const defaultRole: WorkspaceRole = adminFlag
          ? 'admin'
          : pub.preferredRole === 'traveler'
            ? 'traveler'
            : 'sender';
        setActiveRole(persisted?.activeRole ?? defaultRole);
        setSenderTab(persisted?.senderTab ?? 'find_travelers');
        setTravelerTab(persisted?.travelerTab ?? 'deliveries');
        setAdminTab(persisted?.adminTab ?? 'overview');

        // Honor email deep links (?view=messages&thread=... or ?view=profile&reason=id_expired)
        const deepLink = pendingDeepLinkRef.current;
        if (deepLink) {
          pendingDeepLinkRef.current = null;
          clearDeepLinkQueryParams();
          if (deepLink.view === 'messages') {
            if (deepLink.thread) {
              setPendingMessageThreadKey(deepLink.thread);
            }
            setUtilityView('messages');
          } else if (deepLink.view === 'profile') {
            if (deepLink.reason === 'id_expired' && !adminFlag) {
              setIdExpiredBanner(true);
            }
            setUtilityView('profile');
          }
        } else {
          setUtilityView(persisted?.utilityView ?? null);
        }

        // Mark user online in presence tracker
        void updateUserPresence(user.uid, true);

        if (adminFlag) {
          await seedInitialCorridorIfEmpty(user, pub);
        } else if (pub.verificationStatus === 'verified' && isIdDateExpired(pub.idExpiryDate)) {
          const expired = await expireUserVerificationIfNeeded(user, pub, priv);
          if (expired) {
            setIdExpiredBanner(true);
          }
        }
      } catch (err) {
        console.error('Account initialization error:', err);
        setAuthError(
          err instanceof Error ? err.message : 'Unable to initialize your CarryWay account.',
        );
      } finally {
        setAuthReady(true);
      }
    });

    return () => unsub();
  }, [resetSessionNavigationAndData]);

  // Periodic ID expiry check for signed-in non-admin users (handles expiry crossing midnight while logged in)
  useEffect(() => {
    if (!authReady || !currentUser || !publicProfile || isAdmin) return;

    const checkSelfExpiry = () => {
      if (
        publicProfile.verificationStatus === 'verified' &&
        isIdDateExpired(publicProfile.idExpiryDate)
      ) {
        void expireUserVerificationIfNeeded(currentUser, publicProfile, privateProfile).then(
          (expired) => {
            if (expired) setIdExpiredBanner(true);
          },
        );
      }
    };

    checkSelfExpiry();
    const timer = window.setInterval(checkSelfExpiry, 60 * 1000);
    return () => window.clearInterval(timer);
  }, [authReady, currentUser, publicProfile, privateProfile, isAdmin]);

  // Admin sweep: auto-unverify any non-admin users whose ID expiry date has passed and trigger email
  useEffect(() => {
    if (!authReady || !currentUser || !isAdmin || allProfiles.length === 0) return;

    const overdueIds = allProfiles
      .filter(
        (p) =>
          p.uid !== currentUser.uid &&
          !adminUids.includes(p.uid) &&
          p.verificationStatus === 'verified' &&
          isIdDateExpired(p.idExpiryDate),
      )
      .map((p) => `${p.uid}:${p.idExpiryDate}`)
      .sort()
      .join(',');

    if (!overdueIds || adminSweepDoneKeyRef.current === overdueIds) return;
    adminSweepDoneKeyRef.current = overdueIds;
    void adminExpireOverdueVerifications(currentUser, allProfiles, adminUids);
  }, [authReady, currentUser, isAdmin, allProfiles, adminUids]);

  // Session inactivity timeout (10 mins) + 8th-min warning popup + user presence activity tracking
  useEffect(() => {
    if (!authReady || !currentUser) return;

    const uid = currentUser.uid;
    lastActivityMsRef.current = Date.now();
    timeoutTriggeredRef.current = false;
    setShowTimeoutWarning(false);
    setTimeoutRemainingSec(SESSION_WARNING_SECONDS);

    const recordActivity = (e?: Event) => {
      if (timeoutTriggeredRef.current) return;

      // Ignore synthetic mousemove/pointermove events where cursor coordinates did not actually change
      if (e && (e.type === 'mousemove' || e.type === 'pointermove')) {
        const me = e as MouseEvent;
        const prev = lastPointerPosRef.current;
        if (prev && prev.x === me.clientX && prev.y === me.clientY) {
          return;
        }
        lastPointerPosRef.current = { x: me.clientX, y: me.clientY };
      }

      const now = Date.now();
      lastActivityMsRef.current = now;
      setShowTimeoutWarning(false);
      setTimeoutRemainingSec(SESSION_WARNING_SECONDS);

      if (now - lastPresenceWriteMsRef.current >= PRESENCE_HEARTBEAT_INTERVAL_MS) {
        lastPresenceWriteMsRef.current = now;
        void updateUserPresence(uid, true);
      }
    };

    const checkInactivity = () => {
      if (timeoutTriggeredRef.current) return;
      const elapsed = Date.now() - lastActivityMsRef.current;
      if (elapsed >= SESSION_TIMEOUT_MS) {
        timeoutTriggeredRef.current = true;
        setShowTimeoutWarning(false);
        void handleSignOut('timeout');
        return;
      }
      if (elapsed >= SESSION_WARNING_MS) {
        const remaining = Math.max(0, Math.ceil((SESSION_TIMEOUT_MS - elapsed) / 1000));
        setTimeoutRemainingSec(remaining);
        setShowTimeoutWarning(true);
      } else {
        setShowTimeoutWarning(false);
      }
    };

    const activityEvents: Array<keyof WindowEventMap> = [
      'mousemove',
      'mousedown',
      'pointermove',
      'pointerdown',
      'touchstart',
      'touchmove',
      'keydown',
      'wheel',
      'scroll',
    ];

    for (const evt of activityEvents) {
      window.addEventListener(evt, recordActivity, { passive: true, capture: true });
    }

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        checkInactivity();
      }
    };
    const handlePageHide = () => {
      void updateUserPresence(uid, false);
    };
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('beforeunload', handlePageHide);

    const intervalId = window.setInterval(checkInactivity, 1000);

    return () => {
      for (const evt of activityEvents) {
        window.removeEventListener(evt, recordActivity, { capture: true });
      }
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('beforeunload', handlePageHide);
      window.clearInterval(intervalId);
    };
  }, [authReady, currentUser, handleSignOut]);

  // Real-time Firestore listeners (strictly gated on authReady && currentUser)
  useEffect(() => {
    if (!authReady || !currentUser) return;
    const uid = currentUser.uid;
    const unsubs: Array<() => void> = [];

    // 1. Own Public Profile
    unsubs.push(
      onSnapshot(
        doc(db, 'publicProfiles', uid),
        (snap) => {
          if (snap.exists()) setPublicProfile(snap.data() as PublicProfile);
        },
        (err) => handleFirestoreError(err, OperationType.GET, `publicProfiles/${uid}`),
      ),
    );

    // 2. Own Private Profile (PII-isolated)
    unsubs.push(
      onSnapshot(
        doc(db, 'userPrivate', uid),
        (snap) => {
          if (snap.exists()) setPrivateProfile(snap.data() as UserPrivate);
        },
        (err) => handleFirestoreError(err, OperationType.GET, `userPrivate/${uid}`),
      ),
    );

    // 3. Public Active Trips
    unsubs.push(
      onSnapshot(
        query(collection(db, 'trips'), where('visibility', '==', 'public')),
        (snap) => {
          const list = snap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<TravelTrip, 'id'>) }))
            .sort((a, b) => a.departureDate.localeCompare(b.departureDate));
          setTrips(list);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'trips'),
      ),
    );

    // 4. Public Package Listings
    unsubs.push(
      onSnapshot(
        query(collection(db, 'packages'), where('visibility', '==', 'public')),
        (snap) => {
          const list = snap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<PackageListing, 'id'>) }))
            .sort((a, b) => timestampToMillis(b.createdAt) - timestampToMillis(a.createdAt));
          setPackages(list);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'packages'),
      ),
    );

    // 5. Public Reviews
    unsubs.push(
      onSnapshot(
        query(collection(db, 'reviews'), where('visibility', '==', 'public')),
        (snap) => {
          const list = snap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<Review, 'id'>) }))
            .sort((a, b) => timestampToMillis(b.createdAt) - timestampToMillis(a.createdAt));
          setReviews(list);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'reviews'),
      ),
    );

    // 6. Real-Time User Notifications
    unsubs.push(
      onSnapshot(
        query(collection(db, 'notifications'), where('recipientId', '==', uid)),
        (snap) => {
          const list = snap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<AppNotification, 'id'>) }))
            .sort((a, b) => timestampToMillis(b.createdAt) - timestampToMillis(a.createdAt));
          setNotifications(list);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'notifications'),
      ),
    );

    // 6B. Public non-PII profiles (for member details on Find Travelers / Package Requests / Admin)
    unsubs.push(
      onSnapshot(
        query(collection(db, 'publicProfiles'), where('isPublic', '==', true)),
        (snap) => {
          setAllProfiles(snap.docs.map((d) => d.data() as PublicProfile));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'publicProfiles'),
      ),
    );

    // 6C. Direct Conversations (Sender + Traveler threads, Pillar 8 compliant)
    let senderConvMap = new Map<string, DirectConversation>();
    let travelerConvMap = new Map<string, DirectConversation>();

    const mergeConversations = () => {
      const merged = new Map<string, DirectConversation>([...senderConvMap, ...travelerConvMap]);
      const list = Array.from(merged.values()).sort(
        (a, b) => timestampToMillis(b.updatedAt) - timestampToMillis(a.updatedAt),
      );
      setConversations(list);
    };

    unsubs.push(
      onSnapshot(
        query(collection(db, 'conversations'), where('senderId', '==', uid)),
        (snap) => {
          senderConvMap = new Map(
            snap.docs.map((d) => [
              d.id,
              { id: d.id, ...(d.data() as Omit<DirectConversation, 'id'>) },
            ]),
          );
          mergeConversations();
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'conversations'),
      ),
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'conversations'), where('travelerId', '==', uid)),
        (snap) => {
          travelerConvMap = new Map(
            snap.docs.map((d) => [
              d.id,
              { id: d.id, ...(d.data() as Omit<DirectConversation, 'id'>) },
            ]),
          );
          mergeConversations();
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'conversations'),
      ),
    );

    // 7. Deliveries (Admin sees all; regular user subscribes to own sender + traveler deliveries)
    if (isAdmin) {
      unsubs.push(
        onSnapshot(
          collection(db, 'deliveries'),
          (snap) => {
            const list = snap.docs
              .map((d) => ({ id: d.id, ...(d.data() as Omit<Delivery, 'id'>) }))
              .sort((a, b) => timestampToMillis(b.updatedAt) - timestampToMillis(a.updatedAt));
            setDeliveries(list);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'deliveries'),
        ),
      );

      unsubs.push(
        onSnapshot(
          collection(db, 'verifications'),
          (snap) => {
            const list = snap.docs
              .map((d) => ({ id: d.id, ...(d.data() as Omit<VerificationRequest, 'id'>) }))
              .sort((a, b) => timestampToMillis(b.createdAt) - timestampToMillis(a.createdAt));
            setVerifications(list);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'verifications'),
        ),
      );

      if (isUserBootstrappedAdmin(currentUser)) {
        unsubs.push(
          onSnapshot(
            collection(db, 'admins'),
            (snap) => {
              setAdminUids(snap.docs.map((d) => d.id));
            },
            (err) => handleFirestoreError(err, OperationType.LIST, 'admins'),
          ),
        );
      }
    } else {
      let senderMap = new Map<string, Delivery>();
      let travelerMap = new Map<string, Delivery>();

      const mergeDeliveries = () => {
        const merged = new Map<string, Delivery>([...senderMap, ...travelerMap]);
        const list = Array.from(merged.values()).sort(
          (a, b) => timestampToMillis(b.updatedAt) - timestampToMillis(a.updatedAt),
        );
        setDeliveries(list);
      };

      unsubs.push(
        onSnapshot(
          query(collection(db, 'deliveries'), where('senderId', '==', uid)),
          (snap) => {
            senderMap = new Map(
              snap.docs.map((d) => [d.id, { id: d.id, ...(d.data() as Omit<Delivery, 'id'>) }]),
            );
            mergeDeliveries();
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'deliveries'),
        ),
      );

      unsubs.push(
        onSnapshot(
          query(collection(db, 'deliveries'), where('travelerId', '==', uid)),
          (snap) => {
            travelerMap = new Map(
              snap.docs.map((d) => [d.id, { id: d.id, ...(d.data() as Omit<Delivery, 'id'>) }]),
            );
            mergeDeliveries();
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'deliveries'),
        ),
      );
    }

    return () => {
      unsubs.forEach((fn) => fn());
    };
  }, [authReady, currentUser, isAdmin]);

  const selectedDelivery = useMemo(
    () => deliveries.find((d) => d.id === selectedDeliveryId) || null,
    [deliveries, selectedDeliveryId],
  );

  const unreadNotifications = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications],
  );

  const pendingTravelerRequests = useMemo(
    () =>
      currentUser
        ? deliveries.filter((d) => d.travelerId === currentUser.uid && d.status === 'requested')
            .length
        : 0,
    [deliveries, currentUser],
  );

  const totalThreadsCount = useMemo(() => {
    if (!currentUser) return 0;
    const convCount = conversations.filter(
      (c) => c.senderId === currentUser.uid || c.travelerId === currentUser.uid,
    ).length;
    const delCount = deliveries.filter(
      (d) => d.senderId === currentUser.uid || d.travelerId === currentUser.uid,
    ).length;
    return convCount + delCount;
  }, [conversations, deliveries, currentUser]);

  const handleSignIn = async () => {
    setSigningIn(true);
    setAuthError(null);
    setAuthNotice(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to complete Google sign-in.';
      setAuthError(msg);
    } finally {
      setSigningIn(false);
    }
  };

  const formatEmailAuthError = (err: unknown): string => {
    if (err && typeof err === 'object' && 'code' in err) {
      const code = String((err as { code?: unknown }).code);
      if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
        return 'Invalid email or password. Please check your credentials and try again.';
      }
      if (code === 'auth/email-already-in-use') {
        return 'An account with this email already exists. Try signing in instead.';
      }
      if (code === 'auth/weak-password') {
        return 'Password must be at least 6 characters long.';
      }
      if (code === 'auth/invalid-email') {
        return 'Please enter a valid email address.';
      }
      if (code === 'auth/operation-not-allowed') {
        return 'Email/password sign-in is not enabled in Firebase Authentication yet.';
      }
    }
    return err instanceof Error ? err.message : 'Unable to complete email sign-in.';
  };

  const handleEmailSignIn = async (
    email: string,
    password: string,
    mode: 'signin' | 'signup',
    fullName?: string,
  ): Promise<boolean> => {
    setSigningIn(true);
    setAuthError(null);
    setAuthNotice(null);
    try {
      if (mode === 'signup') {
        await signUpWithEmail(email, password, fullName);
        await logOutUser().catch(() => undefined);
        setAuthNotice(
          `Account created! We sent a verification link to ${email.trim()}. Please verify your email, then sign in.`,
        );
        return true;
      }

      const cred = await signInWithEmail(email, password);
      if (!cred.user.emailVerified) {
        await logOutUser().catch(() => undefined);
        setAuthError(
          `Please verify your email (${cred.user.email ?? email.trim()}) before signing in — check your inbox for the verification link.`,
        );
        return false;
      }
      return true;
    } catch (err) {
      setAuthError(formatEmailAuthError(err));
      return false;
    } finally {
      setSigningIn(false);
    }
  };

  const handlePasswordReset = async (email: string): Promise<boolean> => {
    setSigningIn(true);
    setAuthError(null);
    setAuthNotice(null);
    try {
      await resetUserPassword(email);
      setAuthNotice(
        `Password reset email sent to ${email.trim()}. Check your inbox (and spam folder) to set a new password.`,
      );
      return true;
    } catch (err) {
      setAuthError(formatEmailAuthError(err));
      return false;
    } finally {
      setSigningIn(false);
    }
  };

  // Persist active workspace page within the current browser session
  useEffect(() => {
    if (!authReady || !currentUser || !publicProfile || !privateProfile) return;
    writePersistedSessionPage(currentUser.uid, {
      activeRole,
      senderTab,
      travelerTab,
      adminTab,
      utilityView,
    });
  }, [
    authReady,
    currentUser,
    publicProfile,
    privateProfile,
    activeRole,
    senderTab,
    travelerTab,
    adminTab,
    utilityView,
  ]);

  const handleRoleSwitch = (role: WorkspaceRole) => {
    setActiveRole(role);
    setUtilityView(null);
    setMobileMenuOpen(false);
  };

  const handleGoHome = () => {
    if (currentUser) {
      const persisted = readPersistedSessionPage(currentUser.uid, isAdmin);
      if (persisted) {
        setActiveRole(persisted.activeRole);
        setSenderTab(persisted.senderTab);
        setTravelerTab(persisted.travelerTab);
        setAdminTab(persisted.adminTab);
        setUtilityView(persisted.utilityView);
      }
    }
    setSelectedDeliveryId(null);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const viewingUserProfile = useMemo(() => {
    if (!viewingUserId) return null;
    if (publicProfile && viewingUserId === publicProfile.uid) return publicProfile;
    return allProfiles.find((p) => p.uid === viewingUserId) || null;
  }, [viewingUserId, allProfiles, publicProfile]);

  const handleViewUserProfile = useCallback((uid: string) => {
    if (!uid) return;
    setSelectedDeliveryId(null);
    setViewingUserId(uid);
  }, []);

  useEffect(() => {
    setViewingUserId(null);
  }, [activeRole, senderTab, travelerTab, adminTab, utilityView]);

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-center space-y-2">
          <p className="font-display text-xl font-bold text-slate-900">CarryWay</p>
          <p className="text-sm text-slate-500">Connecting to your workspace...</p>
        </div>
      </div>
    );
  }

  if (!currentUser || !publicProfile || !privateProfile) {
    return (
      <LandingView
        onSignIn={handleSignIn}
        onEmailSignIn={handleEmailSignIn}
        onResetPassword={handlePasswordReset}
        onClearAuthError={() => {
          setAuthError(null);
          setAuthNotice(null);
        }}
        signingIn={signingIn}
        authError={authError}
        authNotice={authNotice}
      />
    );
  }

  const isOwner = isUserBootstrappedAdmin(currentUser);

  const timeoutModal = showTimeoutWarning ? (
    <SessionTimeoutModal
      remainingSeconds={timeoutRemainingSec}
      totalWarningSeconds={SESSION_WARNING_SECONDS}
      onStaySignedIn={() => {
        lastActivityMsRef.current = Date.now();
        setShowTimeoutWarning(false);
        setTimeoutRemainingSec(SESSION_WARNING_SECONDS);
        void updateUserPresence(currentUser.uid, true);
      }}
      onLogOutNow={() => void handleSignOut()}
    />
  ) : null;

  const breadcrumbLabel = (() => {
    if (viewingUserProfile) return `Member Profile / ${viewingUserProfile.displayName}`;
    if (utilityView === 'messages') return 'Messages';
    if (utilityView === 'notifications') return 'Notifications';
    if (utilityView === 'profile') return 'Profile & Settings';
    if (activeRole === 'sender') {
      const map: Record<SenderTab, string> = {
        find_travelers: 'Sender / Find Travelers',
        my_packages: 'Sender / My Packages',
        my_shipments: 'Sender / My Shipments',
      };
      return map[senderTab];
    }
    if (activeRole === 'traveler') {
      const map: Record<TravelerTab, string> = {
        deliveries: 'Traveler / Jobs & Incoming Requests',
        browse_packages: 'Traveler / Browse Package Requests',
        my_trips: 'Traveler / My Travel Routes',
        earnings: 'Traveler / Earnings Report',
      };
      return map[travelerTab];
    }
    const map: Record<AdminTab, string> = {
      overview: 'Admin / Operations Overview',
      verifications: 'Admin / Verification Queue',
      escrow: 'Admin / Escrow & Disputes',
      directory: 'Admin / Member Directory',
      test_data: 'Admin / Dummy Test Data',
    };
    return map[adminTab];
  })();

  const sidebarContent = (
    <div className="h-full flex flex-col bg-[#0B192C] text-white border-r border-white/10">
      {/* Brand Wordmark */}
      <div className="h-16 px-6 border-b border-white/10 flex items-center justify-between">
        <button
          type="button"
          onClick={handleGoHome}
          title="Return to active workspace page"
          className="font-display text-[1.375rem] font-extrabold tracking-[-0.03em] text-white hover:text-blue-200 transition-colors duration-150 text-left cursor-pointer"
        >
          CarryWay
        </button>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden p-1.5 text-slate-300 hover:text-white cursor-pointer"
          aria-label="Close navigation menu"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Multi-Role Switcher */}
      <div className="px-4 py-4 border-b border-white/10">
        <p className="px-1 text-[13px] font-medium text-slate-400 mb-2">Workspace role</p>
        <div
          className={`grid gap-1 p-1 bg-[#12243D] border border-white/10 rounded-xl ${
            isAdmin ? 'grid-cols-3' : 'grid-cols-2'
          }`}
        >
          <button
            type="button"
            onClick={() => handleRoleSwitch('sender')}
            className={`py-2 ${
              isAdmin ? 'px-1.5 text-[13px]' : 'px-3 text-[14px]'
            } font-semibold rounded-lg transition-[background-color,color] duration-150 whitespace-nowrap cursor-pointer ${
              activeRole === 'sender'
                ? 'bg-white text-[#0B192C] shadow-xs'
                : 'text-slate-300 hover:text-white hover:bg-white/6'
            }`}
          >
            Sender
          </button>
          <button
            type="button"
            onClick={() => handleRoleSwitch('traveler')}
            className={`py-2 ${
              isAdmin ? 'px-1.5 text-[13px]' : 'px-3 text-[14px]'
            } font-semibold rounded-lg transition-[background-color,color] duration-150 whitespace-nowrap cursor-pointer ${
              activeRole === 'traveler'
                ? 'bg-white text-[#0B192C] shadow-xs'
                : 'text-slate-300 hover:text-white hover:bg-white/6'
            }`}
          >
            Traveler
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={() => handleRoleSwitch('admin')}
              className={`py-2 px-1.5 text-[13px] font-semibold rounded-lg transition-[background-color,color] duration-150 whitespace-nowrap cursor-pointer ${
                activeRole === 'admin'
                  ? 'bg-white text-[#0B192C] shadow-xs'
                  : 'text-slate-300 hover:text-white hover:bg-white/6'
              }`}
            >
              Admin
            </button>
          )}
        </div>
      </div>

      {/* Role-Contextual Navigation */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {activeRole === 'sender' && (
          <>
            <p className="px-3 pt-1 pb-1.5 text-[13px] font-medium text-slate-400">Sender</p>
            <button
              type="button"
              onClick={() => {
                setUtilityView(null);
                setSenderTab('find_travelers');
                setMobileMenuOpen(false);
              }}
              className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-[14px] font-medium transition-colors duration-150 cursor-pointer ${
                utilityView === null && senderTab === 'find_travelers'
                  ? 'bg-[#154EC1] text-white'
                  : 'text-slate-300 hover:bg-white/8 hover:text-white'
              }`}
            >
              <Search className="w-4 h-4 shrink-0" />
              <span>Travelers</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setUtilityView(null);
                setSenderTab('my_packages');
                setMobileMenuOpen(false);
              }}
              className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-[14px] font-medium transition-colors duration-150 cursor-pointer ${
                utilityView === null && senderTab === 'my_packages'
                  ? 'bg-[#154EC1] text-white'
                  : 'text-slate-300 hover:bg-white/8 hover:text-white'
              }`}
            >
              <Briefcase className="w-4 h-4 shrink-0" />
              <span>My packages</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setUtilityView(null);
                setSenderTab('my_shipments');
                setMobileMenuOpen(false);
              }}
              className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-[14px] font-medium transition-colors duration-150 cursor-pointer ${
                utilityView === null && senderTab === 'my_shipments'
                  ? 'bg-[#154EC1] text-white'
                  : 'text-slate-300 hover:bg-white/8 hover:text-white'
              }`}
            >
              <Package className="w-4 h-4 shrink-0" />
              <span>My shipments</span>
            </button>
          </>
        )}

        {activeRole === 'traveler' && (
          <>
            <p className="px-3 pt-1 pb-1.5 text-[13px] font-medium text-slate-400">Traveler</p>
            <button
              type="button"
              onClick={() => {
                setUtilityView(null);
                setTravelerTab('browse_packages');
                setMobileMenuOpen(false);
              }}
              className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-[14px] font-medium transition-colors duration-150 cursor-pointer ${
                utilityView === null && travelerTab === 'browse_packages'
                  ? 'bg-[#154EC1] text-white'
                  : 'text-slate-300 hover:bg-white/8 hover:text-white'
              }`}
            >
              <Package className="w-4 h-4 shrink-0" />
              <span>Package requests</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setUtilityView(null);
                setTravelerTab('my_trips');
                setMobileMenuOpen(false);
              }}
              className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-[14px] font-medium transition-colors duration-150 cursor-pointer ${
                utilityView === null && travelerTab === 'my_trips'
                  ? 'bg-[#154EC1] text-white'
                  : 'text-slate-300 hover:bg-white/8 hover:text-white'
              }`}
            >
              <Plane className="w-4 h-4 shrink-0" />
              <span>My travel routes</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setUtilityView(null);
                setTravelerTab('earnings');
                setMobileMenuOpen(false);
              }}
              className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-[14px] font-medium transition-colors duration-150 cursor-pointer ${
                utilityView === null && travelerTab === 'earnings'
                  ? 'bg-[#154EC1] text-white'
                  : 'text-slate-300 hover:bg-white/8 hover:text-white'
              }`}
            >
              <BarChart3 className="w-4 h-4 shrink-0" />
              <span>Earnings report</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setUtilityView(null);
                setTravelerTab('deliveries');
                setMobileMenuOpen(false);
              }}
              className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg text-[14px] font-medium transition-colors duration-150 cursor-pointer ${
                utilityView === null && travelerTab === 'deliveries'
                  ? 'bg-[#154EC1] text-white'
                  : 'text-slate-300 hover:bg-white/8 hover:text-white'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Briefcase className="w-4 h-4 shrink-0" />
                <span>Jobs and requests</span>
              </span>
              {pendingTravelerRequests > 0 && (
                <span className="tabular-nums text-[13px] font-semibold text-blue-200">
                  {pendingTravelerRequests}
                </span>
              )}
            </button>
          </>
        )}

        {activeRole === 'admin' && isAdmin && (
          <>
            <p className="px-3 pt-1 pb-1.5 text-[13px] font-medium text-slate-400">Admin</p>
            <button
              type="button"
              onClick={() => {
                setUtilityView(null);
                setAdminTab('overview');
                setMobileMenuOpen(false);
              }}
              className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-[14px] font-medium transition-colors duration-150 cursor-pointer ${
                utilityView === null && adminTab === 'overview'
                  ? 'bg-[#154EC1] text-white'
                  : 'text-slate-300 hover:bg-white/8 hover:text-white'
              }`}
            >
              <BarChart3 className="w-4 h-4 shrink-0" />
              <span>Operations</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setUtilityView(null);
                setAdminTab('verifications');
                setMobileMenuOpen(false);
              }}
              className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg text-[14px] font-medium transition-colors duration-150 cursor-pointer ${
                utilityView === null && adminTab === 'verifications'
                  ? 'bg-[#154EC1] text-white'
                  : 'text-slate-300 hover:bg-white/8 hover:text-white'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <FileCheck2 className="w-4 h-4 shrink-0" />
                <span>Verifications</span>
              </span>
              <span className="tabular-nums text-[13px] text-slate-300">
                {verifications.filter((v) => v.status === 'pending').length}
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                setUtilityView(null);
                setAdminTab('escrow');
                setMobileMenuOpen(false);
              }}
              className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-[14px] font-medium transition-colors duration-150 cursor-pointer ${
                utilityView === null && adminTab === 'escrow'
                  ? 'bg-[#154EC1] text-white'
                  : 'text-slate-300 hover:bg-white/8 hover:text-white'
              }`}
            >
              <Lock className="w-4 h-4 shrink-0" />
              <span>Escrow and disputes</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setUtilityView(null);
                setAdminTab('directory');
                setMobileMenuOpen(false);
              }}
              className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-[14px] font-medium transition-colors duration-150 cursor-pointer ${
                utilityView === null && adminTab === 'directory'
                  ? 'bg-[#154EC1] text-white'
                  : 'text-slate-300 hover:bg-white/8 hover:text-white'
              }`}
            >
              <Users className="w-4 h-4 shrink-0" />
              <span>Member directory</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setUtilityView(null);
                setAdminTab('test_data');
                setMobileMenuOpen(false);
              }}
              className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-[14px] font-medium transition-colors duration-150 cursor-pointer ${
                utilityView === null && adminTab === 'test_data'
                  ? 'bg-[#154EC1] text-white'
                  : 'text-slate-300 hover:bg-white/8 hover:text-white'
              }`}
            >
              <Database className="w-4 h-4 shrink-0" />
              <span>Dummy test data</span>
            </button>
          </>
        )}

        {/* Shared Account Navigation */}
        <div className="pt-4 mt-4 border-t border-white/10 space-y-1">
          <p className="px-3 pb-1 text-[13px] font-medium text-slate-400">Account</p>
          <button
            type="button"
            onClick={() => {
              setUtilityView('notifications');
              setMobileMenuOpen(false);
            }}
            className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg text-[14px] font-medium transition-colors duration-150 cursor-pointer ${
              utilityView === 'notifications'
                ? 'bg-[#154EC1] text-white'
                : 'text-slate-300 hover:bg-white/8 hover:text-white'
            }`}
          >
            <span className="flex items-center gap-2.5">
              <Bell className="w-4 h-4 shrink-0" />
              <span>Notifications</span>
            </span>
            {unreadNotifications > 0 && (
              <span className="tabular-nums text-[13px] font-semibold text-blue-200">
                {unreadNotifications}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => {
              setUtilityView('profile');
              setMobileMenuOpen(false);
            }}
            className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-[14px] font-medium transition-colors duration-150 cursor-pointer ${
              utilityView === 'profile'
                ? 'bg-[#154EC1] text-white'
                : 'text-slate-300 hover:bg-white/8 hover:text-white'
            }`}
          >
            <Settings className="w-4 h-4 shrink-0" />
            <span>{isAdmin ? 'Profile and settings' : 'Profile and ID check'}</span>
          </button>
        </div>
      </nav>

      {/* Signed-in User Footer */}
      <div className="p-4 border-t border-white/10 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => {
            setUtilityView('profile');
            setMobileMenuOpen(false);
          }}
          aria-label="Open profile page"
          title="Open Profile & Settings"
          className="flex items-center gap-2.5 min-w-0 flex-1 text-left p-1.5 -m-1.5 rounded-lg hover:bg-white/8 transition-colors duration-150 cursor-pointer"
        >
          <Avatar src={publicProfile.avatarUrl} name={publicProfile.displayName} size="sm" />
          <div className="min-w-0">
            <p className="text-[14px] font-semibold text-white truncate">
              {publicProfile.displayName}
            </p>
            <p className="text-[13px] text-slate-300 flex items-center gap-1">
              {isOwner ? (
                <>
                  <ShieldCheck className="w-3.5 h-3.5 text-blue-300 shrink-0" />
                  <span className="text-blue-200 font-medium">Owner</span>
                </>
              ) : isAdmin ? (
                <>
                  <ShieldCheck className="w-3.5 h-3.5 text-blue-300 shrink-0" />
                  <span className="text-blue-200 font-medium">Admin</span>
                </>
              ) : publicProfile.verificationStatus === 'verified' ? (
                <>
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                  <span className="text-emerald-300 font-medium">Verified</span>
                </>
              ) : (
                <span className="capitalize">{publicProfile.verificationStatus}</span>
              )}
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => void handleSignOut()}
          aria-label="Sign out"
          title="Sign out"
          className="p-2 text-slate-300 hover:text-white hover:bg-white/10 rounded-lg transition-colors duration-150 shrink-0 cursor-pointer"
        >
          <LogOut className="w-4 h-4" />
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F4F5F7] text-[#0B192C] flex">
      {/* Desktop Fixed Navigation Rail */}
      <aside className="hidden lg:block w-[264px] shrink-0 h-screen sticky top-0">
        {sidebarContent}
      </aside>

      {/* Mobile Sidebar Overlay */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div className="w-[264px] max-w-[85vw] h-full">{sidebarContent}</div>
          <div
            className="flex-1 bg-[#0B192C]/50 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Clean Architectural Top Bar */}
        <header className="sticky top-0 z-20 h-16 bg-white/95 backdrop-blur-md border-b border-[#DDE2EA] flex items-center">
          <div className="max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Open navigation menu"
                className="lg:hidden p-2 text-[#4A5A70] hover:text-[#0B192C] hover:bg-[#F4F5F7] rounded-lg cursor-pointer"
              >
                <Menu className="w-5 h-5" />
              </button>
              <button
                type="button"
                onClick={handleGoHome}
                title="Return to active workspace page"
                className="lg:hidden font-display text-[1.125rem] font-extrabold tracking-[-0.03em] text-[#0B192C] hover:text-[#154EC1] transition-colors shrink-0 cursor-pointer"
              >
                CarryWay
              </button>
              <span className="lg:hidden text-[#CBD5E1]" aria-hidden="true">
                /
              </span>
              <h1 className="font-display text-[1.125rem] sm:text-[1.25rem] font-bold tracking-[-0.02em] text-[#0B192C] truncate">
                {breadcrumbLabel}
              </h1>
            </div>

            <div className="flex items-center gap-4 shrink-0">
              {utilityView === null && activeRole === 'sender' && (
                <button
                  type="button"
                  onClick={() => setShowCreatePackageModal(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#154EC1] hover:bg-[#0F3D9B] text-white text-[14px] font-semibold rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Send a package</span>
                </button>
              )}
              {utilityView === null && activeRole === 'traveler' && (
                <button
                  type="button"
                  onClick={() => setShowCreateTripModal(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#154EC1] hover:bg-[#0F3D9B] text-white text-[14px] font-semibold rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Post travel route</span>
                </button>
              )}
              {utilityView === null && activeRole === 'admin' && (
                <button
                  type="button"
                  onClick={() => setAdminTab('verifications')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#154EC1] hover:bg-[#0F3D9B] text-white text-[14px] font-semibold rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span>Review verifications</span>
                </button>
              )}

              {/* Messages Toggle */}
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setUtilityView((prev) => (prev === 'messages' ? null : 'messages'));
                }}
                aria-label="Messages"
                className={`inline-flex items-center gap-2 py-2 px-1 text-[14px] font-semibold border-b-2 transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                  utilityView === 'messages'
                    ? 'border-[#154EC1] text-[#0B192C]'
                    : 'border-transparent text-[#4A5A70] hover:text-[#0B192C] hover:border-[#CBD5E1]'
                }`}
              >
                <MessageSquare className="w-4 h-4 shrink-0" />
                <span>Messages</span>
                {totalThreadsCount > 0 && (
                  <span className="tabular-nums text-[14px] font-bold text-[#154EC1]">
                    ({totalThreadsCount})
                  </span>
                )}
              </button>
            </div>
          </div>
        </header>

        {/* Active Viewport */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-6xl w-full mx-auto">
          {viewingUserProfile ? (
            <UserProfileView
              userProfile={viewingUserProfile}
              allProfiles={allProfiles}
              reviews={reviews}
              currentUserId={currentUser.uid}
              onBack={() => setViewingUserId(null)}
              onViewUserProfile={handleViewUserProfile}
              onMessageUser={async (target) => {
                const convId = await startOrGetDirectConversation(
                  currentUser,
                  publicProfile,
                  {
                    senderId: currentUser.uid,
                    travelerId: target.uid,
                    senderName: publicProfile.displayName,
                    travelerName: target.displayName,
                    senderAvatar: publicProfile.avatarUrl,
                    travelerAvatar: target.avatarUrl,
                    contextType: 'general',
                    contextId: '',
                    contextTitle: `Direct message with ${target.displayName}`,
                    routeLabel: 'Direct Message',
                  },
                  conversations,
                );
                setViewingUserId(null);
                setPendingMessageThreadKey(`conv:${convId}`);
                setUtilityView('messages');
              }}
            />
          ) : (
            <>
              {utilityView === 'messages' && (
                <MessagesView
                  currentUser={currentUser}
                  profile={publicProfile}
                  profiles={allProfiles}
                  conversations={conversations}
                  deliveries={deliveries}
                  trips={trips}
                  packages={packages}
                  initialThreadKey={pendingMessageThreadKey}
                  onClearInitialThreadKey={() => setPendingMessageThreadKey(null)}
                  onOpenDelivery={(d) => setSelectedDeliveryId(d.id)}
                  onViewUserProfile={handleViewUserProfile}
                  onOpenTripDetails={(tripId) => {
                    setPendingTripDetailsId(tripId);
                    setUtilityView(null);
                    setActiveRole('sender');
                    setSenderTab('find_travelers');
                  }}
                  onOpenPackageDetails={(packageId) => {
                    setPendingPackageDetailsId(packageId);
                    setUtilityView(null);
                    setActiveRole('traveler');
                    setTravelerTab('browse_packages');
                  }}
                />
              )}

              {utilityView === 'notifications' && (
                <NotificationsView
                  notifications={notifications}
                  deliveries={deliveries}
                  onOpenDelivery={(d) => setSelectedDeliveryId(d.id)}
                />
              )}

              {utilityView === 'profile' && (
                <ProfileSettingsView
                  currentUser={currentUser}
                  publicProfile={publicProfile}
                  privateProfile={privateProfile}
                  reviews={reviews}
                  isAdmin={isAdmin}
                  isOwner={isOwner}
                  idExpiredAlert={idExpiredBanner}
                />
              )}

              {utilityView === null && activeRole === 'sender' && (
                <SenderWorkspace
                  activeTab={senderTab}
                  onChangeTab={setSenderTab}
                  currentUser={currentUser}
                  profile={publicProfile}
                  profiles={allProfiles}
                  reviews={reviews}
                  trips={trips}
                  packages={packages}
                  deliveries={deliveries}
                  conversations={conversations}
                  onOpenConversationThread={(convId) => {
                    setPendingMessageThreadKey(`conv:${convId}`);
                    setUtilityView('messages');
                  }}
                  onOpenDelivery={(d) => setSelectedDeliveryId(d.id)}
                  onOpenProfile={() => setUtilityView('profile')}
                  onViewUserProfile={handleViewUserProfile}
                  initialTripDetailsId={pendingTripDetailsId}
                  onClearInitialTripDetailsId={() => setPendingTripDetailsId(null)}
                  showCreatePackageModal={showCreatePackageModal}
                  onCloseCreatePackageModal={() => setShowCreatePackageModal(false)}
                  onOpenCreatePackageModal={() => setShowCreatePackageModal(true)}
                />
              )}

              {utilityView === null && activeRole === 'traveler' && (
                <TravelerWorkspace
                  activeTab={travelerTab}
                  onChangeTab={setTravelerTab}
                  currentUser={currentUser}
                  profile={publicProfile}
                  profiles={allProfiles}
                  trips={trips}
                  packages={packages}
                  deliveries={deliveries}
                  conversations={conversations}
                  onOpenConversationThread={(convId) => {
                    setPendingMessageThreadKey(`conv:${convId}`);
                    setUtilityView('messages');
                  }}
                  onOpenDelivery={(d) => setSelectedDeliveryId(d.id)}
                  onOpenProfile={() => setUtilityView('profile')}
                  onViewUserProfile={handleViewUserProfile}
                  initialPackageDetailsId={pendingPackageDetailsId}
                  onClearInitialPackageDetailsId={() => setPendingPackageDetailsId(null)}
                  showCreateTripModal={showCreateTripModal}
                  onCloseCreateTripModal={() => setShowCreateTripModal(false)}
                  onOpenCreateTripModal={() => setShowCreateTripModal(true)}
                />
              )}

              {utilityView === null && activeRole === 'admin' && isAdmin && (
                <AdminWorkspace
                  activeTab={adminTab}
                  onChangeTab={setAdminTab}
                  currentUser={currentUser}
                  profiles={allProfiles}
                  adminUids={adminUids}
                  canManageAdmins={isOwner}
                  verifications={verifications}
                  deliveries={deliveries}
                  trips={trips}
                  packages={packages}
                  onOpenDelivery={(d) => setSelectedDeliveryId(d.id)}
                />
              )}
            </>
          )}
        </main>
      </div>

      {/* Live Tracking + Escrow + Secure Chat Drawer */}
      {selectedDelivery && (
        <DeliveryDetailDrawer
          delivery={selectedDelivery}
          currentUser={currentUser}
          profile={publicProfile}
          activeRole={activeRole}
          isAdmin={isAdmin}
          onClose={() => setSelectedDeliveryId(null)}
          onOpenProfile={() => {
            setSelectedDeliveryId(null);
            setUtilityView('profile');
          }}
          onViewUserProfile={handleViewUserProfile}
        />
      )}

      {/* 8th-Minute Inactivity Warning Popup (10-min Session Timeout) */}
      {timeoutModal}
    </div>
  );
}
