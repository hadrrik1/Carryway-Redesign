import React, { useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Database,
  Download,
  ExternalLink,
  Eye,
  FileCheck2,
  FileText,
  Lock,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserPlus,
  Users,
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
  adminCreateDummyMember,
  adminDeleteDummyMember,
  adminGrantAdminRole,
  adminRevokeAdminRole,
  adminReviewVerification,
  adminSeedDummyTestPack,
} from '../services/carrywayService';
import {
  Delivery,
  DELIVERY_STATUS_LABELS,
  ESCROW_STATUS_LABELS,
  formatCurrency,
  formatIsoDate,
  formatTimestamp,
  isIdDateExpired,
  PackageListing,
  PublicProfile,
  TravelTrip,
  VerificationRequest,
} from '../types/models';
import { dataUrlToBlobUrl } from '../utils/idDocumentUpload';
import { Avatar } from './Avatar';

export type AdminTab = 'overview' | 'verifications' | 'escrow' | 'directory' | 'test_data';

interface AdminWorkspaceProps {
  activeTab: AdminTab;
  onChangeTab: (tab: AdminTab) => void;
  currentUser: User;
  profiles: PublicProfile[];
  adminUids?: string[];
  canManageAdmins?: boolean;
  verifications: VerificationRequest[];
  deliveries: Delivery[];
  trips: TravelTrip[];
  packages: PackageListing[];
  onOpenDelivery: (delivery: Delivery) => void;
}

