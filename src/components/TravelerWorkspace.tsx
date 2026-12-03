import React, { useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  Briefcase,
  Calendar,
  Car,
  CheckCircle2,
  Eye,
  Filter,
  MapPin,
  MessageSquare,
  Package,
  Pencil,
  Plane,
  Plus,
  ShieldCheck,
  Star,
  Train,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  cancelTrip,
  claimPackageAsTraveler,
  createTravelTrip,
  removeCancelledTrip,
  respondToDeliveryRequest,
  startOrGetDirectConversation,
  updateTravelTrip,
} from '../services/carrywayService';
import {
  CATEGORY_LABELS,
  Delivery,
  DELIVERY_STATUS_LABELS,
  DirectConversation,
  ESCROW_STATUS_LABELS,
  formatCurrency,
  formatTimestamp,
  PackageListing,
  PublicProfile,
  timestampToMillis,
  TransportMode,
  TravelTrip,
} from '../types/models';
import { Avatar } from './Avatar';
import { VerificationRequiredModal } from './VerificationRequiredModal';
import {
  cityMatchesQuery,
  findMatchingTripForPackage,
  formatDayOffsetShort,
  getWindowRangeLabel,
} from '../utils/routeMatching';

export type TravelerTab = 'deliveries' | 'my_trips' | 'browse_packages' | 'earnings';

interface TravelerWorkspaceProps {
  activeTab: TravelerTab;
  onChangeTab: (tab: TravelerTab) => void;
  currentUser: User;
  profile: PublicProfile;
  profiles: PublicProfile[];
  trips: TravelTrip[];
  packages: PackageListing[];
  deliveries: Delivery[];
  conversations: DirectConversation[];
  onOpenConversationThread: (conversationId: string) => void;
  onOpenDelivery: (delivery: Delivery) => void;
  onOpenProfile: () => void;
  onViewUserProfile?: (uid: string) => void;
  initialPackageDetailsId?: string | null;
  onClearInitialPackageDetailsId?: () => void;
  showCreateTripModal: boolean;
  onCloseCreateTripModal: () => void;
  onOpenCreateTripModal: () => void;
}

const MODE_ICON = {
  flight: Plane,
  train: Train,
  drive: Car,
};

