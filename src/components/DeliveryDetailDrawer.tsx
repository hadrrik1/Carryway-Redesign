import React, { useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Lock,
  MapPin,
  MessageSquare,
  Send,
  ShieldCheck,
  Star,
  X,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  adminResolveDispute,
  advanceTrackingCheckpoint,
  cancelDeliveryBeforePickup,
  confirmDeliveryAndReleaseEscrow,
  fundDeliveryEscrow,
  openEscrowDispute,
  respondToDeliveryRequest,
  sendChatMessage,
  submitReview,
} from '../services/carrywayService';
import {
  ChatMessage,
  Delivery,
  DELIVERY_STATUS_LABELS,
  ESCROW_STATUS_LABELS,
  formatCurrency,
  formatTimestamp,
  PublicProfile,
  timestampToMillis,
  TrackingCheckpoint,
  WorkspaceRole,
} from '../types/models';
import { Avatar } from './Avatar';
import { VerificationRequiredModal } from './VerificationRequiredModal';

interface DeliveryDetailDrawerProps {
  delivery: Delivery;
  currentUser: User;
  profile: PublicProfile;
  activeRole: WorkspaceRole;
  isAdmin: boolean;
  onClose: () => void;
  onOpenProfile: () => void;
  onViewUserProfile?: (uid: string) => void;
}

const TRACKING_STEPS = [
  { key: 'accepted', label: 'Confirmed', pct: 20 },
  { key: 'picked_up', label: 'Picked Up', pct: 40 },
  { key: 'in_transit', label: 'In Transit', pct: 65 },
  { key: 'arrived', label: 'Arrived', pct: 85 },
  { key: 'delivered', label: 'Delivered', pct: 92 },
  { key: 'completed', label: 'Released', pct: 100 },
] as const;