export function AdminWorkspace({
  activeTab,
  onChangeTab,
  currentUser,
  profiles,
  adminUids = [],
  canManageAdmins = false,
  verifications,
  deliveries,
  trips,
  packages,
  onOpenDelivery,
}: AdminWorkspaceProps) {
  const [escrowFilter, setEscrowFilter] = useState<'all' | 'disputed' | 'funded_in_escrow' | 'released'>('all');
  const [notesByVerId, setNotesByVerId] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [busyAdminUid, setBusyAdminUid] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [inspectingVerId, setInspectingVerId] = useState<string | null>(null);

  const inspectingVer = useMemo(
    () => verifications.find((v) => v.id === inspectingVerId) || null,
    [verifications, inspectingVerId],
  );

  const [inspectBlobUrl, setInspectBlobUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!inspectingVer?.documentDataUrl) {
      setInspectBlobUrl(null);
      return;
    }
    const url = dataUrlToBlobUrl(inspectingVer.documentDataUrl);
    setInspectBlobUrl(url);
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [inspectingVer?.documentDataUrl]);

  const adminUidSet = useMemo(() => new Set(adminUids), [adminUids]);

  const handleToggleAdminRole = async (member: PublicProfile) => {
    const currentlyAdmin = adminUidSet.has(member.uid);
    setBusyAdminUid(member.uid);
    try {
      if (currentlyAdmin) {
        await adminRevokeAdminRole(member.uid);
        setToast(`Removed admin access from ${member.displayName}.`);
      } else {
        await adminGrantAdminRole(member.uid);
        setToast(`Granted admin role to ${member.displayName}.`);
      }
      setTimeout(() => setToast(null), 3500);
    } catch (err) {
      setToast(
        err instanceof Error ? err.message : 'Unable to update admin role for this member.',
      );
      setTimeout(() => setToast(null), 4000);
    } finally {
      setBusyAdminUid(null);
    }
  };

  // Add Dummy Test Sender / Traveler modal state
  const [showAddDummyModal, setShowAddDummyModal] = useState(false);
  const [dummyRole, setDummyRole] = useState<'traveler' | 'sender'>('traveler');
  const [dummyName, setDummyName] = useState('');
  const [dummyCity, setDummyCity] = useState('New York');
  const [dummyVerification, setDummyVerification] = useState<'verified' | 'pending' | 'unverified'>('verified');
  const [dummyRating, setDummyRating] = useState('4.9');
  const [dummyBio, setDummyBio] = useState('');
  const [createSampleListing, setCreateSampleListing] = useState(true);
  const [sampleOrigin, setSampleOrigin] = useState('New York');
  const [sampleDest, setSampleDest] = useState('Toronto');
  const [sampleDate, setSampleDate] = useState('2026-12-12');
  const [sampleKg, setSampleKg] = useState('10');
  const [samplePrice, setSamplePrice] = useState('12');
  const [creatingDummy, setCreatingDummy] = useState(false);
  const [seedingPack, setSeedingPack] = useState(false);
  const [deletingUid, setDeletingUid] = useState<string | null>(null);

  const fillRandomDummy = (role: 'traveler' | 'sender') => {
    const names =
      role === 'traveler'
        ? ['Elena Rostova', 'David Kim', 'Liam O’Connor', 'Nadia Haddad', 'Mateo Silva']
        : ['Claire Bennett', 'Omar Farooq', 'Hannah Park', 'Daniel Morales', 'Maya Patel'];
    const corridors = [
      ['New York', 'Toronto'],
      ['Boston', 'Toronto'],
      ['Chicago', 'Montreal'],
      ['San Francisco', 'Vancouver'],
    ];
    const pickedName = names[Math.floor(Math.random() * names.length)] || 'Alex Rivera';
    const [orig, dest] = corridors[Math.floor(Math.random() * corridors.length)] || ['New York', 'Toronto'];

    setDummyRole(role);
    setDummyName(pickedName);
    setDummyCity(role === 'traveler' ? orig : dest);
    setSampleOrigin(orig);
    setSampleDest(dest);
    setSampleKg(role === 'traveler' ? '12' : '3');
    setSamplePrice(role === 'traveler' ? '11' : '45');
    setDummyBio(
      role === 'traveler'
        ? `Test traveler flying ${orig} → ${dest} with spare carry-on luggage space.`
        : `Test sender coordinating family parcels from ${orig} to ${dest}.`,
    );
  };

  const handleCreateDummy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dummyName.trim() || creatingDummy) return;
    setCreatingDummy(true);
    try {
      await adminCreateDummyMember({
        role: dummyRole,
        displayName: dummyName,
        homeCity: dummyCity,
        bio: dummyBio,
        verificationStatus: dummyVerification,
        ratingAvg: Number(dummyRating) || 4.85,
        createSampleListing,
        sampleOriginCity: sampleOrigin,
        sampleDestinationCity: sampleDest,
        sampleDepartureDate: sampleDate,
        sampleSpaceOrWeightKg: Number(sampleKg) || (dummyRole === 'traveler' ? 10 : 3),
        sampleRateOrFeeUsd: Number(samplePrice) || (dummyRole === 'traveler' ? 12 : 45),
      });
      setShowAddDummyModal(false);
      setDummyName('');
      setDummyBio('');
      setToast(
        `Added test ${dummyRole} "${dummyName}"${
          createSampleListing
            ? dummyRole === 'traveler'
              ? ` with an active ${sampleOrigin} → ${sampleDest} travel route.`
              : ` with an open ${sampleOrigin} → ${sampleDest} package request.`
            : '.'
        }`,
      );
      if (activeTab !== 'test_data') {
        onChangeTab('directory');
      }
    } finally {
      setCreatingDummy(false);
    }
  };

  const handleSeedTestPack = async () => {
    if (seedingPack) return;
    setSeedingPack(true);
    try {
      const res = await adminSeedDummyTestPack();
      setToast(
        `Seeded ${res.travelers} dummy travelers (with active routes) and ${res.senders} dummy senders (with open packages) for testing.`,
      );
    } finally {
      setSeedingPack(false);
    }
  };

  const handleDeleteDummyProfile = async (profile: PublicProfile) => {
    if (deletingUid) return;
    setDeletingUid(profile.uid);
    try {
      await adminDeleteDummyMember(profile.uid, trips, packages, verifications);
      setToast(`Removed test ${profile.preferredRole} "${profile.displayName}" and associated listings.`);
    } finally {
      setDeletingUid(null);
    }
  };

  const dummyProfiles = useMemo(
    () =>
      profiles.filter(
        (p) => p.uid.startsWith('test_') || p.uid.startsWith('sample_'),
      ),
    [profiles],
  );

  const pendingVerifications = useMemo(
    () => verifications.filter((v) => v.status === 'pending'),
    [verifications],
  );

  const disputedDeliveries = useMemo(
    () => deliveries.filter((d) => d.status === 'disputed' || d.escrowStatus === 'disputed'),
    [deliveries],
  );

  const totalEscrowHeld = useMemo(
    () =>
      deliveries
        .filter((d) => d.escrowStatus === 'funded_in_escrow' || d.escrowStatus === 'disputed')
        .reduce((sum, d) => sum + d.amountUsd, 0),
    [deliveries],
  );

  const totalVolume = useMemo(
    () => deliveries.reduce((sum, d) => sum + d.amountUsd, 0),
    [deliveries],
  );

  const verifiedUsersCount = useMemo(
    () => profiles.filter((p) => p.verificationStatus === 'verified').length,
    [profiles],
  );

  const corridorChartData = useMemo(() => {
    const map: Record<string, { corridor: string; volume: number; count: number }> = {};
    for (const del of deliveries) {
      const key = `${del.originCity} → ${del.destinationCity}`;
      if (!map[key]) {
        map[key] = { corridor: key, volume: 0, count: 0 };
      }
      map[key].volume = Math.round((map[key].volume + del.amountUsd) * 100) / 100;
      map[key].count += 1;
    }
    return Object.values(map);
  }, [deliveries]);

  const filteredEscrowDeliveries = useMemo(() => {
    if (escrowFilter === 'all') return deliveries;
    return deliveries.filter((d) => d.escrowStatus === escrowFilter);
  }, [deliveries, escrowFilter]);

  const handleReview = async (ver: VerificationRequest, decision: 'approved' | 'rejected') => {
    setBusyId(ver.id);
    try {
      await adminReviewVerification(
        currentUser,
        ver,
        decision,
        notesByVerId[ver.id] || '',
      );
      setToast(
        decision === 'approved'
          ? `${ver.userName} is now a Verified Member across CarryWay.`
          : `Verification for ${ver.userName} was marked rejected.`,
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

      {/* Admin Summary Band */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 bg-[#0B192C] text-white rounded-2xl divide-y sm:divide-y-0 sm:divide-x divide-white/10 overflow-hidden">
        <div className="p-6">
          <p className="text-[14px] text-slate-300">Total escrow volume</p>
          <p className="font-display tabular-nums text-[1.75rem] font-bold tracking-[-0.02em] text-white mt-1.5">
            {formatCurrency(totalVolume)}
          </p>
          <p className="text-[13px] text-slate-400 mt-1">{deliveries.length} platform contracts</p>
        </div>
        <div className="p-6">
          <p className="text-[14px] text-slate-300">Currently held in escrow</p>
          <p className="font-display tabular-nums text-[1.75rem] font-bold tracking-[-0.02em] text-amber-300 mt-1.5">
            {formatCurrency(totalEscrowHeld)}
          </p>
          <p className="text-[13px] text-slate-400 mt-1">
            {disputedDeliveries.length} disputed hold{disputedDeliveries.length === 1 ? '' : 's'}
          </p>
        </div>
        <div className="p-6">
          <p className="text-[14px] text-slate-300">Pending ID reviews</p>
          <p className="font-display tabular-nums text-[1.75rem] font-bold tracking-[-0.02em] text-blue-300 mt-1.5">
            {pendingVerifications.length}
          </p>
          <p className="text-[13px] text-slate-400 mt-1">Requires admin decision</p>
        </div>
        <div className="p-6">
          <p className="text-[14px] text-slate-300">Verified members</p>
          <p className="font-display tabular-nums text-[1.75rem] font-bold tracking-[-0.02em] text-emerald-300 mt-1.5">
            {verifiedUsersCount} / {profiles.length}
          </p>
          <p className="text-[13px] text-slate-400 mt-1">
            {trips.filter((t) => t.status === 'active').length} active routes ·{' '}
            {packages.filter((p) => p.status === 'open').length} open parcels
          </p>
        </div>
      </div>

      {/* Admin Sub-tabs */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#DDE2EA] pb-3.5">
        <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-[#E6EAF0] rounded-lg">
          {(
            [
              { id: 'overview', label: 'Operations overview' },
              { id: 'verifications', label: `Verification queue (${pendingVerifications.length})` },
              { id: 'escrow', label: `Escrow and disputes (${disputedDeliveries.length} open)` },
              { id: 'directory', label: `Members (${profiles.length})` },
              { id: 'test_data', label: `Dummy test data (${dummyProfiles.length})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => onChangeTab(tab.id)}
              className={`px-3.5 py-1.5 text-[14px] font-medium rounded-md transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === tab.id
                  ? 'bg-white text-[#0B192C] shadow-xs'
                  : 'text-[#4A5A70] hover:text-[#0B192C]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => {
            fillRandomDummy('traveler');
            setShowAddDummyModal(true);
          }}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-slate-300 hover:border-blue-700 hover:text-blue-700 text-slate-800 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <UserPlus className="w-3.5 h-3.5" />
          Add Dummy Sender / Traveler
        </button>
      </div>

      {/* TAB 1: OPERATIONS OVERVIEW */}
      {activeTab === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6">
            <h2 className="font-display text-lg font-bold text-slate-900 mb-1">
              Escrow Volume by Travel Corridor
            </h2>
            <p className="text-xs text-slate-500 mb-6">
              Gross shipment value processed across active city-to-city corridors.
            </p>
            <div className="h-64 w-full">
              {corridorChartData.length === 0 ? (
                <div className="h-full flex items-center justify-center text-sm text-slate-500">
                  No delivery contracts recorded yet.
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={corridorChartData} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis dataKey="corridor" tick={{ fontSize: 12, fill: '#64748B' }} axisLine={false} tickLine={false} />
                    <YAxis
                      tick={{ fontSize: 12, fill: '#64748B' }}
                      axisLine={false}
                      tickLine={false}
                      tickFormatter={(v) => `$${v}`}
                    />
                    <Tooltip
                      formatter={(val: unknown) => formatCurrency(Number(val) || 0)}
                      contentStyle={{ borderRadius: '8px', border: '1px solid #E2E8F0', fontSize: '12px' }}
                    />
                    <Bar dataKey="volume" name="Corridor Escrow Volume" fill="#1D4ED8" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>

          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between space-y-6">
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900 mb-4">
                Action Required Queue
              </h2>
              <div className="divide-y divide-slate-200">
                <div className="py-3.5 flex items-center justify-between gap-4">
                  <div>
                    <p className="text-sm font-semibold text-slate-900">
                      Identity Verifications Pending
                    </p>
                    <p className="text-xs text-slate-500">
                      Review passport &amp; driver’s license checks
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onChangeTab('verifications')}
                    className="px-3 py-1.5 bg-blue-700 hover:bg-blue-800 text-white text-xs font-medium rounded-lg whitespace-nowrap"
                  >
                    Review ({pendingVerifications.length})
                  </button>
                </div>

                <div className="py-3.5 flex items-center justify-between gap-4">
                  <div>
                    <p className="text-sm font-semibold text-slate-900">
                      Open Escrow Disputes
                    </p>
                    <p className="text-xs text-slate-500">
                      Arbitrate frozen funds between senders and travelers
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setEscrowFilter('disputed');
                      onChangeTab('escrow');
                    }}
                    className="px-3 py-1.5 bg-white border border-slate-300 hover:border-red-400 hover:text-red-700 text-slate-800 text-xs font-medium rounded-lg whitespace-nowrap"
                  >
                    Inspect ({disputedDeliveries.length})
                  </button>
                </div>
              </div>
            </div>

            <div className="pt-4 border-t border-slate-200 text-xs text-slate-500">
              Admin actions write immutable audit notes to Firestore checkpoints and notify affected
              members in real time.
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: VERIFICATION QUEUE */}
      {activeTab === 'verifications' && (
        <div className="space-y-4">
          {verifications.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
              <FileCheck2 className="w-8 h-8 text-slate-400 mx-auto mb-3" />
              <h3 className="font-semibold text-slate-900">No verification submissions yet</h3>
              <p className="text-sm text-slate-500 mt-1">
                When members submit government ID details from Profile Settings, they will appear
                here for admin screening.
              </p>
            </div>
          ) : (
            <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
              {verifications.map((ver) => {
                const docExpired = Boolean(
                  ver.documentExpiryDate && isIdDateExpired(ver.documentExpiryDate),
                );
                const hasDocument = Boolean(ver.documentDataUrl);
                return (
                  <div
                    key={ver.id}
                    className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                  >
                    <div className="flex items-start gap-3.5 min-w-0">
                      {hasDocument && (
                        <button
                          type="button"
                          onClick={() => setInspectingVerId(ver.id)}
                          title="Inspect uploaded ID document"
                          className="shrink-0 rounded-lg border border-slate-200 overflow-hidden hover:border-blue-600 transition-colors bg-slate-50"
                        >
                          {ver.documentMimeType === 'application/pdf' ? (
                            <div className="w-14 h-14 flex flex-col items-center justify-center bg-red-50 text-red-700">
                              <FileText className="w-5 h-5" />
                              <span className="text-[10px] font-semibold mt-0.5">PDF</span>
                            </div>
                          ) : (
                            <img
                              src={ver.documentDataUrl}
                              alt={`ID document for ${ver.userName}`}
                              className="w-14 h-14 object-cover"
                            />
                          )}
                        </button>
                      )}

                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                          <span
                            className={`font-semibold capitalize ${
                              ver.status === 'approved'
                                ? 'text-emerald-700'
                                : ver.status === 'rejected'
                                  ? 'text-red-700'
                                  : 'text-amber-700'
                            }`}
                          >
                            {ver.status}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="capitalize">{ver.documentType.replace('_', ' ')}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono">•••• {ver.documentLast4}</span>
                          <span aria-hidden="true">·</span>
                          <span>{ver.issuingCountry}</span>
                          {ver.documentExpiryDate && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span
                                className={`inline-flex items-center gap-1 font-mono ${
                                  docExpired ? 'text-red-700 font-semibold' : 'text-slate-600'
                                }`}
                              >
                                <Calendar className="w-3 h-3" />
                                {docExpired
                                  ? `Expired ${formatIsoDate(ver.documentExpiryDate)}`
                                  : `Exp ${formatIsoDate(ver.documentExpiryDate)}`}
                              </span>
                            </>
                          )}
                          <span aria-hidden="true">·</span>
                          <span>{ver.selfieConfirmed ? 'Selfie matched' : 'No selfie'}</span>
                        </div>
                        <h3 className="font-semibold text-slate-900">{ver.userName}</h3>
                        <p className="text-xs text-slate-500">
                          Submitted {formatTimestamp(ver.createdAt)}
                          {ver.documentFileName ? ` · File: ${ver.documentFileName}` : ''}
                          {ver.adminNote ? ` · Reviewer note: ${ver.adminNote}` : ''}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 shrink-0">
                      {hasDocument && (
                        <button
                          type="button"
                          onClick={() => setInspectingVerId(ver.id)}
                          className="inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-blue-50 border border-blue-200 hover:bg-blue-100 text-blue-700 text-xs font-medium rounded-lg whitespace-nowrap"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          View ID Document
                        </button>
                      )}

                      {ver.status === 'pending' && (
                        <>
                          <input
                            type="text"
                            value={notesByVerId[ver.id] || ''}
                            onChange={(e) =>
                              setNotesByVerId((prev) => ({ ...prev, [ver.id]: e.target.value }))
                            }
                            placeholder="Optional reviewer note"
                            className="px-3 py-1.5 border border-slate-300 rounded-lg text-xs w-full sm:w-44"
                          />
                          <button
                            type="button"
                            disabled={busyId === ver.id || docExpired}
                            title={
                              docExpired
                                ? 'Cannot approve an expired ID document'
                                : 'Approve identity verification'
                            }
                            onClick={() => void handleReview(ver, 'approved')}
                            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-xs font-medium rounded-lg whitespace-nowrap"
                          >
                            <ShieldCheck className="w-3.5 h-3.5" />
                            Approve ID
                          </button>
                          <button
                            type="button"
                            disabled={busyId === ver.id}
                            onClick={() => void handleReview(ver, 'rejected')}
                            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 bg-white border border-slate-300 hover:border-red-400 hover:text-red-700 text-slate-700 text-xs font-medium rounded-lg whitespace-nowrap"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            Reject
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: ESCROW & DISPUTE CENTER */}
      {activeTab === 'escrow' && (
        <div className="space-y-4">
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(
              [
                { id: 'all', label: 'All Escrow' },
                { id: 'disputed', label: `Disputed (${disputedDeliveries.length})` },
                { id: 'funded_in_escrow', label: 'Funded in Escrow' },
                { id: 'released', label: 'Released' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setEscrowFilter(f.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  escrowFilter === f.id
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                    <th className="py-3 px-5">Escrow Ref</th>
                    <th className="py-3 px-5">Corridor &amp; Parcel</th>
                    <th className="py-3 px-5">Participants</th>
                    <th className="py-3 px-5">Escrow / Status</th>
                    <th className="py-3 px-5 text-right">Amount</th>
                    <th className="py-3 px-5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-sm">
                  {filteredEscrowDeliveries.map((del) => (
                    <tr key={del.id} className="hover:bg-slate-50/70">
                      <td className="py-3.5 px-5 font-mono text-xs text-slate-600">
                        {del.escrowReference}
                      </td>
                      <td className="py-3.5 px-5">
                        <p className="font-medium text-slate-900 truncate max-w-xs">
                          {del.packageTitle}
                        </p>
                        <p className="text-xs text-slate-500">
                          {del.originCity} → {del.destinationCity}
                        </p>
                      </td>
                      <td className="py-3.5 px-5 text-xs text-slate-600">
                        <p>Sender: {del.senderName}</p>
                        <p>Traveler: {del.travelerName}</p>
                      </td>
                      <td className="py-3.5 px-5 text-xs">
                        <p
                          className={`font-semibold ${
                            del.escrowStatus === 'disputed'
                              ? 'text-red-700'
                              : del.escrowStatus === 'released'
                                ? 'text-emerald-700'
                                : 'text-amber-700'
                          }`}
                        >
                          {ESCROW_STATUS_LABELS[del.escrowStatus]}
                        </p>
                        <p className="text-slate-500">{DELIVERY_STATUS_LABELS[del.status]}</p>
                      </td>
                      <td className="py-3.5 px-5 text-right font-mono tabular-nums font-semibold text-slate-900">
                        {formatCurrency(del.amountUsd)}
                      </td>
                      <td className="py-3.5 px-5 text-right">
                        <button
                          type="button"
                          onClick={() => onOpenDelivery(del)}
                          className={`inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap ${
                            del.status === 'disputed'
                              ? 'bg-red-700 hover:bg-red-800 text-white'
                              : 'bg-white border border-slate-300 hover:border-blue-700 hover:text-blue-700 text-slate-700'
                          }`}
                        >
                          {del.status === 'disputed' ? (
                            <>
                              <AlertTriangle className="w-3.5 h-3.5" />
                              Resolve
                            </>
                          ) : (
                            <>
                              <Lock className="w-3.5 h-3.5" />
                              Inspect
                            </>
                          )}
                        </button>
                      </td>
                    </tr>
                  ))}
                  {filteredEscrowDeliveries.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-sm text-slate-500">
                        No escrow contracts match this filter.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: MEMBER DIRECTORY */}
      {activeTab === 'directory' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-blue-700" />
              <h2 className="font-display text-base font-bold text-slate-900">
                Platform Member Directory (Public Non-PII Profiles)
              </h2>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  fillRandomDummy('traveler');
                  setShowAddDummyModal(true);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-blue-700 hover:bg-blue-800 text-white text-xs font-medium rounded-lg transition-colors whitespace-nowrap"
              >
                <UserPlus className="w-3.5 h-3.5" />
                Add Test Traveler
              </button>
              <button
                type="button"
                onClick={() => {
                  fillRandomDummy('sender');
                  setShowAddDummyModal(true);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-300 hover:border-blue-700 hover:text-blue-700 text-slate-800 text-xs font-medium rounded-lg transition-colors whitespace-nowrap"
              >
                <UserPlus className="w-3.5 h-3.5" />
                Add Test Sender
              </button>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-3 px-5">Member</th>
                  <th className="py-3 px-5">Home City</th>
                  <th className="py-3 px-5">Primary Role</th>
                  <th className="py-3 px-5">Verification</th>
                  <th className="py-3 px-5 text-right">Rating</th>
                  <th className="py-3 px-5 text-right">Deliveries</th>
                  {canManageAdmins && <th className="py-3 px-5 text-right">Admin Access</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {profiles.map((p) => {
                  const isSelf = p.uid === currentUser.uid;
                  const isDummy = p.uid.startsWith('dummy_') || p.uid.startsWith('seed_');
                  const isGrantedAdmin = adminUidSet.has(p.uid);
                  return (
                    <tr key={p.uid} className="hover:bg-slate-50/70">
                      <td className="py-3 px-5">
                        <div className="flex items-center gap-3">
                          <Avatar src={p.avatarUrl} name={p.displayName} size="sm" />
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-medium text-slate-900">{p.displayName}</span>
                              {(isSelf || isGrantedAdmin) && (
                                <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-blue-50 text-blue-700 border border-blue-200">
                                  {isSelf ? 'Primary Admin' : 'Admin'}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-5 text-xs text-slate-600">{p.homeCity || '—'}</td>
                      <td className="py-3 px-5 text-xs text-slate-600 capitalize">
                        {p.preferredRole}
                      </td>
                      <td className="py-3 px-5 text-xs font-medium capitalize">
                        <span
                          className={
                            p.verificationStatus === 'verified'
                              ? 'text-emerald-700'
                              : p.verificationStatus === 'pending'
                                ? 'text-amber-700'
                                : p.verificationStatus === 'rejected'
                                  ? 'text-red-700'
                                  : 'text-slate-500'
                          }
                        >
                          {p.verificationStatus}
                        </span>
                        {p.idExpiryDate && (
                          <p
                            className={`text-[11px] font-mono normal-case mt-0.5 ${
                              isIdDateExpired(p.idExpiryDate)
                                ? 'text-red-700 font-semibold'
                                : 'text-slate-400'
                            }`}
                          >
                            {isIdDateExpired(p.idExpiryDate)
                              ? `Expired ${formatIsoDate(p.idExpiryDate)}`
                              : `Exp ${formatIsoDate(p.idExpiryDate)}`}
                          </p>
                        )}
                      </td>
                      <td className="py-3 px-5 text-right font-mono tabular-nums text-xs text-slate-700">
                        {p.ratingAvg.toFixed(2)} ({p.reviewCount})
                      </td>
                      <td className="py-3 px-5 text-right font-mono tabular-nums text-xs text-slate-700">
                        {p.completedDeliveries}
                      </td>
                      {canManageAdmins && (
                        <td className="py-3 px-5 text-right">
                          {isSelf ? (
                            <span className="text-xs text-slate-400">Owner</span>
                          ) : isDummy ? (
                            <span className="text-xs text-slate-400">Test User</span>
                          ) : (
                            <button
                              type="button"
                              disabled={busyAdminUid === p.uid}
                              onClick={() => void handleToggleAdminRole(p)}
                              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap disabled:opacity-50 ${
                                isGrantedAdmin
                                  ? 'bg-red-50 text-red-700 border border-red-200 hover:bg-red-100'
                                  : 'bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100'
                              }`}
                            >
                              {busyAdminUid === p.uid
                                ? 'Updating...'
                                : isGrantedAdmin
                                  ? 'Remove Admin'
                                  : 'Make Admin'}
                            </button>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 5: DUMMY TEST DATA FOR TRAVELERS & SENDERS */}
      {activeTab === 'test_data' && (
        <div className="space-y-6">
          {/* Quick Bulk Seeder & Instant Actions */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Database className="w-4 h-4 text-blue-700" />
                <h2 className="font-display text-lg font-bold text-slate-900">
                  Test Data Generator (Travelers &amp; Senders)
                </h2>
              </div>
              <p className="text-sm text-slate-600 max-w-2xl">
                Seed realistic dummy travelers (with active luggage routes) and dummy senders (with
                open package requests) directly into Firestore to test search, booking, escrow, and
                verification workflows.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                disabled={seedingPack}
                onClick={() => void handleSeedTestPack()}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-xs font-semibold rounded-lg transition-colors whitespace-nowrap"
              >
                <Sparkles className="w-3.5 h-3.5" />
                {seedingPack ? 'Seeding Test Pack...' : 'Seed 3 Travelers + 3 Senders'}
              </button>
              <button
                type="button"
                onClick={() => {
                  fillRandomDummy('traveler');
                  setShowAddDummyModal(true);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-slate-300 hover:border-blue-700 hover:text-blue-700 text-slate-800 text-xs font-medium rounded-lg transition-colors whitespace-nowrap"
              >
                <UserPlus className="w-3.5 h-3.5" />
                Custom Dummy Traveler
              </button>
              <button
                type="button"
                onClick={() => {
                  fillRandomDummy('sender');
                  setShowAddDummyModal(true);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-slate-300 hover:border-blue-700 hover:text-blue-700 text-slate-800 text-xs font-medium rounded-lg transition-colors whitespace-nowrap"
              >
                <UserPlus className="w-3.5 h-3.5" />
                Custom Dummy Sender
              </button>
            </div>
          </div>

          {/* Seeded Dummy Profiles Directory with One-Click Cleanup */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
              <div>
                <h3 className="font-display text-base font-bold text-slate-900">
                  Active Dummy Test Travelers &amp; Senders ({dummyProfiles.length})
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  These test profiles appear live in Find Travelers, Package Requests, and
                  Verification Queue.
                </p>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                    <th className="py-3 px-5">Test Member</th>
                    <th className="py-3 px-5">Role</th>
                    <th className="py-3 px-5">Home City</th>
                    <th className="py-3 px-5">Verification</th>
                    <th className="py-3 px-5">Live Listings</th>
                    <th className="py-3 px-5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-sm">
                  {dummyProfiles.map((p) => {
                    const tripCount = trips.filter((t) => t.travelerId === p.uid).length;
                    const pkgCount = packages.filter((pkg) => pkg.senderId === p.uid).length;
                    return (
                      <tr key={p.uid} className="hover:bg-slate-50/70">
                        <td className="py-3 px-5">
                          <div className="flex items-center gap-3">
                            <Avatar src={p.avatarUrl} name={p.displayName} size="sm" />
                            <div>
                              <p className="font-medium text-slate-900">{p.displayName}</p>
                              <p className="font-mono text-[11px] text-slate-400">{p.uid}</p>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-5 text-xs font-medium text-slate-700 capitalize">
                          {p.preferredRole}
                        </td>
                        <td className="py-3 px-5 text-xs text-slate-600">{p.homeCity || '—'}</td>
                        <td className="py-3 px-5 text-xs font-medium capitalize">
                          <span
                            className={
                              p.verificationStatus === 'verified'
                                ? 'text-emerald-700'
                                : p.verificationStatus === 'pending'
                                  ? 'text-amber-700'
                                  : 'text-slate-500'
                            }
                          >
                            {p.verificationStatus}
                          </span>
                        </td>
                        <td className="py-3 px-5 text-xs text-slate-600 font-mono tabular-nums">
                          {tripCount} routes · {pkgCount} packages
                        </td>
                        <td className="py-3 px-5 text-right">
                          <button
                            type="button"
                            disabled={deletingUid === p.uid}
                            onClick={() => void handleDeleteDummyProfile(p)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 bg-white border border-slate-300 hover:border-red-500 hover:text-red-700 disabled:opacity-50 text-slate-700 text-xs font-medium rounded-lg transition-colors whitespace-nowrap"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            {deletingUid === p.uid ? 'Removing...' : 'Remove'}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                  {dummyProfiles.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-sm text-slate-500">
                        No dummy test profiles created yet. Click &ldquo;Seed 3 Travelers + 3
                        Senders&rdquo; above to populate test data instantly.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ADD DUMMY TEST SENDER / TRAVELER MODAL */}
      {showAddDummyModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full max-h-[90vh] overflow-y-auto">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900">
                  Add Dummy Test Member
                </h2>
                <p className="text-xs text-slate-500">
                  Create a test sender or traveler profile (with optional live route or parcel) for
                  QA testing.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAddDummyModal(false)}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={(e) => void handleCreateDummy(e)} className="p-6 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  <button
                    type="button"
                    onClick={() => {
                      setDummyRole('traveler');
                      setSampleKg('10');
                      setSamplePrice('12');
                    }}
                    className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                      dummyRole === 'traveler'
                        ? 'bg-white text-blue-700 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Dummy Traveler
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDummyRole('sender');
                      setSampleKg('3');
                      setSamplePrice('45');
                    }}
                    className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                      dummyRole === 'sender'
                        ? 'bg-white text-blue-700 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Dummy Sender
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => fillRandomDummy(dummyRole)}
                  className="text-xs font-medium text-blue-700 hover:underline whitespace-nowrap"
                >
                  Randomize Fields
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Display Name
                  </label>
                  <input
                    type="text"
                    required
                    value={dummyName}
                    onChange={(e) => setDummyName(e.target.value)}
                    placeholder="e.g. Elena Rostova"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Home City
                  </label>
                  <input
                    type="text"
                    required
                    value={dummyCity}
                    onChange={(e) => setDummyCity(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Verification Status
                  </label>
                  <select
                    value={dummyVerification}
                    onChange={(e) =>
                      setDummyVerification(
                        e.target.value as 'verified' | 'pending' | 'unverified',
                      )
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
                  >
                    <option value="verified">Verified</option>
                    <option value="pending">Pending (adds to ID Queue)</option>
                    <option value="unverified">Unverified</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Initial Rating (1–5)
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="5"
                    step="0.05"
                    value={dummyRating}
                    onChange={(e) => setDummyRating(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Short Bio</label>
                <textarea
                  rows={2}
                  value={dummyBio}
                  onChange={(e) => setDummyBio(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
              </div>

              <div className="pt-3 border-t border-slate-200 space-y-3">
                <label className="flex items-center gap-2 text-xs font-medium text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={createSampleListing}
                    onChange={(e) => setCreateSampleListing(e.target.checked)}
                    className="rounded border-slate-300 text-blue-700"
                  />
                  {dummyRole === 'traveler'
                    ? 'Also publish an active Travel Route (appears in Find Travelers)'
                    : 'Also publish an open Package Request (appears in Browse Package Requests)'}
                </label>

                {createSampleListing && (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 bg-slate-50 border border-slate-200 rounded-lg p-3.5">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Origin City
                      </label>
                      <input
                        type="text"
                        required
                        value={sampleOrigin}
                        onChange={(e) => setSampleOrigin(e.target.value)}
                        className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-md text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Destination City
                      </label>
                      <input
                        type="text"
                        required
                        value={sampleDest}
                        onChange={(e) => setSampleDest(e.target.value)}
                        className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-md text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Date
                      </label>
                      <input
                        type="date"
                        required
                        value={sampleDate}
                        onChange={(e) => setSampleDate(e.target.value)}
                        className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-md text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        {dummyRole === 'traveler' ? 'Space (kg)' : 'Weight (kg)'}
                      </label>
                      <input
                        type="number"
                        min="0.5"
                        max="50"
                        step="0.5"
                        required
                        value={sampleKg}
                        onChange={(e) => setSampleKg(e.target.value)}
                        className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-md text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        {dummyRole === 'traveler' ? 'Rate ($/kg)' : 'Offered Fee ($)'}
                      </label>
                      <input
                        type="number"
                        min="5"
                        max="1000"
                        required
                        value={samplePrice}
                        onChange={(e) => setSamplePrice(e.target.value)}
                        className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-md text-xs font-mono"
                      />
                    </div>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddDummyModal(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-600 hover:text-slate-900"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creatingDummy}
                  className="px-5 py-2 bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-sm font-medium rounded-lg transition-colors"
                >
                  {creatingDummy
                    ? 'Creating...'
                    : `Create Test ${dummyRole === 'traveler' ? 'Traveler' : 'Sender'}`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ID Document Inspection Modal */}
      {inspectingVer && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setInspectingVerId(null)}
        >
          <div
            className="bg-white border border-slate-200 rounded-2xl shadow-xl max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900">
                  ID Verification Document Review
                </h2>
                <p className="text-xs text-slate-500">
                  Compare the uploaded government ID against the member’s submitted information
                  before approving.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectingVerId(null)}
                aria-label="Close document viewer"
                className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-6 space-y-5">
              {/* Provided Information Summary */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 p-4 bg-slate-50 border border-slate-200 rounded-xl text-xs">
                <div>
                  <p className="text-slate-500">Member Name</p>
                  <p className="font-semibold text-slate-900 mt-0.5">{inspectingVer.userName}</p>
                </div>
                <div>
                  <p className="text-slate-500">Document Type</p>
                  <p className="font-semibold text-slate-900 capitalize mt-0.5">
                    {inspectingVer.documentType.replace('_', ' ')}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500">Last 4 Characters</p>
                  <p className="font-mono font-semibold text-slate-900 mt-0.5">
                    •••• {inspectingVer.documentLast4}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500">Issuing Country</p>
                  <p className="font-semibold text-slate-900 mt-0.5">
                    {inspectingVer.issuingCountry}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500">ID Expiry Date</p>
                  <p
                    className={`font-mono font-semibold mt-0.5 ${
                      inspectingVer.documentExpiryDate &&
                      isIdDateExpired(inspectingVer.documentExpiryDate)
                        ? 'text-red-700'
                        : 'text-slate-900'
                    }`}
                  >
                    {inspectingVer.documentExpiryDate
                      ? formatIsoDate(inspectingVer.documentExpiryDate)
                      : 'Not provided'}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500">Selfie Match</p>
                  <p className="font-semibold text-slate-900 mt-0.5">
                    {inspectingVer.selfieConfirmed ? 'Confirmed' : 'Not confirmed'}
                  </p>
                </div>
              </div>

              {inspectingVer.documentExpiryDate &&
                isIdDateExpired(inspectingVer.documentExpiryDate) && (
                  <div className="p-3.5 bg-red-50 border border-red-200 rounded-xl text-xs text-red-800 flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-red-700 shrink-0" />
                    <span>
                      This ID expired on {formatIsoDate(inspectingVer.documentExpiryDate)}. Please
                      reject and ask the member to upload a valid, unexpired ID.
                    </span>
                  </div>
                )}

              {/* Uploaded Document Preview */}
              <div className="border border-slate-200 rounded-xl overflow-hidden bg-slate-100">
                <div className="px-4 py-2.5 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-slate-700 truncate">
                    {inspectingVer.documentFileName || 'Uploaded ID Document'}
                  </span>
                  {inspectBlobUrl && (
                    <div className="flex items-center gap-2">
                      <a
                        href={inspectBlobUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium rounded-md transition-colors"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        Open Full Size
                      </a>
                      <a
                        href={inspectBlobUrl}
                        download={inspectingVer.documentFileName || 'id-document'}
                        className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium rounded-md transition-colors"
                      >
                        <Download className="w-3.5 h-3.5" />
                        Download
                      </a>
                    </div>
                  )}
                </div>

                <div className="p-4 flex items-center justify-center min-h-[340px]">
                  {!inspectingVer.documentDataUrl ? (
                    <p className="text-sm text-slate-500">
                      No document attachment is available for this submission.
                    </p>
                  ) : inspectingVer.documentMimeType === 'application/pdf' ? (
                    inspectBlobUrl ? (
                      <iframe
                        src={inspectBlobUrl}
                        title={`ID PDF for ${inspectingVer.userName}`}
                        className="w-full h-[480px] rounded-lg border border-slate-200 bg-white"
                      />
                    ) : (
                      <p className="text-sm text-slate-500">Preparing PDF preview...</p>
                    )
                  ) : (
                    <img
                      src={inspectingVer.documentDataUrl}
                      alt={`Uploaded ID for ${inspectingVer.userName}`}
                      className="max-h-[520px] w-auto object-contain rounded-lg shadow-sm bg-white"
                    />
                  )}
                </div>
              </div>
            </div>

            {/* Footer Review Actions */}
            <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
              {inspectingVer.status === 'pending' ? (
                <>
                  <input
                    type="text"
                    value={notesByVerId[inspectingVer.id] || ''}
                    onChange={(e) =>
                      setNotesByVerId((prev) => ({
                        ...prev,
                        [inspectingVer.id]: e.target.value,
                      }))
                    }
                    placeholder="Optional reviewer note (visible to member)"
                    className="flex-1 px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs"
                  />
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={busyId === inspectingVer.id}
                      onClick={async () => {
                        await handleReview(inspectingVer, 'rejected');
                        setInspectingVerId(null);
                      }}
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-white border border-slate-300 hover:border-red-400 hover:text-red-700 text-slate-700 text-xs font-medium rounded-lg whitespace-nowrap"
                    >
                      <XCircle className="w-4 h-4" />
                      Reject
                    </button>
                    <button
                      type="button"
                      disabled={
                        busyId === inspectingVer.id ||
                        Boolean(
                          inspectingVer.documentExpiryDate &&
                            isIdDateExpired(inspectingVer.documentExpiryDate),
                        )
                      }
                      onClick={async () => {
                        await handleReview(inspectingVer, 'approved');
                        setInspectingVerId(null);
                      }}
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-xs font-medium rounded-lg whitespace-nowrap"
                    >
                      <ShieldCheck className="w-4 h-4" />
                      Approve ID
                    </button>
                  </div>
                </>
              ) : (
                <div className="flex items-center justify-between w-full text-xs text-slate-600">
                  <span>
                    Decision:{' '}
                    <strong className="capitalize text-slate-900">{inspectingVer.status}</strong>
                    {inspectingVer.adminNote ? ` — ${inspectingVer.adminNote}` : ''}
                  </span>
                  <button
                    type="button"
                    onClick={() => setInspectingVerId(null)}
                    className="px-4 py-2 bg-slate-900 text-white font-medium rounded-lg"
                  >
                    Close
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