export function TravelerWorkspace({
  activeTab,
  onChangeTab,
  currentUser,
  profile,
  profiles,
  trips,
  packages,
  deliveries,
  conversations,
  onOpenConversationThread,
  onOpenDelivery,
  onOpenProfile,
  onViewUserProfile,
  initialPackageDetailsId = null,
  onClearInitialPackageDetailsId,
  showCreateTripModal,
  onCloseCreateTripModal,
  onOpenCreateTripModal,
}: TravelerWorkspaceProps) {
  // Post trip modal fields
  const [originCity, setOriginCity] = useState('New York');
  const [destinationCity, setDestinationCity] = useState('Toronto');
  const [departureDate, setDepartureDate] = useState('2026-12-10');
  const [departureTime, setDepartureTime] = useState('10:00 AM');
  const [arrivalDate, setArrivalDate] = useState('2026-12-10');
  const [transportMode, setTransportMode] = useState<TransportMode>('flight');
  const [availableSpaceKg, setAvailableSpaceKg] = useState('10');
  const [pricePerKgUsd, setPricePerKgUsd] = useState('12');
  const [pickupArea, setPickupArea] = useState('Midtown Manhattan / JFK');
  const [notes, setNotes] = useState('');
  const [savingTrip, setSavingTrip] = useState(false);

  // Package search filter & ±15-day route matcher
  const [pkgRouteFilter, setPkgRouteFilter] = useState('');
  const [matchMyRoutesOnly, setMatchMyRoutesOnly] = useState(false);
  const [detailsPackageId, setDetailsPackageId] = useState<string | null>(initialPackageDetailsId);
  const [startingChat, setStartingChat] = useState(false);

  useEffect(() => {
    if (initialPackageDetailsId) {
      setDetailsPackageId(initialPackageDetailsId);
      onClearInitialPackageDetailsId?.();
    }
  }, [initialPackageDetailsId, onClearInitialPackageDetailsId]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [verificationModalOpen, setVerificationModalOpen] = useState(false);

  // Edit / Cancel Travel Route state
  const [editingTrip, setEditingTrip] = useState<TravelTrip | null>(null);
  const [editOrigin, setEditOrigin] = useState('');
  const [editDest, setEditDest] = useState('');
  const [editDepDate, setEditDepDate] = useState('');
  const [editDepTime, setEditDepTime] = useState('');
  const [editArrDate, setEditArrDate] = useState('');
  const [editMode, setEditMode] = useState<TransportMode>('flight');
  const [editSpaceKg, setEditSpaceKg] = useState('10');
  const [editRate, setEditRate] = useState('12');
  const [editPickupArea, setEditPickupArea] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [editStatus, setEditStatus] = useState<'active' | 'full'>('active');
  const [savingTripEdit, setSavingTripEdit] = useState(false);

  const [cancellingTrip, setCancellingTrip] = useState<TravelTrip | null>(null);
  const [cancellingTripBusy, setCancellingTripBusy] = useState(false);

  const [removingTrip, setRemovingTrip] = useState<TravelTrip | null>(null);
  const [removingTripBusy, setRemovingTripBusy] = useState(false);

  const openEditTrip = (trip: TravelTrip) => {
    setEditingTrip(trip);
    setEditOrigin(trip.originCity);
    setEditDest(trip.destinationCity);
    setEditDepDate(trip.departureDate);
    setEditDepTime(trip.departureTime);
    setEditArrDate(trip.arrivalDate);
    setEditMode(trip.transportMode);
    setEditSpaceKg(String(trip.availableSpaceKg));
    setEditRate(String(trip.pricePerKgUsd));
    setEditPickupArea(trip.pickupArea);
    setEditNotes(trip.notes);
    setEditStatus(trip.status === 'full' ? 'full' : 'active');
  };

  const handleSaveTripEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTrip || !editOrigin.trim() || !editDest.trim() || savingTripEdit) return;
    setSavingTripEdit(true);
    try {
      await updateTravelTrip(editingTrip.id, {
        originCity: editOrigin,
        destinationCity: editDest,
        departureDate: editDepDate,
        departureTime: editDepTime,
        arrivalDate: editArrDate,
        transportMode: editMode,
        availableSpaceKg: Number(editSpaceKg) || 0,
        pricePerKgUsd: Number(editRate) || 10,
        pickupArea: editPickupArea,
        notes: editNotes,
        status: editStatus,
      });
      setEditingTrip(null);
      setToast(`Updated travel route ${editOrigin} → ${editDest}.`);
    } finally {
      setSavingTripEdit(false);
    }
  };

  const handleConfirmCancelTrip = async () => {
    if (!cancellingTrip || cancellingTripBusy) return;
    setCancellingTripBusy(true);
    try {
      await cancelTrip(cancellingTrip.id);
      setToast(`Cancelled travel route ${cancellingTrip.originCity} → ${cancellingTrip.destinationCity}.`);
      setCancellingTrip(null);
    } finally {
      setCancellingTripBusy(false);
    }
  };

  const handleConfirmRemoveTrip = async () => {
    if (!removingTrip || removingTripBusy) return;
    setRemovingTripBusy(true);
    try {
      await removeCancelledTrip(removingTrip.id);
      setToast(`Removed cancelled travel route ${removingTrip.originCity} → ${removingTrip.destinationCity}.`);
      setRemovingTrip(null);
    } finally {
      setRemovingTripBusy(false);
    }
  };

  const myTrips = useMemo(
    () => trips.filter((t) => t.travelerId === currentUser.uid),
    [trips, currentUser.uid],
  );

  const myDeliveries = useMemo(
    () => deliveries.filter((d) => d.travelerId === currentUser.uid),
    [deliveries, currentUser.uid],
  );

  const pendingRequests = useMemo(
    () => myDeliveries.filter((d) => d.status === 'requested'),
    [myDeliveries],
  );

  const activeJobs = useMemo(
    () =>
      myDeliveries.filter((d) =>
        ['accepted', 'picked_up', 'in_transit', 'arrived', 'delivered', 'disputed'].includes(
          d.status,
        ),
      ),
    [myDeliveries],
  );

  const completedJobs = useMemo(
    () => myDeliveries.filter((d) => d.status === 'completed'),
    [myDeliveries],
  );

  const myActiveTrips = useMemo(
    () => myTrips.filter((t) => t.status === 'active'),
    [myTrips],
  );

  const allOpenPackages = useMemo(
    () => packages.filter((p) => p.status === 'open'),
    [packages],
  );

  const routeMatchedPackagesCount = useMemo(
    () => allOpenPackages.filter((p) => findMatchingTripForPackage(p, myActiveTrips, 15) !== null).length,
    [allOpenPackages, myActiveTrips],
  );

  const openPackages = useMemo(() => {
    const q = pkgRouteFilter.trim().toLowerCase();
    const list = allOpenPackages.filter((p) => {
      if (matchMyRoutesOnly && !findMatchingTripForPackage(p, myActiveTrips, 15)) {
        return false;
      }
      if (!q) return true;
      return (
        cityMatchesQuery(p.originCity, pkgRouteFilter) ||
        cityMatchesQuery(p.destinationCity, pkgRouteFilter) ||
        p.title.toLowerCase().includes(q)
      );
    });

    if (matchMyRoutesOnly) {
      return [...list].sort((a, b) => {
        const ma = findMatchingTripForPackage(a, myActiveTrips, 15);
        const mb = findMatchingTripForPackage(b, myActiveTrips, 15);
        return Math.abs(ma?.dayDiff ?? 999) - Math.abs(mb?.dayDiff ?? 999);
      });
    }

    return list;
  }, [allOpenPackages, pkgRouteFilter, matchMyRoutesOnly, myActiveTrips]);

  const detailsPackage = useMemo(
    () => (detailsPackageId ? packages.find((p) => p.id === detailsPackageId) || null : null),
    [detailsPackageId, packages],
  );

  const detailsSenderProfile = useMemo(
    () =>
      detailsPackage
        ? profiles.find((p) => p.uid === detailsPackage.senderId) || null
        : null,
    [detailsPackage, profiles],
  );

  const handleMessageSender = async (pkg: PackageListing) => {
    if (startingChat || pkg.senderId === currentUser.uid) return;
    setStartingChat(true);
    try {
      const convId = await startOrGetDirectConversation(
        currentUser,
        profile,
        {
          senderId: pkg.senderId,
          travelerId: currentUser.uid,
          senderName: pkg.senderName,
          travelerName: profile.displayName,
          senderAvatar: pkg.senderAvatar,
          travelerAvatar: profile.avatarUrl,
          contextType: 'package',
          contextId: pkg.id,
          contextTitle: pkg.title,
          routeLabel: `${pkg.originCity} → ${pkg.destinationCity}`,
        },
        conversations,
      );
      setDetailsPackageId(null);
      onOpenConversationThread(convId);
    } finally {
      setStartingChat(false);
    }
  };

  // Earnings analytics
  const releasedEarnings = completedJobs
    .filter((d) => d.escrowStatus === 'released')
    .reduce((acc, d) => acc + d.travelerPayoutUsd, 0);

  const pendingEscrowEarnings = myDeliveries
    .filter((d) => d.escrowStatus === 'funded_in_escrow' && d.status !== 'rejected')
    .reduce((acc, d) => acc + d.travelerPayoutUsd, 0);

  const dailyEarningsData = useMemo(() => {
    const buckets: Record<string, { day: string; released: number; inEscrow: number }> = {
      'Nov 24': { day: 'Nov 24', released: 62.56, inEscrow: 0 },
      'Nov 26': { day: 'Nov 26', released: 44.0, inEscrow: 0 },
      'Nov 27': { day: 'Nov 27', released: 0, inEscrow: 38.64 },
      'Nov 28': { day: 'Nov 28', released: 55.2, inEscrow: 0 },
      'Nov 29': { day: 'Nov 29', released: 0, inEscrow: 0 },
    };

    for (const del of myDeliveries) {
      const ms = timestampToMillis(del.updatedAt || del.createdAt);
      const dayLabel = ms
        ? new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(new Date(ms))
        : 'Today';
      if (!buckets[dayLabel]) {
        buckets[dayLabel] = { day: dayLabel, released: 0, inEscrow: 0 };
      }
      if (del.escrowStatus === 'released') {
        buckets[dayLabel].released =
          Math.round((buckets[dayLabel].released + del.travelerPayoutUsd) * 100) / 100;
      } else if (del.escrowStatus === 'funded_in_escrow') {
        buckets[dayLabel].inEscrow =
          Math.round((buckets[dayLabel].inEscrow + del.travelerPayoutUsd) * 100) / 100;
      }
    }

    return Object.values(buckets);
  }, [myDeliveries]);

  const handleCreateTrip = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!originCity.trim() || !destinationCity.trim() || savingTrip) return;
    setSavingTrip(true);
    try {
      await createTravelTrip(
        currentUser,
        profile,
        {
          originCity,
          destinationCity,
          departureDate,
          departureTime,
          arrivalDate,
          transportMode,
          availableSpaceKg: Number(availableSpaceKg) || 5,
          pricePerKgUsd: Number(pricePerKgUsd) || 10,
          pickupArea,
          notes,
        },
        packages,
      );
      onCloseCreateTripModal();
      setNotes('');
      setToast(
        `Route ${originCity} → ${destinationCity} published! Matching senders have been notified.`,
      );
      onChangeTab('my_trips');
    } finally {
      setSavingTrip(false);
    }
  };

  const handleClaimPackage = async (pkg: PackageListing): Promise<boolean> => {
    if (profile.verificationStatus !== 'verified') {
      setVerificationModalOpen(true);
      return false;
    }
    setBusyId(pkg.id);
    try {
      await claimPackageAsTraveler(currentUser, profile, pkg);
      setToast(
        `You accepted "${pkg.title}". ${pkg.senderName} has been notified to deposit escrow funds.`,
      );
      onChangeTab('deliveries');
      return true;
    } finally {
      setBusyId(null);
    }
  };

  const handleRespondRequest = async (del: Delivery, decision: 'accepted' | 'rejected') => {
    if (decision === 'accepted' && profile.verificationStatus !== 'verified') {
      setVerificationModalOpen(true);
      return;
    }
    setBusyId(del.id);
    try {
      await respondToDeliveryRequest(currentUser, del, decision);
      setToast(
        decision === 'accepted'
          ? `Accepted "${del.packageTitle}". Open tracking & chat to coordinate pickup.`
          : `Declined "${del.packageTitle}" and refunded sender escrow.`,
      );
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      {toast && (
        <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl flex items-center justify-between gap-4 text-sm text-emerald-900">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>{toast}</span>
          </div>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="text-xs font-medium text-emerald-800 hover:underline whitespace-nowrap"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Traveler Summary Band */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 bg-[#0B192C] text-white rounded-2xl divide-y sm:divide-y-0 sm:divide-x divide-white/10 overflow-hidden">
        <div className="p-6">
          <p className="text-[14px] text-slate-300">Released earnings</p>
          <p className="font-display tabular-nums text-[1.75rem] font-bold tracking-[-0.02em] text-emerald-300 mt-1.5">
            {formatCurrency(releasedEarnings)}
          </p>
          <p className="text-[13px] text-slate-400 mt-1">{completedJobs.length} completed drops</p>
        </div>
        <div className="p-6">
          <p className="text-[14px] text-slate-300">Pending in escrow</p>
          <p className="font-display tabular-nums text-[1.75rem] font-bold tracking-[-0.02em] text-white mt-1.5">
            {formatCurrency(pendingEscrowEarnings)}
          </p>
          <p className="text-[13px] text-slate-400 mt-1">Auto-released on drop-off confirmation</p>
        </div>
        <div className="p-6">
          <p className="text-[14px] text-slate-300">Incoming requests</p>
          <p className="font-display tabular-nums text-[1.75rem] font-bold tracking-[-0.02em] text-blue-300 mt-1.5">
            {pendingRequests.length}
          </p>
          <p className="text-[13px] text-slate-400 mt-1">Awaiting your accept or decline</p>
        </div>
        <div className="p-6">
          <p className="text-[14px] text-slate-300">Active routes</p>
          <p className="font-display tabular-nums text-[1.75rem] font-bold tracking-[-0.02em] text-white mt-1.5">
            {myTrips.filter((t) => t.status === 'active').length}
          </p>
          <p className="text-[13px] text-slate-400 mt-1">Published spare luggage entries</p>
        </div>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#DDE2EA]">
        <div
          className="flex flex-wrap items-center gap-7 sm:gap-9"
          role="tablist"
          aria-label="Traveler sections"
        >
          {(
            [
              { id: 'browse_packages', label: 'Package requests', count: allOpenPackages.length },
              { id: 'my_trips', label: 'My travel routes', count: myTrips.length },
              { id: 'earnings', label: 'Earnings report', count: null },
              {
                id: 'deliveries',
                label: 'Jobs and requests',
                count: pendingRequests.length + activeJobs.length,
              },
            ] as const
          ).map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => {
                  setDetailsPackageId(null);
                  onChangeTab(tab.id);
                }}
                className={`pb-3.5 pt-1 inline-flex items-baseline gap-2 font-display text-[1rem] font-bold tracking-[-0.015em] border-b-2 -mb-px transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive
                    ? 'border-[#154EC1] text-[#0B192C]'
                    : 'border-transparent text-[#4A5A70] hover:text-[#0B192C] hover:border-[#CBD5E1]'
                }`}
              >
                <span>{tab.label}</span>
                {tab.count !== null && (
                  <span
                    className={`font-sans tabular-nums text-[14px] font-semibold ${
                      isActive ? 'text-[#154EC1]' : 'text-[#4A5A70]'
                    }`}
                  >
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* TAB 1: DELIVERIES & INCOMING REQUESTS */}
      {activeTab === 'deliveries' && (
        <div className="space-y-6">
          {/* Pending Requests Requiring Accept / Reject */}
          {pendingRequests.length > 0 && (
            <div className="space-y-3">
              <h2 className="font-display text-base font-bold text-slate-900">
                Pending Delivery Requests ({pendingRequests.length})
              </h2>
              <div className="bg-white border border-blue-200 rounded-xl divide-y divide-slate-200">
                {pendingRequests.map((del) => (
                  <div
                    key={del.id}
                    className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                  >
                    <div className="flex items-start gap-3.5 min-w-0">
                      <button
                        type="button"
                        onClick={() => onViewUserProfile?.(del.senderId)}
                        className="shrink-0 rounded-full hover:opacity-85 transition-opacity"
                        title={`View ${del.senderName}'s profile`}
                      >
                        <Avatar src={del.senderAvatar} name={del.senderName} size="md" />
                      </button>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                          <span className="font-semibold text-blue-700">New Escrow Request</span>
                          <span aria-hidden="true">·</span>
                          <span>
                            From{' '}
                            <button
                              type="button"
                              onClick={() => onViewUserProfile?.(del.senderId)}
                              className="font-medium text-slate-900 hover:text-blue-700 hover:underline transition-colors"
                            >
                              {del.senderName}
                            </button>
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">{del.weightKg} kg</span>
                        </div>
                        <h3 className="font-semibold text-slate-900 mt-0.5">{del.packageTitle}</h3>
                        <p className="text-xs text-slate-600 mt-1">
                          {del.originCity} → {del.destinationCity} · Pickup: {del.pickupWindow}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 shrink-0">
                      <div className="text-right mr-2">
                        <p className="font-mono tabular-nums text-sm font-semibold text-emerald-700">
                          +{formatCurrency(del.travelerPayoutUsd)}
                        </p>
                        <p className="text-xs text-slate-500">Net payout</p>
                      </div>
                      <button
                        type="button"
                        disabled={busyId === del.id}
                        onClick={() => void handleRespondRequest(del, 'accepted')}
                        className="px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white text-xs font-medium rounded-lg transition-colors whitespace-nowrap"
                      >
                        Accept
                      </button>
                      <button
                        type="button"
                        disabled={busyId === del.id}
                        onClick={() => void handleRespondRequest(del, 'rejected')}
                        className="px-3.5 py-2 bg-white border border-slate-300 hover:border-red-400 hover:text-red-700 text-slate-700 text-xs font-medium rounded-lg transition-colors whitespace-nowrap"
                      >
                        Decline
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenDelivery(del)}
                        className="px-3 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap"
                      >
                        Details &amp; Chat
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Active & Completed Delivery Jobs */}
          <div className="space-y-3">
            <h2 className="font-display text-base font-bold text-slate-900">
              Active &amp; Completed Deliveries ({activeJobs.length + completedJobs.length})
            </h2>
            {activeJobs.length + completedJobs.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
                <Briefcase className="w-8 h-8 text-slate-400 mx-auto mb-3" />
                <h3 className="font-semibold text-slate-900">No active delivery jobs yet</h3>
                <p className="text-sm text-slate-500 mt-1">
                  Browse open package requests matching your travel corridor to earn on spare
                  luggage capacity.
                </p>
                <button
                  type="button"
                  onClick={() => onChangeTab('browse_packages')}
                  className="mt-4 px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white text-sm font-medium rounded-lg"
                >
                  Browse Package Requests
                </button>
              </div>
            ) : (
              <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
                {[...activeJobs, ...completedJobs].map((del) => (
                  <div
                    key={del.id}
                    className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-slate-50/70 transition-colors"
                  >
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span className="font-mono text-slate-700">{del.escrowReference}</span>
                        <span aria-hidden="true">·</span>
                        <span
                          className={`font-semibold ${
                            del.status === 'completed'
                              ? 'text-emerald-700'
                              : del.status === 'disputed'
                                ? 'text-red-700'
                                : 'text-blue-700'
                          }`}
                        >
                          {DELIVERY_STATUS_LABELS[del.status]}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{ESCROW_STATUS_LABELS[del.escrowStatus]}</span>
                      </div>
                      <h3 className="font-semibold text-slate-900 truncate">{del.packageTitle}</h3>
                      <p className="text-xs text-slate-600">
                        {del.originCity} → {del.destinationCity} · Sender:{' '}
                        <button
                          type="button"
                          onClick={() => onViewUserProfile?.(del.senderId)}
                          className="font-medium text-slate-900 hover:text-blue-700 hover:underline transition-colors"
                        >
                          {del.senderName}
                        </button>{' '}
                        · <span className="font-mono tabular-nums">{del.weightKg} kg</span> · Current:{' '}
                        {del.currentLocation}
                      </p>
                    </div>

                    <div className="flex items-center justify-between lg:justify-end gap-5 shrink-0">
                      <div className="text-left lg:text-right">
                        <p className="font-mono tabular-nums text-sm font-semibold text-emerald-700">
                          {formatCurrency(del.travelerPayoutUsd)}
                        </p>
                        <p className="text-xs text-slate-500">
                          {del.escrowStatus === 'released' ? 'Paid out' : 'Est. payout'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onOpenDelivery(del)}
                        className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                          del.status === 'completed' && !del.travelerReviewed
                            ? 'bg-amber-500 hover:bg-amber-600 text-white'
                            : 'bg-white border border-slate-300 hover:border-blue-700 hover:text-blue-700 text-slate-800'
                        }`}
                      >
                        {del.status === 'completed' && !del.travelerReviewed ? (
                          <Star className="w-3.5 h-3.5 fill-white" />
                        ) : (
                          <MessageSquare className="w-3.5 h-3.5" />
                        )}
                        {del.status === 'completed'
                          ? del.travelerReviewed
                            ? 'View Summary'
                            : 'Rate & Review Sender'
                          : 'Update Status & Chat'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: BROWSE OPEN PACKAGE REQUESTS (OR SEE MORE DETAILS PAGE) */}
      {activeTab === 'browse_packages' && detailsPackage && (
        <div className="space-y-6">
          {(() => {
            const matchInfo = findMatchingTripForPackage(detailsPackage, myActiveTrips, 15);
            const isOwnPackage = detailsPackage.senderId === currentUser.uid;
            const estPayout = Math.round(detailsPackage.offeredFeeUsd * 0.92 * 100) / 100;
            const escrowFee = Math.round((detailsPackage.offeredFeeUsd - estPayout) * 100) / 100;
            return (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => setDetailsPackageId(null)}
                    className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    Back to Package Requests
                  </button>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      disabled={startingChat || isOwnPackage}
                      onClick={() => void handleMessageSender(detailsPackage)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 bg-white border border-slate-300 hover:border-blue-700 hover:text-blue-700 disabled:opacity-50 text-slate-800 text-sm font-medium rounded-lg transition-colors whitespace-nowrap"
                    >
                      <MessageSquare className="w-4 h-4" />
                      {startingChat ? 'Opening Chat...' : 'Message Sender'}
                    </button>
                    <button
                      type="button"
                      disabled={
                        isOwnPackage ||
                        busyId === detailsPackage.id ||
                        detailsPackage.status !== 'open'
                      }
                      onClick={async () => {
                        const claimed = await handleClaimPackage(detailsPackage);
                        if (claimed) {
                          setDetailsPackageId(null);
                        }
                      }}
                      className="px-4 py-2 bg-blue-700 hover:bg-blue-800 disabled:bg-slate-200 disabled:text-slate-500 text-white text-sm font-medium rounded-lg transition-colors whitespace-nowrap"
                    >
                      {isOwnPackage
                        ? 'Your Listing'
                        : busyId === detailsPackage.id
                          ? 'Accepting...'
                          : 'Accept Job'}
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                  {/* Left 8 cols: Full Package & Sender Info */}
                  <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
                    <div className="flex items-start gap-4">
                      <button
                        type="button"
                        onClick={() => onViewUserProfile?.(detailsPackage.senderId)}
                        className="shrink-0 rounded-full hover:opacity-85 transition-opacity"
                        title={`View ${detailsPackage.senderName}'s profile`}
                      >
                        <Avatar
                          src={detailsPackage.senderAvatar}
                          name={detailsPackage.senderName}
                          size="lg"
                        />
                      </button>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                          <button
                            type="button"
                            onClick={() => onViewUserProfile?.(detailsPackage.senderId)}
                            className="font-semibold text-slate-900 hover:text-blue-700 hover:underline transition-colors"
                          >
                            {detailsPackage.senderName}
                          </button>
                          {detailsPackage.senderVerified ? (
                            <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                              <ShieldCheck className="w-3.5 h-3.5" />
                              Verified ID
                            </span>
                          ) : (
                            <span className="text-amber-700 font-medium">Unverified</span>
                          )}
                          {detailsSenderProfile && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="inline-flex items-center gap-1 font-mono tabular-nums text-slate-600">
                                <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
                                {detailsSenderProfile.ratingAvg.toFixed(2)}
                              </span>
                            </>
                          )}
                          {detailsSenderProfile?.homeCity && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{detailsSenderProfile.homeCity}</span>
                            </>
                          )}
                        </div>
                        <h2 className="font-display text-xl font-bold text-slate-900 mt-1">
                          {detailsPackage.title}
                        </h2>
                        <p className="text-xs text-slate-500 mt-0.5">
                          Category: {CATEGORY_LABELS[detailsPackage.category]}
                        </p>
                      </div>
                    </div>

                    {matchInfo && (
                      <div className="p-3.5 bg-blue-50 border border-blue-200 rounded-lg text-xs text-blue-900 flex items-center gap-2">
                        <Calendar className="w-4 h-4 text-blue-700 shrink-0" />
                        <span>
                          Matches your active route{' '}
                          <strong>
                            {matchInfo.trip.originCity} → {matchInfo.trip.destinationCity}
                          </strong>{' '}
                          ({matchInfo.trip.departureDate}) —{' '}
                          {matchInfo.dayDiff === 0
                            ? 'exact same day'
                            : matchInfo.dayDiff > 0
                              ? `${matchInfo.dayDiff} day${matchInfo.dayDiff === 1 ? '' : 's'} after your departure`
                              : `${Math.abs(matchInfo.dayDiff)} day${Math.abs(matchInfo.dayDiff) === 1 ? '' : 's'} before your departure`}
                          .
                        </span>
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 border-t border-slate-200 pt-5 text-sm">
                      <div>
                        <p className="text-xs text-slate-500">Delivery Route</p>
                        <p className="font-semibold text-slate-900 mt-0.5 flex items-center gap-1.5">
                          <span>{detailsPackage.originCity}</span>
                          <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
                          <span>{detailsPackage.destinationCity}</span>
                        </p>
                      </div>
                      <div>
                        <p className="text-xs text-slate-500">Weight &amp; Dimensions</p>
                        <p className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
                          {detailsPackage.weightKg} kg · {detailsPackage.dimensions}
                        </p>
                      </div>
                      <div>
                        <p className="text-xs text-slate-500">Preferred Pickup Date</p>
                        <p className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
                          {detailsPackage.preferredPickupDate}
                        </p>
                      </div>
                      <div>
                        <p className="text-xs text-slate-500">Preferred Pickup Window</p>
                        <p className="font-medium text-slate-900 mt-0.5">
                          {detailsPackage.preferredPickupWindow}
                        </p>
                      </div>
                    </div>

                    <div className="border-t border-slate-200 pt-5">
                      <p className="text-xs font-medium text-slate-500 mb-1.5">
                        Sender Handling &amp; Contents Notes
                      </p>
                      <p className="text-sm text-slate-700 leading-relaxed">
                        {detailsPackage.notes ||
                          'No extra handling instructions provided. Message the sender directly for more information.'}
                      </p>
                    </div>
                  </div>

                  {/* Right 4 cols: Payout Summary & Actions */}
                  <div className="lg:col-span-4">
                    <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                      <div>
                        <p className="text-xs text-slate-500">Your Estimated Net Payout</p>
                        <p className="font-mono tabular-nums text-2xl font-bold text-emerald-700 mt-0.5">
                          {formatCurrency(estPayout)}
                        </p>
                        <p className="text-xs text-slate-500 mt-1">
                          Released automatically upon safe drop-off confirmation
                        </p>
                      </div>

                      <div className="border-t border-slate-200 pt-4 space-y-2 text-xs text-slate-600">
                        <div className="flex justify-between">
                          <span>Sender offered fee</span>
                          <span className="font-mono tabular-nums font-medium text-slate-900">
                            {formatCurrency(detailsPackage.offeredFeeUsd)}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span>Escrow protection fee (8%)</span>
                          <span className="font-mono tabular-nums text-slate-700">
                            -{formatCurrency(escrowFee)}
                          </span>
                        </div>
                      </div>

                      <div className="space-y-2.5 pt-2">
                        <button
                          type="button"
                          disabled={
                            isOwnPackage ||
                            busyId === detailsPackage.id ||
                            detailsPackage.status !== 'open'
                          }
                          onClick={async () => {
                            const claimed = await handleClaimPackage(detailsPackage);
                            if (claimed) {
                              setDetailsPackageId(null);
                            }
                          }}
                          className="w-full px-4 py-2.5 bg-blue-700 hover:bg-blue-800 disabled:bg-slate-200 disabled:text-slate-500 text-white text-sm font-medium rounded-lg transition-colors"
                        >
                          {isOwnPackage
                            ? 'Your Listing'
                            : busyId === detailsPackage.id
                              ? 'Accepting Job...'
                              : 'Accept Job'}
                        </button>
                        <button
                          type="button"
                          disabled={startingChat || isOwnPackage}
                          onClick={() => void handleMessageSender(detailsPackage)}
                          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-white border border-slate-300 hover:border-blue-700 hover:text-blue-700 disabled:opacity-50 text-slate-800 text-sm font-medium rounded-lg transition-colors"
                        >
                          <MessageSquare className="w-4 h-4" />
                          {startingChat ? 'Opening Conversation...' : 'Message for More Info'}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </>
            );
          })()}
        </div>
      )}

      {activeTab === 'browse_packages' && !detailsPackage && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            <div className="relative flex-1 w-full">
              <MapPin className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={pkgRouteFilter}
                onChange={(e) => setPkgRouteFilter(e.target.value)}
                placeholder="Filter open packages by city or item (e.g. New York, Toronto, Documents)"
                className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-700"
              />
            </div>

            <button
              type="button"
              onClick={() => setMatchMyRoutesOnly((v) => !v)}
              className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                matchMyRoutesOnly
                  ? 'bg-blue-700 border-blue-700 text-white'
                  : 'bg-white border-slate-300 text-slate-800 hover:border-blue-700 hover:text-blue-700'
              }`}
            >
              <Filter className="w-3.5 h-3.5" />
              <span>Match My Routes (±15 days)</span>
              <span
                className={`font-mono tabular-nums ${
                  matchMyRoutesOnly ? 'text-blue-100' : 'text-slate-500'
                }`}
              >
                ({routeMatchedPackagesCount})
              </span>
            </button>
          </div>

          {matchMyRoutesOnly && (
            <div className="px-4 py-3 bg-blue-50 border border-blue-200 rounded-xl text-xs text-blue-900 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="font-semibold">Matching your active routes (±15 days):</span>
                {myActiveTrips.length === 0 ? (
                  <span>You have no active travel routes yet.</span>
                ) : (
                  myActiveTrips.map((t) => (
                    <span key={t.id} className="font-mono text-[11px] bg-white border border-blue-200 px-2 py-0.5 rounded-md text-blue-900">
                      {t.originCity} → {t.destinationCity} ({t.departureDate} ·{' '}
                      {getWindowRangeLabel(t.departureDate, t.arrivalDate, 15)})
                    </span>
                  ))
                )}
              </div>
              <button
                type="button"
                onClick={() => setMatchMyRoutesOnly(false)}
                className="font-medium text-blue-700 hover:underline whitespace-nowrap"
              >
                Clear filter
              </button>
            </div>
          )}

          {openPackages.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
              <Package className="w-8 h-8 text-slate-400 mx-auto mb-3" />
              <h3 className="font-semibold text-slate-900">
                {matchMyRoutesOnly
                  ? 'No package requests match your travel routes within ±15 days'
                  : 'No open package listings right now'}
              </h3>
              <p className="text-sm text-slate-500 mt-1">
                {matchMyRoutesOnly
                  ? 'Post an upcoming travel route or turn off the ±15-day route filter to browse all open corridors.'
                  : 'New sender requests matching your published routes will also notify you in real time.'}
              </p>
              {matchMyRoutesOnly && (
                <div className="mt-4 flex items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => setMatchMyRoutesOnly(false)}
                    className="px-4 py-2 bg-white border border-slate-300 hover:border-slate-400 text-slate-800 text-sm font-medium rounded-lg"
                  >
                    Show All Package Requests
                  </button>
                  <button
                    type="button"
                    onClick={onOpenCreateTripModal}
                    className="px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white text-sm font-medium rounded-lg"
                  >
                    Post Travel Route
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
              {openPackages.map((pkg) => {
                const matchInfo = findMatchingTripForPackage(pkg, myActiveTrips, 15);
                const isOwnPackage = pkg.senderId === currentUser.uid;
                const estPayout = Math.round(pkg.offeredFeeUsd * 0.92 * 100) / 100;
                return (
                  <div
                    key={pkg.id}
                    className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-slate-50/70 transition-colors"
                  >
                    <div className="flex items-start gap-4 min-w-0">
                      <button
                        type="button"
                        onClick={() => onViewUserProfile?.(pkg.senderId)}
                        className="shrink-0 rounded-full hover:opacity-85 transition-opacity"
                        title={`View ${pkg.senderName}'s profile`}
                      >
                        <Avatar src={pkg.senderAvatar} name={pkg.senderName} size="md" />
                      </button>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                          <button
                            type="button"
                            onClick={() => onViewUserProfile?.(pkg.senderId)}
                            className="font-medium text-slate-900 hover:text-blue-700 hover:underline transition-colors"
                          >
                            {pkg.senderName}
                            {isOwnPackage ? ' (Your Request)' : ''}
                          </button>
                          {pkg.senderVerified && (
                            <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                              <ShieldCheck className="w-3.5 h-3.5" />
                              Verified
                            </span>
                          )}
                          <span aria-hidden="true">·</span>
                          <span>{CATEGORY_LABELS[pkg.category]}</span>
                          {matchInfo && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-semibold text-blue-700">
                                Matches {matchInfo.trip.departureDate} route ·{' '}
                                {formatDayOffsetShort(matchInfo.dayDiff)}
                              </span>
                            </>
                          )}
                        </div>

                        <h3 className="font-semibold text-slate-900 mt-1">{pkg.title}</h3>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 mt-1">
                          <span className="font-medium text-slate-800">
                            {pkg.originCity} → {pkg.destinationCity}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">{pkg.weightKg} kg</span>
                          <span aria-hidden="true">·</span>
                          <span>{pkg.dimensions}</span>
                          <span aria-hidden="true">·</span>
                          <span>
                            Pickup {pkg.preferredPickupDate} ({pkg.preferredPickupWindow})
                          </span>
                        </div>
                        {pkg.notes && <p className="text-xs text-slate-500 mt-1.5">{pkg.notes}</p>}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between lg:justify-end gap-3 pt-3 lg:pt-0 border-t lg:border-t-0 border-slate-100 shrink-0">
                      <div className="text-left lg:text-right mr-2">
                        <p className="font-mono tabular-nums text-sm font-semibold text-emerald-700">
                          {formatCurrency(estPayout)} net
                        </p>
                        <p className="font-mono tabular-nums text-xs text-slate-500">
                          {formatCurrency(pkg.offeredFeeUsd)} offered
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setDetailsPackageId(pkg.id)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-slate-300 hover:border-blue-700 hover:text-blue-700 text-slate-800 text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0"
                      >
                        <Eye className="w-4 h-4" />
                        See More Details
                      </button>
                      <button
                        type="button"
                        disabled={isOwnPackage || busyId === pkg.id}
                        onClick={() => void handleClaimPackage(pkg)}
                        className="px-4 py-2 bg-blue-700 hover:bg-blue-800 disabled:bg-slate-200 disabled:text-slate-500 text-white text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0"
                      >
                        {isOwnPackage
                          ? 'Your Listing'
                          : busyId === pkg.id
                            ? 'Accepting...'
                            : 'Accept Job'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: MY TRAVEL ROUTES */}
      {activeTab === 'my_trips' && (
        <div className="space-y-4">
          {myTrips.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
              <Plane className="w-8 h-8 text-slate-400 mx-auto mb-3" />
              <h3 className="font-semibold text-slate-900">No travel routes posted yet</h3>
              <p className="text-sm text-slate-500 mt-1">
                List your upcoming flight, train, or drive itinerary along with available luggage
                capacity so senders can book your space.
              </p>
              <button
                type="button"
                onClick={onOpenCreateTripModal}
                className="mt-4 px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white text-sm font-medium rounded-lg"
              >
                Post Travel Route
              </button>
            </div>
          ) : (
            <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
              {myTrips.map((trip) => {
                const ModeIcon = MODE_ICON[trip.transportMode] || Plane;
                return (
                  <div
                    key={trip.id}
                    className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div>
                      <div className="flex items-center gap-2 text-xs text-slate-500">
                        <span
                          className={`font-semibold capitalize ${
                            trip.status === 'active' ? 'text-emerald-700' : 'text-slate-500'
                          }`}
                        >
                          {trip.status}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="capitalize">{trip.transportMode}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">{trip.departureDate}</span>
                        <span className="font-mono">{trip.departureTime}</span>
                      </div>
                      <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 mt-1">
                        <ModeIcon className="w-4 h-4 text-blue-700" />
                        <span>{trip.originCity}</span>
                        <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
                        <span>{trip.destinationCity}</span>
                      </div>
                      <p className="text-xs text-slate-500 mt-1">Pickup area: {trip.pickupArea}</p>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 shrink-0">
                      <div className="text-left sm:text-right mr-2">
                        <p className="font-mono tabular-nums text-sm font-semibold text-slate-900">
                          {trip.availableSpaceKg} kg free
                        </p>
                        <p className="font-mono tabular-nums text-xs text-slate-500">
                          {formatCurrency(trip.pricePerKgUsd)} / kg
                        </p>
                      </div>
                      {(trip.status === 'active' || trip.status === 'full') && (
                        <>
                          <button
                            type="button"
                            onClick={() => openEditTrip(trip)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-300 hover:border-blue-700 hover:text-blue-700 text-slate-700 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => setCancellingTrip(trip)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-300 hover:border-red-400 hover:text-red-700 text-slate-700 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            Cancel
                          </button>
                        </>
                      )}
                      {trip.status === 'cancelled' && (
                        <button
                          type="button"
                          onClick={() => setRemovingTrip(trip)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-300 hover:border-red-500 hover:text-red-700 text-slate-700 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Remove
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: COMPREHENSIVE EARNINGS REPORT */}
      {activeTab === 'earnings' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-6">
              <div>
                <div className="flex items-center gap-2">
                  <BarChart3 className="w-4 h-4 text-blue-700" />
                  <h2 className="font-display text-lg font-bold text-slate-900">
                    Daily Income &amp; Escrow Release Metrics
                  </h2>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  Tracks net traveler payouts (92% after escrow protection) released vs. currently
                  held in escrow.
                </p>
              </div>
              <div className="flex items-center gap-4 text-xs">
                <span className="inline-flex items-center gap-1.5 text-slate-700">
                  <span className="w-2.5 h-2.5 rounded-sm bg-blue-700 inline-block" />
                  Released Payouts
                </span>
                <span className="inline-flex items-center gap-1.5 text-slate-700">
                  <span className="w-2.5 h-2.5 rounded-sm bg-slate-300 inline-block" />
                  Held in Escrow
                </span>
              </div>
            </div>

            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={dailyEarningsData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis dataKey="day" tick={{ fontSize: 12, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <YAxis
                    tick={{ fontSize: 12, fill: '#64748B' }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) => `$${v}`}
                  />
                  <Tooltip
                    formatter={(value: unknown) => formatCurrency(Number(value) || 0)}
                    contentStyle={{
                      borderRadius: '8px',
                      border: '1px solid #E2E8F0',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="released" name="Released Payout" fill="#1D4ED8" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="inEscrow" name="In Escrow" fill="#CBD5E1" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Payout Ledger Table */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200">
              <h3 className="font-display text-base font-bold text-slate-900">
                Escrow Payout Ledger
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                    <th className="py-3 px-5">Reference</th>
                    <th className="py-3 px-5">Route &amp; Package</th>
                    <th className="py-3 px-5">Escrow Status</th>
                    <th className="py-3 px-5">Updated</th>
                    <th className="py-3 px-5 text-right">Net Payout</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-sm">
                  {myDeliveries.map((del) => (
                    <tr
                      key={del.id}
                      onClick={() => onOpenDelivery(del)}
                      className="hover:bg-slate-50 cursor-pointer transition-colors"
                    >
                      <td className="py-3 px-5 font-mono text-xs text-slate-600">
                        {del.escrowReference}
                      </td>
                      <td className="py-3 px-5">
                        <p className="font-medium text-slate-900 truncate max-w-xs">
                          {del.packageTitle}
                        </p>
                        <p className="text-xs text-slate-500">
                          {del.originCity} → {del.destinationCity}
                        </p>
                      </td>
                      <td className="py-3 px-5 text-xs font-medium">
                        <span
                          className={
                            del.escrowStatus === 'released'
                              ? 'text-emerald-700'
                              : del.escrowStatus === 'disputed'
                                ? 'text-red-700'
                                : 'text-amber-700'
                          }
                        >
                          {ESCROW_STATUS_LABELS[del.escrowStatus]}
                        </span>
                      </td>
                      <td className="py-3 px-5 font-mono tabular-nums text-xs text-slate-500">
                        {formatTimestamp(del.updatedAt)}
                      </td>
                      <td className="py-3 px-5 text-right font-mono tabular-nums font-semibold text-slate-900">
                        {formatCurrency(del.travelerPayoutUsd)}
                      </td>
                    </tr>
                  ))}
                  {myDeliveries.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-sm text-slate-500">
                        Completed and active escrow payouts will appear here automatically.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* POST NEW TRAVEL ROUTE MODAL */}
      {showCreateTripModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full max-h-[90vh] overflow-y-auto">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-slate-900">
                Publish Travel Itinerary &amp; Luggage Space
              </h2>
              <button
                type="button"
                onClick={onCloseCreateTripModal}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={(e) => void handleCreateTrip(e)} className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Origin City
                  </label>
                  <input
                    type="text"
                    required
                    value={originCity}
                    onChange={(e) => setOriginCity(e.target.value)}
                    placeholder="New York"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Destination City
                  </label>
                  <input
                    type="text"
                    required
                    value={destinationCity}
                    onChange={(e) => setDestinationCity(e.target.value)}
                    placeholder="Toronto"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Departure Date
                  </label>
                  <input
                    type="date"
                    required
                    value={departureDate}
                    onChange={(e) => setDepartureDate(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Departure Time
                  </label>
                  <input
                    type="text"
                    required
                    value={departureTime}
                    onChange={(e) => setDepartureTime(e.target.value)}
                    placeholder="10:00 AM"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Arrival Date
                  </label>
                  <input
                    type="date"
                    required
                    value={arrivalDate}
                    onChange={(e) => setArrivalDate(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Transport Mode
                  </label>
                  <select
                    value={transportMode}
                    onChange={(e) => setTransportMode(e.target.value as TransportMode)}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg text-sm bg-white"
                  >
                    <option value="flight">Flight</option>
                    <option value="train">Train</option>
                    <option value="drive">Drive</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Spare Space (kg)
                  </label>
                  <input
                    type="number"
                    required
                    min="1"
                    max="100"
                    value={availableSpaceKg}
                    onChange={(e) => setAvailableSpaceKg(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Rate ($ / kg)
                  </label>
                  <input
                    type="number"
                    required
                    min="1"
                    max="500"
                    value={pricePerKgUsd}
                    onChange={(e) => setPricePerKgUsd(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Preferred Pickup Neighborhood / Terminal
                </label>
                <input
                  type="text"
                  required
                  value={pickupArea}
                  onChange={(e) => setPickupArea(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Traveler Notes &amp; Restrictions
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="e.g. Carry-on items only, happy to meet near Union Station upon arrival..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={onCloseCreateTripModal}
                  className="px-4 py-2 text-sm font-medium text-slate-600 hover:text-slate-900"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingTrip}
                  className="px-5 py-2 bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-sm font-medium rounded-lg transition-colors"
                >
                  {savingTrip ? 'Publishing...' : 'Publish Travel Route'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* EDIT TRAVEL ROUTE MODAL */}
      {editingTrip && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full max-h-[90vh] overflow-y-auto">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-slate-900">
                Edit Travel Route
              </h2>
              <button
                type="button"
                onClick={() => setEditingTrip(null)}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSaveTripEdit(e)} className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Origin City
                  </label>
                  <input
                    type="text"
                    required
                    value={editOrigin}
                    onChange={(e) => setEditOrigin(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Destination City
                  </label>
                  <input
                    type="text"
                    required
                    value={editDest}
                    onChange={(e) => setEditDest(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Departure Date
                  </label>
                  <input
                    type="date"
                    required
                    value={editDepDate}
                    onChange={(e) => setEditDepDate(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Departure Time
                  </label>
                  <input
                    type="text"
                    required
                    value={editDepTime}
                    onChange={(e) => setEditDepTime(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Arrival Date
                  </label>
                  <input
                    type="date"
                    required
                    value={editArrDate}
                    onChange={(e) => setEditArrDate(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Mode
                  </label>
                  <select
                    value={editMode}
                    onChange={(e) => setEditMode(e.target.value as TransportMode)}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg text-sm bg-white"
                  >
                    <option value="flight">Flight</option>
                    <option value="train">Train</option>
                    <option value="drive">Drive</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Space (kg)
                  </label>
                  <input
                    type="number"
                    required
                    min="0"
                    max="100"
                    value={editSpaceKg}
                    onChange={(e) => setEditSpaceKg(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Rate ($/kg)
                  </label>
                  <input
                    type="number"
                    required
                    min="1"
                    max="500"
                    value={editRate}
                    onChange={(e) => setEditRate(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Availability
                  </label>
                  <select
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value as 'active' | 'full')}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg text-sm bg-white"
                  >
                    <option value="active">Active</option>
                    <option value="full">Full</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Pickup Area / Terminal
                </label>
                <input
                  type="text"
                  required
                  value={editPickupArea}
                  onChange={(e) => setEditPickupArea(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Notes
                </label>
                <textarea
                  rows={2}
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingTrip(null)}
                  className="px-4 py-2 text-sm font-medium text-slate-600 hover:text-slate-900"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={savingTripEdit}
                  className="px-5 py-2 bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-sm font-medium rounded-lg transition-colors"
                >
                  {savingTripEdit ? 'Saving...' : 'Save Route Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CANCEL TRAVEL ROUTE CONFIRMATION MODAL */}
      {cancellingTrip && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4">
            <h2 className="font-display text-lg font-bold text-slate-900">
              Cancel Travel Route?
            </h2>
            <p className="text-sm text-slate-600">
              Your route{' '}
              <span className="font-semibold text-slate-900">
                {cancellingTrip.originCity} → {cancellingTrip.destinationCity}
              </span>{' '}
              ({cancellingTrip.departureDate}) will be marked cancelled and removed from sender
              search results.
            </p>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setCancellingTrip(null)}
                className="px-4 py-2 text-sm font-medium text-slate-600 hover:text-slate-900"
              >
                Keep Route
              </button>
              <button
                type="button"
                disabled={cancellingTripBusy}
                onClick={() => void handleConfirmCancelTrip()}
                className="px-4 py-2 bg-red-700 hover:bg-red-800 disabled:opacity-60 text-white text-sm font-medium rounded-lg transition-colors"
              >
                {cancellingTripBusy ? 'Cancelling...' : 'Confirm Cancel Route'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* REMOVE CANCELLED TRAVEL ROUTE CONFIRMATION MODAL */}
      {removingTrip && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4">
            <h2 className="font-display text-lg font-bold text-slate-900">
              Remove Cancelled Travel Route?
            </h2>
            <p className="text-sm text-slate-600">
              This will permanently remove your cancelled route{' '}
              <span className="font-semibold text-slate-900">
                {removingTrip.originCity} → {removingTrip.destinationCity}
              </span>{' '}
              ({removingTrip.departureDate}) from your travel history.
            </p>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setRemovingTrip(null)}
                className="px-4 py-2 text-sm font-medium text-slate-600 hover:text-slate-900"
              >
                Keep
              </button>
              <button
                type="button"
                disabled={removingTripBusy}
                onClick={() => void handleConfirmRemoveTrip()}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-red-700 hover:bg-red-800 disabled:opacity-60 text-white text-sm font-medium rounded-lg transition-colors"
              >
                <Trash2 className="w-4 h-4" />
                {removingTripBusy ? 'Removing...' : 'Remove Route'}
              </button>
            </div>
          </div>
        </div>
      )}

      <VerificationRequiredModal
        isOpen={verificationModalOpen}
        actionLabel="accept delivery jobs"
        verificationStatus={profile.verificationStatus}
        onClose={() => setVerificationModalOpen(false)}
        onGoToVerification={onOpenProfile}
      />
    </div>
  );
}