export function DeliveryDetailDrawer({
  delivery,
  currentUser,
  profile,
  activeRole,
  isAdmin,
  onClose,
  onOpenProfile,
  onViewUserProfile,
}: DeliveryDetailDrawerProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [checkpoints, setCheckpoints] = useState<TrackingCheckpoint[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [sendingChat, setSendingChat] = useState(false);

  // Traveler checkpoint update form
  const [locInput, setLocInput] = useState(delivery.currentLocation);
  const [noteInput, setNoteInput] = useState('');
  const [etaInput, setEtaInput] = useState(delivery.etaLabel);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [verificationModalOpen, setVerificationModalOpen] = useState(false);

  // Dispute form
  const [showDisputeBox, setShowDisputeBox] = useState(false);
  const [disputeReason, setDisputeReason] = useState('');

  // Admin resolution note
  const [adminResolutionNote, setAdminResolutionNote] = useState('');

  // Rating / Review form
  const [rating, setRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');

  const chatEndRef = useRef<HTMLDivElement>(null);

  const isSender = currentUser.uid === delivery.senderId;
  const isTraveler = currentUser.uid === delivery.travelerId;

  useEffect(() => {
    setLocInput(delivery.currentLocation);
    setEtaInput(delivery.etaLabel);
  }, [delivery.currentLocation, delivery.etaLabel]);

  // Real-time subcollection listeners respecting Pillar 8 query filters
  useEffect(() => {
    const msgBase = collection(db, 'deliveries', delivery.id, 'messages');
    const chkBase = collection(db, 'deliveries', delivery.id, 'checkpoints');

    const msgQuery = isSender
      ? query(msgBase, where('deliverySenderId', '==', currentUser.uid))
      : isTraveler
        ? query(msgBase, where('deliveryTravelerId', '==', currentUser.uid))
        : msgBase;

    const chkQuery = isSender
      ? query(chkBase, where('deliverySenderId', '==', currentUser.uid))
      : isTraveler
        ? query(chkBase, where('deliveryTravelerId', '==', currentUser.uid))
        : chkBase;

    const unsubMsg = onSnapshot(
      msgQuery,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<ChatMessage, 'id'>) }))
          .sort((a, b) => timestampToMillis(a.createdAt) - timestampToMillis(b.createdAt));
        setMessages(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `deliveries/${delivery.id}/messages`),
    );

    const unsubChk = onSnapshot(
      chkQuery,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<TrackingCheckpoint, 'id'>) }))
          .sort((a, b) => timestampToMillis(b.createdAt) - timestampToMillis(a.createdAt));
        setCheckpoints(list);
      },
      (err) =>
        handleFirestoreError(err, OperationType.LIST, `deliveries/${delivery.id}/checkpoints`),
    );

    return () => {
      unsubMsg();
      unsubChk();
    };
  }, [delivery.id, currentUser.uid, isSender, isTraveler]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const nextTravelerStatus = ():
    | Extract<Delivery['status'], 'picked_up' | 'in_transit' | 'arrived' | 'delivered'>
    | null => {
    switch (delivery.status) {
      case 'accepted':
        return 'picked_up';
      case 'picked_up':
        return 'in_transit';
      case 'in_transit':
        return 'arrived';
      case 'arrived':
        return 'delivered';
      default:
        return null;
    }
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim() || sendingChat) return;
    setSendingChat(true);
    try {
      await sendChatMessage(currentUser, profile, delivery, chatInput);
      setChatInput('');
    } finally {
      setSendingChat(false);
    }
  };

  const runAction = async (key: string, fn: () => Promise<void>, successText: string) => {
    setBusyAction(key);
    setActionMessage(null);
    try {
      await fn();
      setActionMessage(successText);
    } finally {
      setBusyAction(null);
    }
  };

  const canLeaveReview =
    delivery.status === 'completed' &&
    ((isSender && !delivery.senderReviewed) || (isTraveler && !delivery.travelerReviewed));

  const nextStep = nextTravelerStatus();

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/45 flex justify-end">
      <div className="w-full max-w-4xl bg-white h-full overflow-hidden flex flex-col border-l border-slate-200">
        {/* Drawer Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4 bg-white">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <span className="font-mono">{delivery.escrowReference}</span>
              <span aria-hidden="true">·</span>
              <span>
                {delivery.originCity} → {delivery.destinationCity}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{delivery.weightKg} kg</span>
            </div>
            <h2 className="font-display text-lg font-bold text-slate-900 truncate mt-0.5">
              {delivery.packageTitle}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close delivery panel"
            className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Two-column scrollable body: Left Tracking & Escrow Actions, Right Real-Time Chat */}
        <div className="flex-1 overflow-y-auto grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
          {/* Left Column: Live Tracking + Escrow + Actions */}
          <div className="lg:col-span-7 p-6 space-y-6 overflow-y-auto">
            {actionMessage && (
              <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-lg text-sm text-emerald-800 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{actionMessage}</span>
              </div>
            )}

            {/* Participants & Escrow Summary */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pb-6 border-b border-slate-200">
              <button
                type="button"
                onClick={() => onViewUserProfile?.(delivery.senderId)}
                className="flex items-center gap-3 text-left group"
                title={`View ${delivery.senderName}'s profile`}
              >
                <Avatar src={delivery.senderAvatar} name={delivery.senderName} size="md" />
                <div className="min-w-0">
                  <p className="text-xs text-slate-500">Sender</p>
                  <p className="text-sm font-semibold text-slate-900 group-hover:text-blue-700 group-hover:underline truncate transition-colors">
                    {delivery.senderName}
                    {isSender ? ' (You)' : ''}
                  </p>
                </div>
              </button>
              <button
                type="button"
                onClick={() => onViewUserProfile?.(delivery.travelerId)}
                className="flex items-center gap-3 text-left group"
                title={`View ${delivery.travelerName}'s profile`}
              >
                <Avatar src={delivery.travelerAvatar} name={delivery.travelerName} size="md" />
                <div className="min-w-0">
                  <p className="text-xs text-slate-500">Traveler Courier</p>
                  <p className="text-sm font-semibold text-slate-900 group-hover:text-blue-700 group-hover:underline truncate transition-colors">
                    {delivery.travelerName}
                    {isTraveler ? ' (You)' : ''}
                  </p>
                </div>
              </button>
            </div>

            {/* Live Route Progress Schematic */}
            <div>
              <div className="flex items-center justify-between gap-4 mb-3">
                <div>
                  <p className="text-xs text-slate-500">Current Parcel Status</p>
                  <p className="text-sm font-semibold text-slate-900">
                    {DELIVERY_STATUS_LABELS[delivery.status]}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-xs text-slate-500">Estimated Delivery</p>
                  <p className="text-sm font-mono tabular-nums font-medium text-slate-900">
                    {delivery.etaLabel}
                  </p>
                </div>
              </div>

              {/* Clean SVG Route Progress Bar */}
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-4">
                <div className="flex items-center justify-between text-xs font-medium text-slate-700 mb-2">
                  <span>{delivery.originCity}</span>
                  <span className="font-mono tabular-nums text-blue-700">
                    {delivery.progressPercent}% complete
                  </span>
                  <span>{delivery.destinationCity}</span>
                </div>
                <div className="h-2 w-full bg-slate-200 rounded-full overflow-hidden mb-3">
                  <div
                    className={`h-full transition-all duration-300 ${
                      delivery.status === 'disputed' || delivery.status === 'rejected'
                        ? 'bg-red-600'
                        : delivery.status === 'completed'
                          ? 'bg-emerald-600'
                          : 'bg-blue-700'
                    }`}
                    style={{ width: `${Math.min(100, Math.max(4, delivery.progressPercent))}%` }}
                  />
                </div>
                <div className="grid grid-cols-6 gap-1 text-[11px] text-slate-500">
                  {TRACKING_STEPS.map((step) => {
                    const reached = delivery.progressPercent >= step.pct;
                    return (
                      <div
                        key={step.key}
                        className={`truncate ${reached ? 'text-slate-900 font-medium' : ''}`}
                      >
                        {step.label}
                      </div>
                    );
                  })}
                </div>
                <div className="mt-3 pt-3 border-t border-slate-200 flex items-center gap-2 text-xs text-slate-700">
                  <MapPin className="w-3.5 h-3.5 text-blue-700 shrink-0" />
                  <span className="font-medium">Last location:</span>
                  <span className="truncate">{delivery.currentLocation}</span>
                </div>
              </div>
            </div>

            {/* Escrow Ledger Breakdown */}
            <div className="border-y border-slate-200 py-4 space-y-2 text-sm">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 font-medium text-slate-900">
                  <Lock className="w-4 h-4 text-blue-700" />
                  Escrow Status
                </span>
                <span
                  className={`font-medium ${
                    delivery.escrowStatus === 'released'
                      ? 'text-emerald-700'
                      : delivery.escrowStatus === 'disputed'
                        ? 'text-red-700'
                        : delivery.escrowStatus === 'refunded'
                          ? 'text-slate-600'
                          : 'text-amber-700'
                  }`}
                >
                  {ESCROW_STATUS_LABELS[delivery.escrowStatus]}
                </span>
              </div>
              <div className="flex items-center justify-between text-xs text-slate-600">
                <span>Total Escrow Deposit</span>
                <span className="font-mono tabular-nums text-slate-900">
                  {formatCurrency(delivery.amountUsd)}
                </span>
              </div>
              <div className="flex items-center justify-between text-xs text-slate-600">
                <span>Escrow Protection Fee (8%)</span>
                <span className="font-mono tabular-nums text-slate-700">
                  {formatCurrency(delivery.platformFeeUsd)}
                </span>
              </div>
              <div className="flex items-center justify-between text-xs font-medium text-slate-900">
                <span>Automated Traveler Payout</span>
                <span className="font-mono tabular-nums text-emerald-700">
                  {formatCurrency(delivery.travelerPayoutUsd)}
                </span>
              </div>
            </div>

            {/* Role-Specific Actions */}
            <div className="space-y-4">
              {/* SENDER ACTION: Fund pending escrow */}
              {isSender &&
                delivery.escrowStatus === 'pending_funding' &&
                (delivery.status === 'requested' || delivery.status === 'accepted') && (
                  <div className="p-4 bg-amber-50 border border-amber-200 rounded-lg space-y-3">
                    <p className="text-sm font-semibold text-amber-900">
                      Action Required: Deposit Funds into Escrow
                    </p>
                    <p className="text-xs text-amber-800">
                      {delivery.travelerName} accepted this delivery. Lock{' '}
                      {formatCurrency(delivery.amountUsd)} into CarryWay Escrow to authorize pickup.
                    </p>
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() =>
                        void runAction(
                          'fund',
                          () => fundDeliveryEscrow(currentUser, delivery),
                          'Escrow funded! Traveler is now cleared for pickup.',
                        )
                      }
                      className="px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white text-sm font-medium rounded-lg transition-colors"
                    >
                      {busyAction === 'fund'
                        ? 'Locking Funds...'
                        : `Deposit ${formatCurrency(delivery.amountUsd)} into Escrow`}
                    </button>
                  </div>
                )}

              {/* SENDER ACTION: Confirm Safe Drop-Off -> Automated Escrow Release */}
              {isSender &&
                delivery.status === 'delivered' &&
                delivery.escrowStatus === 'funded_in_escrow' && (
                  <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-lg space-y-3">
                    <p className="text-sm font-semibold text-emerald-900">
                      Parcel Dropped Off — Confirm Receipt to Release Escrow
                    </p>
                    <p className="text-xs text-emerald-800">
                      Inspect your parcel at {delivery.currentLocation}. Confirming receipt
                      immediately releases {formatCurrency(delivery.travelerPayoutUsd)} to{' '}
                      {delivery.travelerName}.
                    </p>
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() =>
                        void runAction(
                          'release',
                          () => confirmDeliveryAndReleaseEscrow(currentUser, delivery),
                          'Receipt confirmed! Automated escrow payout released to traveler.',
                        )
                      }
                      className="inline-flex items-center gap-2 px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-medium rounded-lg transition-colors"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      {busyAction === 'release'
                        ? 'Releasing Payout...'
                        : 'Confirm Safe Receipt & Release Escrow'}
                    </button>
                  </div>
                )}

              {/* TRAVELER ACTION: Accept or Decline Requested Delivery */}
              {isTraveler && delivery.status === 'requested' && (
                <div className="p-4 bg-blue-50 border border-blue-200 rounded-lg space-y-3">
                  <p className="text-sm font-semibold text-slate-900">
                    Incoming Delivery Request ({formatCurrency(delivery.travelerPayoutUsd)} net
                    payout)
                  </p>
                  <p className="text-xs text-slate-700">
                    {delivery.senderName} locked {formatCurrency(delivery.amountUsd)} in escrow.
                    Accept to coordinate pickup or decline to automatically refund the sender.
                  </p>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() => {
                        if (profile.verificationStatus !== 'verified') {
                          setVerificationModalOpen(true);
                          return;
                        }
                        void runAction(
                          'accept',
                          () => respondToDeliveryRequest(currentUser, delivery, 'accepted'),
                          'Delivery request accepted! Coordinate pickup in chat.',
                        );
                      }}
                      className="px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white text-sm font-medium rounded-lg transition-colors"
                    >
                      {busyAction === 'accept' ? 'Accepting...' : 'Accept Delivery Job'}
                    </button>
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() =>
                        void runAction(
                          'reject',
                          () => respondToDeliveryRequest(currentUser, delivery, 'rejected'),
                          'Request declined and escrow refunded to sender.',
                        )
                      }
                      className="px-4 py-2 bg-white border border-slate-300 hover:border-red-400 hover:text-red-700 text-slate-700 text-sm font-medium rounded-lg transition-colors"
                    >
                      Decline &amp; Refund
                    </button>
                  </div>
                </div>
              )}

              {/* TRAVELER ACTION: Advance Live Tracking Status & Location */}
              {isTraveler &&
                delivery.escrowStatus === 'funded_in_escrow' &&
                nextStep !== null && (
                  <div className="p-4 border border-slate-200 rounded-lg space-y-3 bg-slate-50">
                    <p className="text-sm font-semibold text-slate-900">
                      Update Live Parcel Location &amp; Checkpoint
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Current Location
                        </label>
                        <input
                          type="text"
                          value={locInput}
                          onChange={(e) => setLocInput(e.target.value)}
                          placeholder="e.g. JFK Terminal 4 / Toronto Pearson"
                          className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-700"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Updated ETA
                        </label>
                        <input
                          type="text"
                          value={etaInput}
                          onChange={(e) => setEtaInput(e.target.value)}
                          placeholder="e.g. Today · 6:30 PM EST"
                          className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-700"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Checkpoint Note
                      </label>
                      <input
                        type="text"
                        value={noteInput}
                        onChange={(e) => setNoteInput(e.target.value)}
                        placeholder="e.g. Cleared security with parcel safely stowed in carry-on"
                        className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-700"
                      />
                    </div>
                    <div className="flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() =>
                          void runAction(
                            'advance',
                            async () => {
                              await advanceTrackingCheckpoint(
                                currentUser,
                                delivery,
                                nextStep,
                                locInput,
                                noteInput || `Marked as ${DELIVERY_STATUS_LABELS[nextStep]}`,
                                etaInput,
                              );
                              setNoteInput('');
                            },
                            `Tracking updated to "${DELIVERY_STATUS_LABELS[nextStep]}".`,
                          )
                        }
                        className="px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white text-sm font-medium rounded-lg transition-colors"
                      >
                        {busyAction === 'advance'
                          ? 'Updating...'
                          : `Mark as ${DELIVERY_STATUS_LABELS[nextStep]}`}
                      </button>

                      {delivery.status === 'in_transit' && (
                        <button
                          type="button"
                          disabled={busyAction !== null}
                          onClick={() =>
                            void runAction(
                              'ping',
                              async () => {
                                await advanceTrackingCheckpoint(
                                  currentUser,
                                  delivery,
                                  'in_transit',
                                  locInput,
                                  noteInput || `Transit checkpoint at ${locInput}`,
                                  etaInput,
                                );
                                setNoteInput('');
                              },
                              'Intermediate transit checkpoint logged.',
                            )
                          }
                          className="px-3.5 py-2 bg-white border border-slate-300 hover:border-slate-400 text-slate-700 text-sm font-medium rounded-lg transition-colors"
                        >
                          Log Transit Check-In
                        </button>
                      )}
                    </div>
                  </div>
                )}

              {/* ADMIN ACTION: Resolve Escrow Dispute */}
              {isAdmin && activeRole === 'admin' && delivery.status === 'disputed' && (
                <div className="p-4 bg-red-50 border border-red-200 rounded-lg space-y-3">
                  <div className="flex items-center gap-2 text-red-800 font-semibold text-sm">
                    <ShieldCheck className="w-4 h-4" />
                    Admin Escrow Arbitration
                  </div>
                  <p className="text-xs text-red-800">{delivery.lastCheckpointNote}</p>
                  <input
                    type="text"
                    value={adminResolutionNote}
                    onChange={(e) => setAdminResolutionNote(e.target.value)}
                    placeholder="Enter resolution summary for audit trail..."
                    className="w-full px-3 py-2 bg-white border border-red-200 rounded-lg text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-700"
                  />
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() =>
                        void runAction(
                          'admin_release',
                          () =>
                            adminResolveDispute(
                              currentUser,
                              delivery,
                              'release_to_traveler',
                              adminResolutionNote || 'Verified safe delivery evidence.',
                            ),
                          'Dispute resolved: Escrow released to traveler.',
                        )
                      }
                      className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-medium rounded-lg transition-colors"
                    >
                      Release Escrow to Traveler
                    </button>
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() =>
                        void runAction(
                          'admin_refund',
                          () =>
                            adminResolveDispute(
                              currentUser,
                              delivery,
                              'refund_sender',
                              adminResolutionNote || 'Approved sender refund request.',
                            ),
                          'Dispute resolved: Escrow refunded to sender.',
                        )
                      }
                      className="px-4 py-2 bg-red-700 hover:bg-red-800 text-white text-sm font-medium rounded-lg transition-colors"
                    >
                      Refund Escrow to Sender
                    </button>
                  </div>
                </div>
              )}

              {/* POST-COMPLETION REVIEW FORM */}
              {canLeaveReview && (
                <div className="p-4 border border-amber-200 rounded-lg space-y-3 bg-amber-50/40">
                  <div>
                    <p className="text-sm font-semibold text-slate-900">
                      Job Completed — Rate &amp; Review{' '}
                      {isSender ? delivery.travelerName : delivery.senderName}
                    </p>
                    <p className="text-xs text-slate-600 mt-0.5">
                      Both parties are asked to leave a rating and review after completing a job to
                      help others build trust on CarryWay.
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <button
                        key={star}
                        type="button"
                        onClick={() => setRating(star)}
                        aria-label={`Rate ${star} stars`}
                        className="p-1"
                      >
                        <Star
                          className={`w-5 h-5 ${
                            star <= rating
                              ? 'text-amber-500 fill-amber-500'
                              : 'text-slate-300'
                          }`}
                        />
                      </button>
                    ))}
                    <span className="text-xs font-mono text-slate-600 ml-2">{rating} / 5</span>
                  </div>
                  <textarea
                    rows={2}
                    value={reviewComment}
                    onChange={(e) => setReviewComment(e.target.value)}
                    placeholder="Share how smooth the handoff, communication, and timing were..."
                    className="w-full px-3 py-2 border border-slate-300 bg-white rounded-lg text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-700"
                  />
                  <button
                    type="button"
                    disabled={busyAction !== null || reviewComment.trim().length < 3}
                    onClick={() =>
                      void runAction(
                        'review',
                        async () => {
                          await submitReview(currentUser, profile, delivery, rating, reviewComment);
                          setReviewComment('');
                        },
                        'Thank you! Your review has been published.',
                      )
                    }
                    className="px-4 py-2 bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white text-sm font-medium rounded-lg transition-colors"
                  >
                    {busyAction === 'review' ? 'Submitting...' : 'Submit Rating & Review'}
                  </button>
                </div>
              )}

              {delivery.status === 'completed' && !canLeaveReview && (isSender || isTraveler) && (
                <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>
                    {delivery.senderReviewed && delivery.travelerReviewed
                      ? 'Both parties have submitted ratings and reviews for this job.'
                      : `You have reviewed ${isSender ? delivery.travelerName : delivery.senderName}. Waiting for their review to complete mutual feedback.`}
                  </span>
                </div>
              )}

              {/* Secondary Safety Controls: Cancel before pickup or Open Escrow Dispute */}
              <div className="flex flex-wrap items-center gap-4 pt-1">
                {isSender &&
                  (delivery.status === 'requested' || delivery.status === 'accepted') && (
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() =>
                        void runAction(
                          'cancel',
                          () => cancelDeliveryBeforePickup(currentUser, delivery),
                          'Booking cancelled and escrow refunded.',
                        )
                      }
                      className="text-xs font-medium text-slate-600 hover:text-red-700 transition-colors"
                    >
                      Cancel Booking &amp; Refund Escrow
                    </button>
                  )}

                {(isSender || isTraveler) &&
                  ['accepted', 'picked_up', 'in_transit', 'arrived', 'delivered'].includes(
                    delivery.status,
                  ) && (
                    <button
                      type="button"
                      onClick={() => setShowDisputeBox((v) => !v)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-red-700 hover:text-red-800 transition-colors"
                    >
                      <AlertTriangle className="w-3.5 h-3.5" />
                      Report Issue / Freeze Escrow
                    </button>
                  )}
              </div>

              {showDisputeBox && (
                <div className="p-4 border border-red-200 bg-red-50/60 rounded-lg space-y-2.5">
                  <label className="block text-xs font-medium text-red-900">
                    Describe the issue for Admin Escrow Review
                  </label>
                  <input
                    type="text"
                    value={disputeReason}
                    onChange={(e) => setDisputeReason(e.target.value)}
                    placeholder="e.g. Missed pickup window or package condition concern"
                    className="w-full px-3 py-2 bg-white border border-red-200 rounded-lg text-sm"
                  />
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={disputeReason.trim().length < 4 || busyAction !== null}
                      onClick={() =>
                        void runAction(
                          'dispute',
                          async () => {
                            await openEscrowDispute(currentUser, delivery, disputeReason);
                            setShowDisputeBox(false);
                            setDisputeReason('');
                          },
                          'Escrow frozen and escalated to CarryWay Admins.',
                        )
                      }
                      className="px-3.5 py-1.5 bg-red-700 hover:bg-red-800 disabled:opacity-50 text-white text-xs font-medium rounded-lg"
                    >
                      Freeze Escrow &amp; Open Dispute
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowDisputeBox(false)}
                      className="px-3 py-1.5 text-xs text-slate-600 hover:text-slate-900"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Live Timestamped Checkpoints History */}
            <div className="pt-2">
              <h3 className="text-xs font-semibold text-slate-500 mb-3">
                Tracking History ({checkpoints.length})
              </h3>
              {checkpoints.length === 0 ? (
                <p className="text-xs text-slate-500">No checkpoints logged yet.</p>
              ) : (
                <div className="space-y-3 border-t border-slate-200 pt-3">
                  {checkpoints.map((chk) => (
                    <div key={chk.id} className="flex items-start justify-between gap-4 text-xs">
                      <div>
                        <p className="font-medium text-slate-900">
                          {DELIVERY_STATUS_LABELS[chk.status]} · {chk.location}
                        </p>
                        <p className="text-slate-600 mt-0.5">{chk.note}</p>
                      </div>
                      <span className="font-mono tabular-nums text-slate-400 whitespace-nowrap shrink-0 flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        {formatTimestamp(chk.createdAt)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Right Column: Integrated Real-Time Secure Chat */}
          <div className="lg:col-span-5 flex flex-col bg-slate-50/60 h-[480px] lg:h-full">
            <div className="px-5 py-3.5 border-b border-slate-200 bg-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-blue-700" />
                <h3 className="text-sm font-semibold text-slate-900">Direct Coordination Chat</h3>
              </div>
              <span className="text-xs text-slate-500">Participants only</span>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {messages.length === 0 ? (
                <div className="text-center py-10">
                  <p className="text-sm font-medium text-slate-700">No messages yet</p>
                  <p className="text-xs text-slate-500 mt-1">
                    Coordinate curbside pickup address, gate meeting point, or drop-off timing here.
                  </p>
                </div>
              ) : (
                messages.map((msg) => {
                  const mine = msg.authorId === currentUser.uid;
                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}
                    >
                      <div className="flex items-center gap-2 text-[11px] text-slate-500 mb-1">
                        <span className="font-medium text-slate-700">{msg.authorName}</span>
                        <span className="font-mono tabular-nums">
                          {formatTimestamp(msg.createdAt)}
                        </span>
                      </div>
                      <div
                        className={`max-w-[85%] px-3.5 py-2.5 rounded-xl text-sm leading-relaxed ${
                          mine
                            ? 'bg-blue-700 text-white'
                            : 'bg-white border border-slate-200 text-slate-800'
                        }`}
                      >
                        {msg.text}
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={chatEndRef} />
            </div>

            {(isSender || isTraveler || isAdmin) && (
              <form
                onSubmit={(e) => void handleSendChat(e)}
                className="p-3.5 bg-white border-t border-slate-200 flex items-center gap-2"
              >
                <input
                  type="text"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder="Message about pickup time or handoff..."
                  className="flex-1 px-3.5 py-2 bg-slate-50 border border-slate-300 rounded-lg text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-700"
                />
                <button
                  type="submit"
                  disabled={!chatInput.trim() || sendingChat}
                  aria-label="Send message"
                  className="px-3.5 py-2 bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white rounded-lg transition-colors shrink-0 inline-flex items-center gap-1.5 text-sm font-medium"
                >
                  <Send className="w-4 h-4" />
                  Send
                </button>
              </form>
            )}
          </div>
        </div>
      </div>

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
