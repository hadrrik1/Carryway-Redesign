import React, { useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  Car,
  CheckCircle2,
  Eye,
  Filter,
  Lock,
  MapPin,
  MessageSquare,
  Package,
  Pencil,
  Plane,
  Plus,
  Search,
  ShieldCheck,
  Star,
  Train,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import {
  bookTripAsSender,
  cancelDeliveryBeforePickup,
  cancelPackageListing,
  createPackageListing,
  removeCancelledDelivery,
  removeCancelledPackageListing,
  startOrGetDirectConversation,
  updateDeliveryDetails,
  updatePackageListing,
} from '../services/carrywayService';
import {
  CATEGORY_LABELS,
  Delivery,
  DELIVERY_STATUS_LABELS,
  DirectConversation,
  ESCROW_STATUS_LABELS,
  formatCurrency,
  formatTimestamp,
  PackageCategory,
  PackageListing,
  PublicProfile,
  Review,
  TravelTrip,
} from '../types/models';
import { Avatar } from './Avatar';
import { VerificationRequiredModal } from './VerificationRequiredModal';
import {
  cityMatchesQuery,
  findMatchingPackageForTrip,
  formatDayOffsetShort,
  getWindowRangeLabel,
  isTripWithinDaysOfDate,
} from '../utils/routeMatching';

export type SenderTab = 'find_travelers' | 'my_shipments' | 'my_packages';

interface SenderWorkspaceProps {
  activeTab: SenderTab;
  onChangeTab: (tab: SenderTab) => void;
  currentUser: User;
  profile: PublicProfile;
  profiles: PublicProfile[];
  reviews: Review[];
  trips: TravelTrip[];
  packages: PackageListing[];
  deliveries: Delivery[];
  conversations: DirectConversation[];
  onOpenConversationThread: (conversationId: string) => void;
  onOpenDelivery: (delivery: Delivery) => void;
  onOpenProfile: () => void;
  onViewUserProfile?: (uid: string) => void;
  initialTripDetailsId?: string | null;
  onClearInitialTripDetailsId?: () => void;
  showCreatePackageModal: boolean;
  onCloseCreatePackageModal: () => void;
  onOpenCreatePackageModal: () => void;
}

const MODE_ICON = {
  flight: Plane,
  train: Train,
  drive: Car,
};

export function SenderWorkspace({
  activeTab,
  onChangeTab,
  currentUser,
  profile,
  profiles,
  reviews,
  trips,
  packages,
  deliveries,
  conversations,
  onOpenConversationThread,
  onOpenDelivery,
  onOpenProfile,
  onViewUserProfile,
  initialTripDetailsId = null,
  onClearInitialTripDetailsId,
  showCreatePackageModal,
  onCloseCreatePackageModal,
  onOpenCreatePackageModal,
}: SenderWorkspaceProps) {
  // Search filters
  const [originQuery, setOriginQuery] = useState('');
  const [destQuery, setDestQuery] = useState('');
  const [minKg, setMinKg] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [matchMyPackagesOnly, setMatchMyPackagesOnly] = useState(false);

  // Selected trip for "See More Details" page
  const [detailsTripId, setDetailsTripId] = useState<string | null>(initialTripDetailsId);
  const [startingChat, setStartingChat] = useState(false);

  useEffect(() => {
    if (initialTripDetailsId) {
      setDetailsTripId(initialTripDetailsId);
      onClearInitialTripDetailsId?.();
    }
  }, [initialTripDetailsId, onClearInitialTripDetailsId]);

  // Booking modal state
  const [bookingTrip, setBookingTrip] = useState<TravelTrip | null>(null);
  const [verificationModalOpen, setVerificationModalOpen] = useState(false);
  const [bookTitle, setBookTitle] = useState('');
  const [bookWeight, setBookWeight] = useState('3');
  const [bookPickup, setBookPickup] = useState('Morning handoff (9:00 AM - 11:00 AM)');
  const [bookIntro, setBookIntro] = useState('');
  const [bookingBusy, setBookingBusy] = useState(false);

  // Create package listing modal state
  const [pkgTitle, setPkgTitle] = useState('');
  const [pkgCategory, setPkgCategory] = useState<PackageCategory>('family_care');
  const [pkgOrigin, setPkgOrigin] = useState('New York');
  const [pkgDest, setPkgDest] = useState('Toronto');
  const [pkgWeight, setPkgWeight] = useState('3.0');
  const [pkgDims, setPkgDims] = useState('30 x 22 x 15 cm');
  const [pkgDate, setPkgDate] = useState('2026-12-08');
  const [pkgWindow, setPkgWindow] = useState('Afternoon (1:00 PM - 5:00 PM)');
  const [pkgFee, setPkgFee] = useState('45');
  const [pkgNotes, setPkgNotes] = useState('');
  const [creatingPkg, setCreatingPkg] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  // Edit / Cancel Shipment (My Shipments) state
  const [editingDelivery, setEditingDelivery] = useState<Delivery | null>(null);
  const [editDelTitle, setEditDelTitle] = useState('');
  const [editDelOrigin, setEditDelOrigin] = useState('');
  const [editDelDest, setEditDelDest] = useState('');
  const [editDelWeight, setEditDelWeight] = useState('1');
  const [editDelPickup, setEditDelPickup] = useState('');
  const [editDelNote, setEditDelNote] = useState('');
  const [savingDeliveryEdit, setSavingDeliveryEdit] = useState(false);

  const [cancellingDelivery, setCancellingDelivery] = useState<Delivery | null>(null);
  const [cancellingBusy, setCancellingBusy] = useState(false);

  // Edit open package listing (My Package Listings) state
  const [editingPackage, setEditingPackage] = useState<PackageListing | null>(null);
  const [editPkgTitle, setEditPkgTitle] = useState('');
  const [editPkgCategory, setEditPkgCategory] = useState<PackageCategory>('family_care');
  const [editPkgWeight, setEditPkgWeight] = useState('1');
  const [editPkgDims, setEditPkgDims] = useState('');
  const [editPkgDate, setEditPkgDate] = useState('');
  const [editPkgWindow, setEditPkgWindow] = useState('');
  const [editPkgFee, setEditPkgFee] = useState('30');
  const [editPkgNotes, setEditPkgNotes] = useState('');
  const [savingPackageEdit, setSavingPackageEdit] = useState(false);

  // Remove cancelled package / shipment confirmation state
  const [removingPackage, setRemovingPackage] = useState<PackageListing | null>(null);
  const [removingPackageBusy, setRemovingPackageBusy] = useState(false);
  const [removingDelivery, setRemovingDelivery] = useState<Delivery | null>(null);
  const [removingDeliveryBusy, setRemovingDeliveryBusy] = useState(false);

  const myShipments = useMemo(
    () => deliveries.filter((d) => d.senderId === currentUser.uid),
    [deliveries, currentUser.uid],
  );

  const myPackages = useMemo(
    () => packages.filter((p) => p.senderId === currentUser.uid),
    [packages, currentUser.uid],
  );

  const myOpenPackages = useMemo(
    () => myPackages.filter((p) => p.status === 'open'),
    [myPackages],
  );

  const detailsTrip = useMemo(
    () => (detailsTripId ? trips.find((t) => t.id === detailsTripId) || null : null),
    [detailsTripId, trips],
  );

  const detailsTripProfile = useMemo(
    () =>
      detailsTrip
        ? profiles.find((p) => p.uid === detailsTrip.travelerId) || null
        : null,
    [detailsTrip, profiles],
  );

  const detailsTripReviews = useMemo(
    () =>
      detailsTrip
        ? reviews
            .filter(
              (r) => r.revieweeId === detailsTrip.travelerId && r.roleReviewed === 'traveler',
            )
            .slice(0, 4)
        : [],
    [detailsTrip, reviews],
  );

  const handleMessageTraveler = async (trip: TravelTrip) => {
    if (startingChat || trip.travelerId === currentUser.uid) return;
    setStartingChat(true);
    try {
      const convId = await startOrGetDirectConversation(
        currentUser,
        profile,
        {
          senderId: currentUser.uid,
          travelerId: trip.travelerId,
          senderName: profile.displayName,
          travelerName: trip.travelerName,
          senderAvatar: profile.avatarUrl,
          travelerAvatar: trip.travelerAvatar,
          contextType: 'trip',
          contextId: trip.id,
          contextTitle: `${trip.originCity} → ${trip.destinationCity} (${trip.departureDate})`,
          routeLabel: `${trip.originCity} → ${trip.destinationCity}`,
        },
        conversations,
      );
      setDetailsTripId(null);
      onOpenConversationThread(convId);
    } finally {
      setStartingChat(false);
    }
  };

  const packageMatchedTripsCount = useMemo(
    () =>
      trips.filter(
        (t) =>
          t.status === 'active' &&
          findMatchingPackageForTrip(t, myOpenPackages, 15) !== null,
      ).length,
    [trips, myOpenPackages],
  );

  const filteredTrips = useMemo(() => {
    const minKgNum = Number(minKg) || 0;

    const list = trips.filter((t) => {
      if (t.status !== 'active') return false;
      if (matchMyPackagesOnly && !findMatchingPackageForTrip(t, myOpenPackages, 15)) {
        return false;
      }
      if (originQuery.trim() && !cityMatchesQuery(t.originCity, originQuery)) return false;
      if (destQuery.trim() && !cityMatchesQuery(t.destinationCity, destQuery)) return false;
      if (minKgNum > 0 && t.availableSpaceKg < minKgNum) return false;
      if (dateFilter && !isTripWithinDaysOfDate(t, dateFilter, 15)) return false;
      if (verifiedOnly && !t.travelerVerified) return false;
      return true;
    });

    if (matchMyPackagesOnly) {
      return [...list].sort((a, b) => {
        const ma = findMatchingPackageForTrip(a, myOpenPackages, 15);
        const mb = findMatchingPackageForTrip(b, myOpenPackages, 15);
        return Math.abs(ma?.dayDiff ?? 999) - Math.abs(mb?.dayDiff ?? 999);
      });
    }

    return list;
  }, [
    trips,
    originQuery,
    destQuery,
    minKg,
    dateFilter,
    verifiedOnly,
    matchMyPackagesOnly,
    myOpenPackages,
  ]);

  const activeCount = myShipments.filter(
    (d) => !['completed', 'cancelled', 'rejected'].includes(d.status),
  ).length;
  const escrowLocked = myShipments
    .filter((d) => d.escrowStatus === 'funded_in_escrow' || d.escrowStatus === 'disputed')
    .reduce((acc, d) => acc + d.amountUsd, 0);

  const handleRequestBookSpace = (trip: TravelTrip) => {
    if (profile.verificationStatus !== 'verified') {
      setVerificationModalOpen(true);
      return;
    }
    setBookingTrip(trip);
    setBookWeight(String(Math.min(3, trip.availableSpaceKg)));
    setBookPickup(`${trip.departureDate} · ${trip.pickupArea}`);
  };

  const handleBookSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bookingTrip || !bookTitle.trim() || bookingBusy) return;
    if (profile.verificationStatus !== 'verified') {
      setBookingTrip(null);
      setVerificationModalOpen(true);
      return;
    }
    setBookingBusy(true);
    try {
      await bookTripAsSender(currentUser, profile, bookingTrip, {
        packageTitle: bookTitle,
        weightKg: Number(bookWeight) || 1,
        pickupWindow: bookPickup,
        introMessage: bookIntro,
      });
      setBookingTrip(null);
      setBookTitle('');
      setBookIntro('');
      setToast(
        `Escrow funded and delivery requested with ${bookingTrip.travelerName}. Track live updates in My Shipments.`,
      );
      onChangeTab('my_shipments');
    } finally {
      setBookingBusy(false);
    }
  };

  const openEditDelivery = (del: Delivery) => {
    setEditingDelivery(del);
    setEditDelTitle(del.packageTitle);
    setEditDelOrigin(del.originCity);
    setEditDelDest(del.destinationCity);
    setEditDelWeight(String(del.weightKg));
    setEditDelPickup(del.pickupWindow);
    setEditDelNote('');
  };

  const handleSaveDeliveryEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingDelivery || !editDelTitle.trim() || savingDeliveryEdit) return;
    setSavingDeliveryEdit(true);
    try {
      await updateDeliveryDetails(currentUser, editingDelivery, {
        packageTitle: editDelTitle,
        originCity: editDelOrigin,
        destinationCity: editDelDest,
        weightKg: Number(editDelWeight) || editingDelivery.weightKg,
        pickupWindow: editDelPickup,
        note: editDelNote,
      });
      setEditingDelivery(null);
      setToast('Shipment package details updated.');
    } finally {
      setSavingDeliveryEdit(false);
    }
  };

  const handleConfirmCancelDelivery = async () => {
    if (!cancellingDelivery || cancellingBusy) return;
    setCancellingBusy(true);
    try {
      await cancelDeliveryBeforePickup(currentUser, cancellingDelivery);
      setToast(
        `Cancelled "${cancellingDelivery.packageTitle}" and refunded ${formatCurrency(cancellingDelivery.amountUsd)} from escrow.`,
      );
      setCancellingDelivery(null);
    } finally {
      setCancellingBusy(false);
    }
  };

  const openEditPackage = (pkg: PackageListing) => {
    setEditingPackage(pkg);
    setEditPkgTitle(pkg.title);
    setEditPkgCategory(pkg.category);
    setEditPkgWeight(String(pkg.weightKg));
    setEditPkgDims(pkg.dimensions);
    setEditPkgDate(pkg.preferredPickupDate);
    setEditPkgWindow(pkg.preferredPickupWindow);
    setEditPkgFee(String(pkg.offeredFeeUsd));
    setEditPkgNotes(pkg.notes);
  };

  const handleSavePackageEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPackage || !editPkgTitle.trim() || savingPackageEdit) return;
    setSavingPackageEdit(true);
    try {
      await updatePackageListing(editingPackage.id, {
        title: editPkgTitle,
        category: editPkgCategory,
        weightKg: Number(editPkgWeight) || editingPackage.weightKg,
        dimensions: editPkgDims,
        preferredPickupDate: editPkgDate,
        preferredPickupWindow: editPkgWindow,
        offeredFeeUsd: Number(editPkgFee) || editingPackage.offeredFeeUsd,
        notes: editPkgNotes,
      });
      setEditingPackage(null);
      setToast('Package listing updated.');
    } finally {
      setSavingPackageEdit(false);
    }
  };

  const handleConfirmRemovePackage = async () => {
    if (!removingPackage || removingPackageBusy) return;
    setRemovingPackageBusy(true);
    try {
      await removeCancelledPackageListing(removingPackage.id);
      setToast(`Removed cancelled package "${removingPackage.title}".`);
      setRemovingPackage(null);
    } finally {
      setRemovingPackageBusy(false);
    }
  };

  const handleConfirmRemoveDelivery = async () => {
    if (!removingDelivery || removingDeliveryBusy) return;
    setRemovingDeliveryBusy(true);
    try {
      await removeCancelledDelivery(removingDelivery.id);
      setToast(`Removed cancelled shipment "${removingDelivery.packageTitle}".`);
      setRemovingDelivery(null);
    } finally {
      setRemovingDeliveryBusy(false);
    }
  };

  const handleCreatePackage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pkgTitle.trim() || creatingPkg) return;
    setCreatingPkg(true);
    try {
      await createPackageListing(
        currentUser,
        profile,
        {
          title: pkgTitle,
          category: pkgCategory,
          originCity: pkgOrigin,
          destinationCity: pkgDest,
          weightKg: Number(pkgWeight) || 1,
          dimensions: pkgDims,
          preferredPickupDate: pkgDate,
          preferredPickupWindow: pkgWindow,
          offeredFeeUsd: Number(pkgFee) || 30,
          notes: pkgNotes,
        },
        trips,
      );
      setPkgTitle('');
      setPkgNotes('');
      onCloseCreatePackageModal();
      setToast('Package listing published! Travelers on matching routes have been notified.');
      onChangeTab('my_packages');
    } finally {
      setCreatingPkg(false);
    }
  };

  const computedBookingSubtotal = bookingTrip
    ? Math.max(15, Math.round((Number(bookWeight) || 1) * bookingTrip.pricePerKgUsd * 100) / 100)
    : 0;
  const computedEscrowFee = Math.round(computedBookingSubtotal * 0.08 * 100) / 100;
  const computedTotal = Math.round((computedBookingSubtotal + computedEscrowFee) * 100) / 100;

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

      {/* Sender Summary Band */}
      <div className="grid grid-cols-1 sm:grid-cols-3 bg-[#0B192C] text-white rounded-2xl divide-y sm:divide-y-0 sm:divide-x divide-white/10 overflow-hidden">
        <div className="p-6">
          <p className="text-[14px] text-slate-300">Active shipments</p>
          <p className="font-display tabular-nums text-[1.75rem] font-bold tracking-[-0.02em] text-white mt-1.5">
            {activeCount}
          </p>
          <p className="text-[13px] text-slate-400 mt-1">Live checkpoints and encrypted chat</p>
        </div>
        <div className="p-6">
          <p className="text-[14px] text-slate-300">Protected in escrow</p>
          <p className="font-display tabular-nums text-[1.75rem] font-bold tracking-[-0.02em] text-emerald-300 mt-1.5">
            {formatCurrency(escrowLocked)}
          </p>
          <p className="text-[13px] text-slate-400 mt-1">Released only on confirmed receipt</p>
        </div>
        <div className="p-6">
          <p className="text-[14px] text-slate-300">Open package listings</p>
          <p className="font-display tabular-nums text-[1.75rem] font-bold tracking-[-0.02em] text-white mt-1.5">
            {myPackages.filter((p) => p.status === 'open').length}
          </p>
          <p className="text-[13px] text-slate-400 mt-1">Visible to verified route travelers</p>
        </div>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#DDE2EA]">
        <div
          className="flex flex-wrap items-center gap-7 sm:gap-9"
          role="tablist"
          aria-label="Sender sections"
        >
          {(
            [
              { id: 'find_travelers', label: 'Travelers', count: filteredTrips.length },
              { id: 'my_packages', label: 'My packages', count: myPackages.length },
              { id: 'my_shipments', label: 'My shipments', count: myShipments.length },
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
                  setDetailsTripId(null);
                  onChangeTab(tab.id);
                }}
                className={`pb-3.5 pt-1 inline-flex items-baseline gap-2 font-display text-[1rem] font-bold tracking-[-0.015em] border-b-2 -mb-px transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive
                    ? 'border-[#154EC1] text-[#0B192C]'
                    : 'border-transparent text-[#4A5A70] hover:text-[#0B192C] hover:border-[#CBD5E1]'
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`font-sans tabular-nums text-[14px] font-semibold ${
                    isActive ? 'text-[#154EC1]' : 'text-[#4A5A70]'
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* TAB 1: FIND TRAVELERS (LIST OR SEE MORE DETAILS PAGE) */}
      {activeTab === 'find_travelers' && detailsTrip && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setDetailsTripId(null)}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
            >
              <ArrowLeft className="w-4 h-4" />
              Back to Travelers
            </button>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={detailsTrip.travelerId === currentUser.uid || startingChat}
                onClick={() => void handleMessageTraveler(detailsTrip)}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-white border border-slate-300 hover:border-blue-700 hover:text-blue-700 disabled:opacity-50 text-slate-800 text-sm font-medium rounded-lg transition-colors whitespace-nowrap"
              >
                <MessageSquare className="w-4 h-4" />
                {startingChat ? 'Opening Chat...' : 'Message Traveler'}
              </button>
              <button
                type="button"
                disabled={detailsTrip.travelerId === currentUser.uid}
                onClick={() => handleRequestBookSpace(detailsTrip)}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-700 hover:bg-blue-800 disabled:bg-slate-200 disabled:text-slate-500 text-white text-sm font-medium rounded-lg transition-colors whitespace-nowrap"
              >
                <Lock className="w-4 h-4" />
                {detailsTrip.travelerId === currentUser.uid ? 'Your Listing' : 'Book Space'}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Left 8 cols: Full Trip & Traveler Details */}
            <div className="lg:col-span-8 space-y-6">
              <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
                <div className="flex items-start gap-4">
                  <button
                    type="button"
                    onClick={() => onViewUserProfile?.(detailsTrip.travelerId)}
                    className="shrink-0 rounded-full hover:opacity-85 transition-opacity"
                    title={`View ${detailsTrip.travelerName}'s profile`}
                  >
                    <Avatar
                      src={detailsTrip.travelerAvatar}
                      name={detailsTrip.travelerName}
                      size="lg"
                    />
                  </button>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onViewUserProfile?.(detailsTrip.travelerId)}
                        className="font-display text-xl font-bold text-slate-900 hover:text-blue-700 hover:underline transition-colors text-left"
                      >
                        {detailsTrip.travelerName}
                        {detailsTrip.travelerId === currentUser.uid ? ' (Your Trip)' : ''}
                      </button>
                      {detailsTrip.travelerVerified ? (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                          <ShieldCheck className="w-3.5 h-3.5" />
                          Verified ID
                        </span>
                      ) : (
                        <span className="text-xs font-medium text-amber-700">Unverified</span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 mt-1">
                      <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                        <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
                        {detailsTrip.travelerRating.toFixed(2)}
                        {detailsTripProfile ? ` (${detailsTripProfile.reviewCount} reviews)` : ''}
                      </span>
                      {detailsTripProfile?.homeCity && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>Based in {detailsTripProfile.homeCity}</span>
                        </>
                      )}
                      {detailsTripProfile && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            {detailsTripProfile.completedDeliveries} completed deliveries
                          </span>
                        </>
                      )}
                    </div>
                    {detailsTripProfile?.bio && (
                      <p className="text-sm text-slate-600 mt-2.5 leading-relaxed">
                        {detailsTripProfile.bio}
                      </p>
                    )}
                  </div>
                </div>

                <div className="border-t border-slate-200 pt-5">
                  <p className="text-xs font-medium text-slate-500 mb-2">Travel Corridor &amp; Mode</p>
                  <div className="flex flex-wrap items-center gap-2.5 text-lg font-display font-bold text-slate-900">
                    {(() => {
                      const DetailIcon = MODE_ICON[detailsTrip.transportMode] || Plane;
                      return <DetailIcon className="w-5 h-5 text-blue-700" />;
                    })()}
                    <span>{detailsTrip.originCity}</span>
                    <ArrowRight className="w-4 h-4 text-slate-400" />
                    <span>{detailsTrip.destinationCity}</span>
                    <span className="text-sm font-sans font-medium text-slate-500 capitalize">
                      ({detailsTrip.transportMode})
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 border-t border-slate-200 pt-5 text-sm">
                  <div>
                    <p className="text-xs text-slate-500">Departure Date &amp; Time</p>
                    <p className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
                      {detailsTrip.departureDate} · {detailsTrip.departureTime}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Estimated Arrival Date</p>
                    <p className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
                      {detailsTrip.arrivalDate}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Pickup Area / Terminal</p>
                    <p className="font-medium text-slate-900 mt-0.5">{detailsTrip.pickupArea}</p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Available Luggage Capacity</p>
                    <p className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
                      {detailsTrip.availableSpaceKg} kg free ·{' '}
                      {formatCurrency(detailsTrip.pricePerKgUsd)} / kg
                    </p>
                  </div>
                </div>

                <div className="border-t border-slate-200 pt-5">
                  <p className="text-xs font-medium text-slate-500 mb-1.5">
                    Traveler Instructions &amp; Notes
                  </p>
                  <p className="text-sm text-slate-700 leading-relaxed">
                    {detailsTrip.notes ||
                      'No extra notes provided. Message the traveler directly for handoff or item size questions.'}
                  </p>
                </div>
              </div>

              {/* Public Reviews of this Traveler */}
              <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                <h3 className="font-display text-base font-bold text-slate-900">
                  Recent Reviews for {detailsTrip.travelerName} ({detailsTripReviews.length})
                </h3>
                {detailsTripReviews.length === 0 ? (
                  <p className="text-sm text-slate-500">
                    No written reviews yet on this traveler’s public profile.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-200">
                    {detailsTripReviews.map((rev) => (
                      <div key={rev.id} className="py-3.5 first:pt-0 last:pb-0 space-y-1">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-slate-900">{rev.reviewerName}</span>
                          <span className="font-mono text-slate-500">
                            {rev.rating} / 5 · {formatTimestamp(rev.createdAt)}
                          </span>
                        </div>
                        <p className="text-sm text-slate-600">{rev.comment}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Right 4 cols: Escrow Pricing & Direct Actions Card */}
            <div className="lg:col-span-4 space-y-4">
              <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                <div>
                  <p className="text-xs text-slate-500">Courier Rate</p>
                  <p className="font-mono tabular-nums text-2xl font-bold text-slate-900 mt-0.5">
                    {formatCurrency(detailsTrip.pricePerKgUsd)}
                    <span className="text-sm font-normal text-slate-500"> / kg</span>
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    Up to {detailsTrip.availableSpaceKg} kg available · 8% escrow protection
                  </p>
                </div>

                <div className="border-t border-slate-200 pt-4 space-y-2 text-xs text-slate-600">
                  <div className="flex justify-between">
                    <span>Est. 2 kg parcel (incl. escrow)</span>
                    <span className="font-mono tabular-nums font-medium text-slate-900">
                      {formatCurrency(Math.max(15, 2 * detailsTrip.pricePerKgUsd) * 1.08)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>Est. 5 kg parcel (incl. escrow)</span>
                    <span className="font-mono tabular-nums font-medium text-slate-900">
                      {formatCurrency(Math.max(15, 5 * detailsTrip.pricePerKgUsd) * 1.08)}
                    </span>
                  </div>
                </div>

                <div className="space-y-2.5 pt-2">
                  <button
                    type="button"
                    disabled={detailsTrip.travelerId === currentUser.uid}
                    onClick={() => handleRequestBookSpace(detailsTrip)}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-blue-700 hover:bg-blue-800 disabled:bg-slate-200 disabled:text-slate-500 text-white text-sm font-medium rounded-lg transition-colors"
                  >
                    <Lock className="w-4 h-4" />
                    {detailsTrip.travelerId === currentUser.uid ? 'Your Listing' : 'Book Space'}
                  </button>
                  <button
                    type="button"
                    disabled={detailsTrip.travelerId === currentUser.uid || startingChat}
                    onClick={() => void handleMessageTraveler(detailsTrip)}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-white border border-slate-300 hover:border-blue-700 hover:text-blue-700 disabled:opacity-50 text-slate-800 text-sm font-medium rounded-lg transition-colors"
                  >
                    <MessageSquare className="w-4 h-4" />
                    {startingChat ? 'Opening Conversation...' : 'Message for More Info'}
                  </button>
                </div>

                <p className="text-xs text-slate-500 pt-2 border-t border-slate-200 leading-relaxed">
                  Funds are held safely in CarryWay Escrow and only released to{' '}
                  {detailsTrip.travelerName} after you confirm receipt in{' '}
                  {detailsTrip.destinationCity}.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'find_travelers' && !detailsTrip && (
        <div className="space-y-5">
          {/* Search & Route Filter Bar */}
          <div className="bg-white border border-[#DDE2EA] rounded-2xl p-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <div className="relative">
                <Search className="w-4 h-4 text-[#4A5A70] absolute left-3.5 top-3" />
                <input
                  type="text"
                  value={originQuery}
                  onChange={(e) => setOriginQuery(e.target.value)}
                  placeholder="From city (e.g. New York)"
                  className="w-full pl-10 pr-3 py-2.5 bg-[#F4F5F7] border border-[#DDE2EA] rounded-lg text-[14px] text-[#0B192C] placeholder:text-[#4A5A70] focus:outline-none focus:ring-2 focus:ring-[#154EC1] focus:bg-white transition-colors duration-150"
                />
              </div>
              <div className="relative">
                <MapPin className="w-4 h-4 text-[#4A5A70] absolute left-3.5 top-3" />
                <input
                  type="text"
                  value={destQuery}
                  onChange={(e) => setDestQuery(e.target.value)}
                  placeholder="To city (e.g. Toronto)"
                  className="w-full pl-10 pr-3 py-2.5 bg-[#F4F5F7] border border-[#DDE2EA] rounded-lg text-[14px] text-[#0B192C] placeholder:text-[#4A5A70] focus:outline-none focus:ring-2 focus:ring-[#154EC1] focus:bg-white transition-colors duration-150"
                />
              </div>
              <div className="relative">
                <Calendar className="w-4 h-4 text-[#4A5A70] absolute left-3.5 top-3" />
                <input
                  type="date"
                  value={dateFilter}
                  onChange={(e) => setDateFilter(e.target.value)}
                  aria-label="Target travel date (±15 days)"
                  title="Matches travelers departing within ±15 days of this date"
                  className="w-full pl-10 pr-3 py-2.5 bg-[#F4F5F7] border border-[#DDE2EA] rounded-lg text-[14px] text-[#0B192C] focus:outline-none focus:ring-2 focus:ring-[#154EC1] focus:bg-white transition-colors duration-150"
                />
              </div>
              <input
                type="number"
                min="0"
                step="1"
                value={minKg}
                onChange={(e) => setMinKg(e.target.value)}
                placeholder="Min space (kg)"
                className="w-full px-3.5 py-2.5 bg-[#F4F5F7] border border-[#DDE2EA] rounded-lg text-[14px] text-[#0B192C] placeholder:text-[#4A5A70] focus:outline-none focus:ring-2 focus:ring-[#154EC1] focus:bg-white transition-colors duration-150"
              />
              <label className="flex items-center gap-2.5 px-3.5 py-2.5 bg-[#F4F5F7] border border-[#DDE2EA] rounded-lg text-[14px] font-medium text-[#0B192C] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={verifiedOnly}
                  onChange={(e) => setVerifiedOnly(e.target.checked)}
                  className="rounded border-[#CBD5E1] text-[#154EC1] focus:ring-[#154EC1]"
                />
                Verified ID only
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#EDF0F5]">
              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex items-center gap-2 text-[14px] font-medium text-[#0B192C] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={matchMyPackagesOnly}
                    onChange={(e) => setMatchMyPackagesOnly(e.target.checked)}
                    className="rounded border-[#CBD5E1] text-[#154EC1] focus:ring-[#154EC1]"
                  />
                  <Filter className="w-3.5 h-3.5 text-[#154EC1]" />
                  <span>Match my packages (±15 days)</span>
                  <span className="tabular-nums text-[#4A5A70]">({packageMatchedTripsCount})</span>
                </label>
                {dateFilter && (
                  <span className="text-[13px] text-[#4A5A70] tabular-nums">
                    Showing trips within ±15 days of{' '}
                    <span className="font-semibold text-[#0B192C]">{dateFilter}</span> (
                    {getWindowRangeLabel(dateFilter, dateFilter, 15)})
                  </span>
                )}
              </div>

              {(originQuery || destQuery || dateFilter || minKg || verifiedOnly || matchMyPackagesOnly) && (
                <button
                  type="button"
                  onClick={() => {
                    setOriginQuery('');
                    setDestQuery('');
                    setDateFilter('');
                    setMinKg('');
                    setVerifiedOnly(false);
                    setMatchMyPackagesOnly(false);
                  }}
                  className="text-[14px] font-semibold text-[#154EC1] hover:text-[#0F3D9B] whitespace-nowrap cursor-pointer"
                >
                  Reset filters
                </button>
              )}
            </div>
          </div>

          {matchMyPackagesOnly && (
            <div className="px-5 py-3.5 bg-[#EEF3FC] border border-[#C7D8F8] rounded-xl text-[14px] text-[#0B192C] flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="font-semibold">Matching your open packages (±15 days):</span>
                {myOpenPackages.length === 0 ? (
                  <span className="text-[#4A5A70]">You have no open package listings yet.</span>
                ) : (
                  myOpenPackages.map((p) => (
                    <span key={p.id} className="tabular-nums font-medium text-[#154EC1]">
                      {p.originCity} → {p.destinationCity} ({p.preferredPickupDate})
                    </span>
                  ))
                )}
              </div>
              <button
                type="button"
                onClick={() => setMatchMyPackagesOnly(false)}
                className="font-semibold text-[#154EC1] hover:underline whitespace-nowrap cursor-pointer"
              >
                Clear filter
              </button>
            </div>
          )}

          {/* Travelers Ledger */}
          {filteredTrips.length === 0 ? (
            <div className="bg-white border border-[#DDE2EA] rounded-2xl p-12 text-center">
              <Plane className="w-8 h-8 text-[#4A5A70] mx-auto mb-3" />
              <h3 className="font-display text-[1rem] font-semibold text-[#0B192C]">
                No matching travelers found
              </h3>
              <p className="text-[14px] text-[#4A5A70] mt-1.5 max-w-md mx-auto">
                Broaden your route search or post an open package request so upcoming travelers can
                claim your delivery.
              </p>
              <button
                type="button"
                onClick={onOpenCreatePackageModal}
                className="mt-5 px-4 py-2.5 bg-[#154EC1] hover:bg-[#0F3D9B] text-white text-[14px] font-semibold rounded-lg transition-colors duration-150 cursor-pointer"
              >
                Create package request
              </button>
            </div>
          ) : (
            <div className="bg-white border border-[#DDE2EA] rounded-2xl divide-y divide-[#DDE2EA] overflow-hidden">
              {filteredTrips.map((trip) => {
                const ModeIcon = MODE_ICON[trip.transportMode] || Plane;
                const isOwnTrip = trip.travelerId === currentUser.uid;
                const pkgMatch = findMatchingPackageForTrip(trip, myOpenPackages, 15);
                return (
                  <div
                    key={trip.id}
                    className="p-5 sm:px-6 sm:py-5 flex flex-col lg:flex-row lg:items-center justify-between gap-5 hover:bg-[#F9FAFB] transition-colors duration-150"
                  >
                    <div className="flex items-start gap-4 min-w-0">
                      <button
                        type="button"
                        onClick={() => onViewUserProfile?.(trip.travelerId)}
                        className="shrink-0 rounded-full hover:opacity-85 transition-opacity cursor-pointer"
                        title={`View ${trip.travelerName}'s profile`}
                      >
                        <Avatar src={trip.travelerAvatar} name={trip.travelerName} size="lg" />
                      </button>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                          <button
                            type="button"
                            onClick={() => onViewUserProfile?.(trip.travelerId)}
                            className="font-display text-[1rem] font-bold text-[#0B192C] hover:text-[#154EC1] transition-colors text-left cursor-pointer"
                          >
                            {trip.travelerName}
                            {isOwnTrip ? ' (Your trip)' : ''}
                          </button>
                          {trip.travelerVerified ? (
                            <span className="inline-flex items-center gap-1 text-[13px] font-medium text-emerald-800">
                              <ShieldCheck className="w-3.5 h-3.5" />
                              Verified ID
                            </span>
                          ) : (
                            <span className="text-[13px] text-amber-800 font-medium">Unverified</span>
                          )}
                          <span className="text-[#CBD5E1]" aria-hidden="true">
                            /
                          </span>
                          <span className="inline-flex items-center gap-1 text-[13px] tabular-nums text-[#4A5A70]">
                            <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
                            {trip.travelerRating.toFixed(2)}
                          </span>
                          {pkgMatch && (
                            <>
                              <span className="text-[#CBD5E1]" aria-hidden="true">
                                /
                              </span>
                              <span className="text-[13px] font-semibold text-[#154EC1]">
                                Matches your package · {formatDayOffsetShort(pkgMatch.dayDiff)}
                              </span>
                            </>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2 mt-1.5 font-display text-[1rem] font-semibold text-[#0B192C]">
                          <ModeIcon className="w-4 h-4 text-[#154EC1] shrink-0" />
                          <span>{trip.originCity}</span>
                          <ArrowRight className="w-3.5 h-3.5 text-[#4A5A70]" />
                          <span>{trip.destinationCity}</span>
                        </div>

                        <p className="text-[14px] text-[#4A5A70] mt-1 tabular-nums">
                          Departs {trip.departureDate} at {trip.departureTime} · Pickup:{' '}
                          {trip.pickupArea}
                        </p>
                        {trip.notes && (
                          <p className="text-[14px] text-[#4A5A70] mt-1.5 line-clamp-2">
                            {trip.notes}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between lg:justify-end gap-7 pt-4 lg:pt-0 border-t lg:border-t-0 border-[#EDF0F5] shrink-0">
                      <div className="text-left lg:text-right">
                        <p className="tabular-nums text-[1rem] font-bold text-[#0B192C]">
                          {trip.availableSpaceKg} kg available
                        </p>
                        <p className="tabular-nums text-[14px] text-[#4A5A70]">
                          {formatCurrency(trip.pricePerKgUsd)} / kg
                        </p>
                      </div>
                      <div className="flex items-center gap-4 shrink-0">
                        <button
                          type="button"
                          onClick={() => setDetailsTripId(trip.id)}
                          className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-[#4A5A70] hover:text-[#154EC1] transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <Eye className="w-4 h-4" />
                          <span>Details</span>
                        </button>
                        <button
                          type="button"
                          disabled={isOwnTrip}
                          onClick={() => handleRequestBookSpace(trip)}
                          className="px-4 py-2 bg-[#154EC1] hover:bg-[#0F3D9B] disabled:bg-[#E6EAF0] disabled:text-[#4A5A70] text-white text-[14px] font-semibold rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          {isOwnTrip ? 'Your listing' : 'Book space'}
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: MY SHIPMENTS (LIVE TRACKING & ESCROW) */}
      {activeTab === 'my_shipments' && (
        <div className="space-y-4">
          {myShipments.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
              <Package className="w-8 h-8 text-slate-400 mx-auto mb-3" />
              <h3 className="font-semibold text-slate-900">No shipments yet</h3>
              <p className="text-sm text-slate-500 mt-1">
                Book spare luggage space with a verified traveler to begin live parcel tracking.
              </p>
              <button
                type="button"
                onClick={() => onChangeTab('find_travelers')}
                className="mt-4 px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white text-sm font-medium rounded-lg transition-colors"
              >
                Browse Travelers
              </button>
            </div>
          ) : (
            <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
              {myShipments.map((del) => (
                <div
                  key={del.id}
                  className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-slate-50/70 transition-colors"
                >
                  <div className="space-y-2 flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500">
                      <span className="font-mono text-slate-700">{del.escrowReference}</span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={`font-semibold ${
                          del.status === 'completed'
                            ? 'text-emerald-700'
                            : del.status === 'disputed' || del.status === 'rejected'
                              ? 'text-red-700'
                              : del.status === 'delivered'
                                ? 'text-emerald-700'
                                : 'text-blue-700'
                        }`}
                      >
                        {DELIVERY_STATUS_LABELS[del.status]}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{ESCROW_STATUS_LABELS[del.escrowStatus]}</span>
                    </div>

                    <h3 className="font-semibold text-slate-900 truncate">{del.packageTitle}</h3>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                      <span>
                        {del.originCity} → {del.destinationCity}
                      </span>
                      <span>
                        Courier:{' '}
                        <button
                          type="button"
                          onClick={() => onViewUserProfile?.(del.travelerId)}
                          className="font-medium text-slate-900 hover:text-blue-700 hover:underline transition-colors"
                        >
                          {del.travelerName}
                        </button>
                      </span>
                      <span className="font-mono tabular-nums">{del.weightKg} kg</span>
                      <span>Location: {del.currentLocation}</span>
                      <span className="font-mono tabular-nums text-slate-900">
                        ETA: {del.etaLabel}
                      </span>
                    </div>

                    {/* Compact Live Progress Bar */}
                    <div className="max-w-md pt-1">
                      <div className="h-1.5 bg-slate-200 rounded-full overflow-hidden">
                        <div
                          className={`h-full ${
                            del.status === 'completed'
                              ? 'bg-emerald-600'
                              : del.status === 'disputed'
                                ? 'bg-red-600'
                                : 'bg-blue-700'
                          }`}
                          style={{ width: `${Math.max(5, del.progressPercent)}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between lg:justify-end gap-3 pt-3 lg:pt-0 border-t lg:border-t-0 border-slate-100 shrink-0">
                    <div className="text-left lg:text-right mr-2">
                      <p className="font-mono tabular-nums text-sm font-semibold text-slate-900">
                        {formatCurrency(del.amountUsd)}
                      </p>
                      <p className="text-xs text-slate-500">Escrow total</p>
                    </div>

                    {!['completed', 'cancelled', 'rejected', 'disputed'].includes(del.status) && (
                      <>
                        <button
                          type="button"
                          onClick={() => openEditDelivery(del)}
                          className="inline-flex items-center gap-1.5 px-3 py-2 bg-white border border-slate-300 hover:border-blue-700 hover:text-blue-700 text-slate-700 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          Edit
                        </button>
                        <button
                          type="button"
                          disabled={!['requested', 'accepted'].includes(del.status)}
                          title={
                            ['requested', 'accepted'].includes(del.status)
                              ? 'Cancel booking and refund escrow'
                              : 'Only pre-pickup shipments can be cancelled directly; use Track & Chat to open a dispute'
                          }
                          onClick={() => setCancellingDelivery(del)}
                          className="inline-flex items-center gap-1.5 px-3 py-2 bg-white border border-slate-300 hover:border-red-400 hover:text-red-700 disabled:opacity-45 disabled:hover:border-slate-300 disabled:hover:text-slate-700 text-slate-700 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          Cancel
                        </button>
                      </>
                    )}

                    {(del.status === 'cancelled' || del.status === 'rejected') && (
                      <button
                        type="button"
                        onClick={() => setRemovingDelivery(del)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 bg-white border border-slate-300 hover:border-red-500 hover:text-red-700 text-slate-700 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Remove
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => onOpenDelivery(del)}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                        del.status === 'delivered'
                          ? 'bg-emerald-700 hover:bg-emerald-800 text-white'
                          : del.status === 'completed' && !del.senderReviewed
                            ? 'bg-amber-500 hover:bg-amber-600 text-white'
                            : 'bg-blue-700 hover:bg-blue-800 text-white'
                      }`}
                    >
                      {del.status === 'completed' && !del.senderReviewed ? (
                        <Star className="w-3.5 h-3.5 fill-white" />
                      ) : (
                        <MessageSquare className="w-3.5 h-3.5" />
                      )}
                      {del.status === 'delivered'
                        ? 'Confirm & Release'
                        : del.status === 'completed' && !del.senderReviewed
                          ? 'Rate & Review Traveler'
                          : 'Track & Chat'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: MY PACKAGE LISTINGS */}
      {activeTab === 'my_packages' && (
        <div className="space-y-4">
          {myPackages.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
              <Package className="w-8 h-8 text-slate-400 mx-auto mb-3" />
              <h3 className="font-semibold text-slate-900">No package requests posted</h3>
              <p className="text-sm text-slate-500 mt-1">
                Post your parcel route, weight, and offered shipping fee so verified travelers
                heading your way can accept the job.
              </p>
              <button
                type="button"
                onClick={onOpenCreatePackageModal}
                className="mt-4 px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white text-sm font-medium rounded-lg transition-colors"
              >
                Create First Package Listing
              </button>
            </div>
          ) : (
            <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
              {myPackages.map((pkg) => (
                <div
                  key={pkg.id}
                  className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span className="font-medium text-slate-700">
                        {CATEGORY_LABELS[pkg.category]}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={`font-semibold capitalize ${
                          pkg.status === 'open'
                            ? 'text-blue-700'
                            : pkg.status === 'matched'
                              ? 'text-emerald-700'
                              : 'text-slate-500'
                        }`}
                      >
                        {pkg.status}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{pkg.weightKg} kg</span>
                    </div>
                    <h3 className="font-semibold text-slate-900 mt-1">{pkg.title}</h3>
                    <p className="text-xs text-slate-600 mt-1">
                      {pkg.originCity} → {pkg.destinationCity} · Preferred pickup:{' '}
                      {pkg.preferredPickupDate} ({pkg.preferredPickupWindow})
                    </p>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className="font-mono tabular-nums text-sm font-semibold text-slate-900 mr-1">
                      {formatCurrency(pkg.offeredFeeUsd)}
                    </span>
                    {pkg.status === 'open' && (
                      <>
                        <button
                          type="button"
                          onClick={() => openEditPackage(pkg)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-300 hover:border-blue-700 hover:text-blue-700 text-slate-700 text-xs font-medium rounded-lg transition-colors whitespace-nowrap"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            void cancelPackageListing(pkg.id).then(() =>
                              setToast(`Cancelled package listing "${pkg.title}".`),
                            );
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-300 hover:border-red-400 hover:text-red-700 text-slate-700 text-xs font-medium rounded-lg transition-colors whitespace-nowrap"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          Cancel
                        </button>
                      </>
                    )}
                    {pkg.status === 'cancelled' && (
                      <button
                        type="button"
                        onClick={() => setRemovingPackage(pkg)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-300 hover:border-red-500 hover:text-red-700 text-slate-700 text-xs font-medium rounded-lg transition-colors whitespace-nowrap"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Remove
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* BOOK TRAVELER SPACE + ESCROW CHECKOUT MODAL */}
      {bookingTrip && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900">
                  Book Space with {bookingTrip.travelerName}
                </h2>
                <p className="text-xs text-slate-500">
                  {bookingTrip.originCity} → {bookingTrip.destinationCity} ·{' '}
                  {bookingTrip.departureDate}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBookingTrip(null)}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={(e) => void handleBookSubmit(e)} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Package Description
                </label>
                <input
                  type="text"
                  required
                  minLength={3}
                  value={bookTitle}
                  onChange={(e) => setBookTitle(e.target.value)}
                  placeholder="e.g. Family Care Box — Homemade Snacks & Winter Gloves"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-700"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Parcel Weight (kg · max {bookingTrip.availableSpaceKg} kg)
                  </label>
                  <input
                    type="number"
                    required
                    min="0.5"
                    max={bookingTrip.availableSpaceKg}
                    step="0.5"
                    value={bookWeight}
                    onChange={(e) => setBookWeight(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-700"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Preferred Pickup Window
                  </label>
                  <input
                    type="text"
                    required
                    value={bookPickup}
                    onChange={(e) => setBookPickup(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-700"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Note for {bookingTrip.travelerName}
                </label>
                <textarea
                  rows={2}
                  value={bookIntro}
                  onChange={(e) => setBookIntro(e.target.value)}
                  placeholder="Share handoff contact details or special handling instructions..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-700"
                />
              </div>

              {/* Escrow Breakdown */}
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-1.5 text-xs">
                <div className="flex items-center gap-1.5 font-semibold text-slate-900 mb-1">
                  <Lock className="w-3.5 h-3.5 text-blue-700" />
                  CarryWay Escrow Protection Summary
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>
                    Courier fee ({bookWeight} kg × {formatCurrency(bookingTrip.pricePerKgUsd)})
                  </span>
                  <span className="font-mono tabular-nums">
                    {formatCurrency(computedBookingSubtotal)}
                  </span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Escrow safety fee (8%)</span>
                  <span className="font-mono tabular-nums">
                    {formatCurrency(computedEscrowFee)}
                  </span>
                </div>
                <div className="flex justify-between font-semibold text-slate-900 pt-1.5 border-t border-slate-200 text-sm">
                  <span>Escrow Deposit Total</span>
                  <span className="font-mono tabular-nums">{formatCurrency(computedTotal)}</span>
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setBookingTrip(null)}
                  className="px-4 py-2 text-sm font-medium text-slate-600 hover:text-slate-900"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={bookingBusy}
                  className="px-5 py-2 bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-sm font-medium rounded-lg transition-colors"
                >
                  {bookingBusy
                    ? 'Funding Escrow...'
                    : `Deposit ${formatCurrency(computedTotal)} & Request`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CREATE OPEN PACKAGE LISTING MODAL */}
      {showCreatePackageModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full max-h-[90vh] overflow-y-auto">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-slate-900">
                Create Package Listing
              </h2>
              <button
                type="button"
                onClick={onCloseCreatePackageModal}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={(e) => void handleCreatePackage(e)} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Parcel Title
                </label>
                <input
                  type="text"
                  required
                  minLength={3}
                  value={pkgTitle}
                  onChange={(e) => setPkgTitle(e.target.value)}
                  placeholder="e.g. Family Care Box from Queens to Downtown Toronto"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-700"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Origin City
                  </label>
                  <input
                    type="text"
                    required
                    value={pkgOrigin}
                    onChange={(e) => setPkgOrigin(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-700"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Destination City
                  </label>
                  <input
                    type="text"
                    required
                    value={pkgDest}
                    onChange={(e) => setPkgDest(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-700"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
                  <select
                    value={pkgCategory}
                    onChange={(e) => setPkgCategory(e.target.value as PackageCategory)}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-700"
                  >
                    {Object.entries(CATEGORY_LABELS).map(([k, label]) => (
                      <option key={k} value={k}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Weight (kg)
                  </label>
                  <input
                    type="number"
                    required
                    min="0.2"
                    max="50"
                    step="0.1"
                    value={pkgWeight}
                    onChange={(e) => setPkgWeight(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Offered Fee ($)
                  </label>
                  <input
                    type="number"
                    required
                    min="10"
                    max="2000"
                    value={pkgFee}
                    onChange={(e) => setPkgFee(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono tabular-nums"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Preferred Pickup Date
                  </label>
                  <input
                    type="date"
                    required
                    value={pkgDate}
                    onChange={(e) => setPkgDate(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Dimensions
                  </label>
                  <input
                    type="text"
                    required
                    value={pkgDims}
                    onChange={(e) => setPkgDims(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Preferred Pickup Window
                </label>
                <input
                  type="text"
                  required
                  value={pkgWindow}
                  onChange={(e) => setPkgWindow(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Handling &amp; Contents Notes
                </label>
                <textarea
                  rows={2}
                  value={pkgNotes}
                  onChange={(e) => setPkgNotes(e.target.value)}
                  placeholder="Describe parcel contents transparently for customs & traveler review..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={onCloseCreatePackageModal}
                  className="px-4 py-2 text-sm font-medium text-slate-600 hover:text-slate-900"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creatingPkg}
                  className="px-5 py-2 bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-sm font-medium rounded-lg transition-colors"
                >
                  {creatingPkg ? 'Publishing...' : 'Publish Package Listing'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* EDIT SHIPMENT PACKAGE DETAILS MODAL (MY SHIPMENTS) */}
      {editingDelivery && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900">
                  Edit Shipment Package Details
                </h2>
                <p className="text-xs text-slate-500">
                  {editingDelivery.escrowReference} · Courier: {editingDelivery.travelerName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingDelivery(null)}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSaveDeliveryEdit(e)} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Package Title / Contents
                </label>
                <input
                  type="text"
                  required
                  minLength={3}
                  value={editDelTitle}
                  onChange={(e) => setEditDelTitle(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-700"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Origin City
                  </label>
                  <input
                    type="text"
                    required
                    value={editDelOrigin}
                    onChange={(e) => setEditDelOrigin(e.target.value)}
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
                    value={editDelDest}
                    onChange={(e) => setEditDelDest(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Weight (kg)
                  </label>
                  <input
                    type="number"
                    required
                    min="0.2"
                    max="100"
                    step="0.1"
                    value={editDelWeight}
                    onChange={(e) => setEditDelWeight(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Pickup Window
                  </label>
                  <input
                    type="text"
                    required
                    value={editDelPickup}
                    onChange={(e) => setEditDelPickup(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Update Note (logged to tracking history)
                </label>
                <textarea
                  rows={2}
                  value={editDelNote}
                  onChange={(e) => setEditDelNote(e.target.value)}
                  placeholder="Optional note explaining updated pickup time or package contents..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingDelivery(null)}
                  className="px-4 py-2 text-sm font-medium text-slate-600 hover:text-slate-900"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={savingDeliveryEdit}
                  className="px-5 py-2 bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-sm font-medium rounded-lg transition-colors"
                >
                  {savingDeliveryEdit ? 'Saving...' : 'Save Package Details'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CANCEL SHIPMENT CONFIRMATION MODAL */}
      {cancellingDelivery && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4">
            <h2 className="font-display text-lg font-bold text-slate-900">
              Cancel Shipment &amp; Refund Escrow?
            </h2>
            <p className="text-sm text-slate-600">
              Cancelling <span className="font-semibold text-slate-900">{cancellingDelivery.packageTitle}</span>{' '}
              prior to pickup will automatically refund{' '}
              <span className="font-mono font-semibold text-slate-900">
                {formatCurrency(cancellingDelivery.amountUsd)}
              </span>{' '}
              from escrow.
            </p>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setCancellingDelivery(null)}
                className="px-4 py-2 text-sm font-medium text-slate-600 hover:text-slate-900"
              >
                Keep Shipment
              </button>
              <button
                type="button"
                disabled={cancellingBusy}
                onClick={() => void handleConfirmCancelDelivery()}
                className="px-4 py-2 bg-red-700 hover:bg-red-800 disabled:opacity-60 text-white text-sm font-medium rounded-lg transition-colors"
              >
                {cancellingBusy ? 'Cancelling...' : 'Confirm Cancel & Refund'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* EDIT OPEN PACKAGE LISTING MODAL */}
      {editingPackage && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full max-h-[90vh] overflow-y-auto">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-slate-900">
                Edit Package Listing
              </h2>
              <button
                type="button"
                onClick={() => setEditingPackage(null)}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSavePackageEdit(e)} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Parcel Title
                </label>
                <input
                  type="text"
                  required
                  minLength={3}
                  value={editPkgTitle}
                  onChange={(e) => setEditPkgTitle(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
                  <select
                    value={editPkgCategory}
                    onChange={(e) => setEditPkgCategory(e.target.value as PackageCategory)}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg text-sm bg-white"
                  >
                    {Object.entries(CATEGORY_LABELS).map(([k, label]) => (
                      <option key={k} value={k}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Weight (kg)
                  </label>
                  <input
                    type="number"
                    required
                    min="0.2"
                    max="50"
                    step="0.1"
                    value={editPkgWeight}
                    onChange={(e) => setEditPkgWeight(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Offered Fee ($)
                  </label>
                  <input
                    type="number"
                    required
                    min="10"
                    max="2000"
                    value={editPkgFee}
                    onChange={(e) => setEditPkgFee(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono tabular-nums"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Preferred Pickup Date
                  </label>
                  <input
                    type="date"
                    required
                    value={editPkgDate}
                    onChange={(e) => setEditPkgDate(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Dimensions
                  </label>
                  <input
                    type="text"
                    required
                    value={editPkgDims}
                    onChange={(e) => setEditPkgDims(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Preferred Pickup Window
                </label>
                <input
                  type="text"
                  required
                  value={editPkgWindow}
                  onChange={(e) => setEditPkgWindow(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Handling &amp; Contents Notes
                </label>
                <textarea
                  rows={2}
                  value={editPkgNotes}
                  onChange={(e) => setEditPkgNotes(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingPackage(null)}
                  className="px-4 py-2 text-sm font-medium text-slate-600 hover:text-slate-900"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={savingPackageEdit}
                  className="px-5 py-2 bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-sm font-medium rounded-lg transition-colors"
                >
                  {savingPackageEdit ? 'Saving...' : 'Save Listing'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* REMOVE CANCELLED PACKAGE LISTING CONFIRMATION MODAL */}
      {removingPackage && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4">
            <h2 className="font-display text-lg font-bold text-slate-900">
              Remove Cancelled Package?
            </h2>
            <p className="text-sm text-slate-600">
              This will permanently remove{' '}
              <span className="font-semibold text-slate-900">{removingPackage.title}</span> (
              {removingPackage.originCity} → {removingPackage.destinationCity}) from your package
              listings.
            </p>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setRemovingPackage(null)}
                className="px-4 py-2 text-sm font-medium text-slate-600 hover:text-slate-900"
              >
                Keep
              </button>
              <button
                type="button"
                disabled={removingPackageBusy}
                onClick={() => void handleConfirmRemovePackage()}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-red-700 hover:bg-red-800 disabled:opacity-60 text-white text-sm font-medium rounded-lg transition-colors"
              >
                <Trash2 className="w-4 h-4" />
                {removingPackageBusy ? 'Removing...' : 'Remove Package'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* REMOVE CANCELLED SHIPMENT CONFIRMATION MODAL */}
      {removingDelivery && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4">
            <h2 className="font-display text-lg font-bold text-slate-900">
              Remove Cancelled Shipment?
            </h2>
            <p className="text-sm text-slate-600">
              This will permanently remove{' '}
              <span className="font-semibold text-slate-900">{removingDelivery.packageTitle}</span>{' '}
              ({removingDelivery.originCity} → {removingDelivery.destinationCity}) from your
              shipments list.
            </p>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setRemovingDelivery(null)}
                className="px-4 py-2 text-sm font-medium text-slate-600 hover:text-slate-900"
              >
                Keep
              </button>
              <button
                type="button"
                disabled={removingDeliveryBusy}
                onClick={() => void handleConfirmRemoveDelivery()}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-red-700 hover:bg-red-800 disabled:opacity-60 text-white text-sm font-medium rounded-lg transition-colors"
              >
                <Trash2 className="w-4 h-4" />
                {removingDeliveryBusy ? 'Removing...' : 'Remove Shipment'}
              </button>
            </div>
          </div>
        </div>
      )}

      <VerificationRequiredModal
        isOpen={verificationModalOpen}
        actionLabel="book luggage space"
        verificationStatus={profile.verificationStatus}
        onClose={() => setVerificationModalOpen(false)}
        onGoToVerification={onOpenProfile}
      />
    </div>
  );
}
