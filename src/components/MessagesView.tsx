import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { collection, doc, onSnapshot, query, where } from 'firebase/firestore';
import {
  Briefcase,
  Calendar,
  Check,
  CheckCheck,
  ExternalLink,
  Eye,
  Mail,
  MapPin,
  MessageSquare,
  Package,
  Plane,
  Plus,
  Search,
  Send,
  ShieldCheck,
  Weight,
  X,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  markThreadAsRead,
  sendChatMessage,
  sendDirectMessage,
  startOrGetDirectConversation,
  updateThreadTypingStatus,
} from '../services/carrywayService';
import { isPresenceActive } from '../services/emailAndPresenceService';
import {
  CATEGORY_LABELS,
  ChatMessage,
  Delivery,
  DELIVERY_STATUS_LABELS,
  DirectConversation,
  DirectMessage,
  formatCurrency,
  formatTimestamp,
  PackageListing,
  PublicProfile,
  timestampToMillis,
  TravelTrip,
  UserPresence,
} from '../types/models';
import { Avatar } from './Avatar';

interface MessagesViewProps {
  currentUser: User;
  profile: PublicProfile;
  profiles: PublicProfile[];
  conversations: DirectConversation[];
  deliveries: Delivery[];
  trips: TravelTrip[];
  packages: PackageListing[];
  initialThreadKey?: string | null;
  onClearInitialThreadKey?: () => void;
  onOpenDelivery: (delivery: Delivery) => void;
  onViewUserProfile?: (uid: string) => void;
  onOpenTripDetails: (tripId: string) => void;
  onOpenPackageDetails: (packageId: string) => void;
}

type ThreadItem =
  | {
      key: string;
      kind: 'conversation';
      id: string;
      myRole: 'sender' | 'traveler';
      counterpartyId: string;
      counterpartyName: string;
      counterpartyAvatar: string;
      counterpartyRoleLabel: 'Traveler' | 'Sender';
      counterpartyLastReadMs: number;
      counterpartyTypingMs: number;
      myLastReadMs: number;
      title: string;
      routeLabel: string;
      preview: string;
      updatedAtMs: number;
      updatedAtLabel: string;
      badgeLabel: string;
      contextId: string;
      conversation: DirectConversation;
    }
  | {
      key: string;
      kind: 'delivery';
      id: string;
      myRole: 'sender' | 'traveler';
      counterpartyId: string;
      counterpartyName: string;
      counterpartyAvatar: string;
      counterpartyRoleLabel: 'Traveler' | 'Sender';
      counterpartyLastReadMs: number;
      counterpartyTypingMs: number;
      myLastReadMs: number;
      title: string;
      routeLabel: string;
      preview: string;
      updatedAtMs: number;
      updatedAtLabel: string;
      badgeLabel: string;
      contextId: string;
      delivery: Delivery;
    };

interface NormalizedMsg {
  id: string;
  authorId: string;
  authorName: string;
  text: string;
  createdAtLabel: string;
  createdAtMs: number;
}

const TYPING_VISIBLE_WINDOW_MS = 6000;
const TYPING_THROTTLE_MS = 2500;
const TYPING_IDLE_CLEAR_MS = 4000;

export function MessagesView({
  currentUser,
  profile,
  profiles,
  conversations,
  deliveries,
  trips,
  packages,
  initialThreadKey,
  onClearInitialThreadKey,
  onOpenDelivery,
  onViewUserProfile,
  onOpenTripDetails,
  onOpenPackageDetails,
}: MessagesViewProps) {
  const [filterKind, setFilterKind] = useState<'all' | 'conversation' | 'delivery'>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedKey, setSelectedKey] = useState<string | null>(initialThreadKey || null);
  const [messages, setMessages] = useState<NormalizedMsg[]>([]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [emailQueuedNotice, setEmailQueuedNotice] = useState<string | null>(null);
  const [showPostingsModal, setShowPostingsModal] = useState(false);
  const [showNewMessageModal, setShowNewMessageModal] = useState(false);
  const [peopleSearch, setPeopleSearch] = useState('');
  const [startingUid, setStartingUid] = useState<string | null>(null);
  const [presenceByUid, setPresenceByUid] = useState<Record<string, UserPresence | null>>({});
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const availablePeople = useMemo(() => {
    const q = peopleSearch.trim().toLowerCase();
    return profiles
      .filter((p) => p.uid !== currentUser.uid)
      .filter((p) => {
        if (!q) return true;
        return (
          p.displayName.toLowerCase().includes(q) ||
          (p.bio || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.displayName.localeCompare(b.displayName));
  }, [profiles, currentUser.uid, peopleSearch]);

  const handleStartConversationWithUser = async (target: PublicProfile) => {
    if (startingUid || target.uid === currentUser.uid) return;
    setStartingUid(target.uid);
    try {
      const convId = await startOrGetDirectConversation(
        currentUser,
        profile,
        {
          senderId: currentUser.uid,
          travelerId: target.uid,
          senderName: profile.displayName,
          travelerName: target.displayName,
          senderAvatar: profile.avatarUrl,
          travelerAvatar: target.avatarUrl,
          contextType: 'general',
          contextId: '',
          contextTitle: 'Direct Conversation',
          routeLabel: 'General Inquiry',
        },
        conversations,
      );
      setShowNewMessageModal(false);
      setPeopleSearch('');
      setFilterKind('all');
      setSelectedKey(`conv:${convId}`);
    } finally {
      setStartingUid(null);
    }
  };

  const chatEndRef = useRef<HTMLDivElement>(null);
  const lastTypingWriteMsRef = useRef<number>(0);
  const typingClearTimerRef = useRef<number | null>(null);
  const lastMarkedReadKeyRef = useRef<string>('');

  // Periodic clock tick so typing animations and active/inactive badges expire cleanly
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 2000);
    return () => window.clearInterval(id);
  }, []);

  const threads = useMemo<ThreadItem[]>(() => {
    const items: ThreadItem[] = [];

    for (const conv of conversations) {
      const isParticipant =
        conv.senderId === currentUser.uid || conv.travelerId === currentUser.uid;
      if (!isParticipant) continue;

      const isSender = conv.senderId === currentUser.uid;
      items.push({
        key: `conv:${conv.id}`,
        kind: 'conversation',
        id: conv.id,
        myRole: isSender ? 'sender' : 'traveler',
        counterpartyId: isSender ? conv.travelerId : conv.senderId,
        counterpartyName: isSender ? conv.travelerName : conv.senderName,
        counterpartyAvatar: isSender ? conv.travelerAvatar : conv.senderAvatar,
        counterpartyRoleLabel: isSender ? 'Traveler' : 'Sender',
        counterpartyLastReadMs: timestampToMillis(
          isSender ? conv.travelerLastReadAt : conv.senderLastReadAt,
        ),
        counterpartyTypingMs: timestampToMillis(
          isSender ? conv.travelerTypingAt : conv.senderTypingAt,
        ),
        myLastReadMs: timestampToMillis(
          isSender ? conv.senderLastReadAt : conv.travelerLastReadAt,
        ),
        title: conv.contextTitle,
        routeLabel: conv.routeLabel,
        preview:
          conv.lastMessageText ||
          'Conversation started — send a message to ask for details.',
        updatedAtMs: timestampToMillis(conv.updatedAt || conv.createdAt),
        updatedAtLabel: formatTimestamp(conv.updatedAt || conv.createdAt),
        badgeLabel:
          conv.contextType === 'trip'
            ? 'Route Inquiry'
            : conv.contextType === 'package'
              ? 'Package Inquiry'
              : 'Direct Inquiry',
        contextId: conv.contextId,
        conversation: conv,
      });
    }

    for (const del of deliveries) {
      const isParticipant =
        del.senderId === currentUser.uid || del.travelerId === currentUser.uid;
      if (!isParticipant) continue;

      const isSender = del.senderId === currentUser.uid;
      items.push({
        key: `del:${del.id}`,
        kind: 'delivery',
        id: del.id,
        myRole: isSender ? 'sender' : 'traveler',
        counterpartyId: isSender ? del.travelerId : del.senderId,
        counterpartyName: isSender ? del.travelerName : del.senderName,
        counterpartyAvatar: isSender ? del.travelerAvatar : del.senderAvatar,
        counterpartyRoleLabel: isSender ? 'Traveler' : 'Sender',
        counterpartyLastReadMs: timestampToMillis(
          isSender ? del.travelerLastReadAt : del.senderLastReadAt,
        ),
        counterpartyTypingMs: timestampToMillis(
          isSender ? del.travelerTypingAt : del.senderTypingAt,
        ),
        myLastReadMs: timestampToMillis(
          isSender ? del.senderLastReadAt : del.travelerLastReadAt,
        ),
        title: del.packageTitle,
        routeLabel: `${del.originCity} → ${del.destinationCity}`,
        preview: del.lastCheckpointNote || DELIVERY_STATUS_LABELS[del.status],
        updatedAtMs: timestampToMillis(del.updatedAt || del.createdAt),
        updatedAtLabel: formatTimestamp(del.updatedAt || del.createdAt),
        badgeLabel: `Delivery · ${DELIVERY_STATUS_LABELS[del.status]}`,
        contextId: del.tripId || del.packageId || '',
        delivery: del,
      });
    }

    return items.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
  }, [conversations, deliveries, currentUser.uid]);

  // Real-time presence subscription for all counterparties in the thread list
  const counterpartyIdsKey = useMemo(() => {
    const unique = Array.from(new Set(threads.map((t) => t.counterpartyId).filter(Boolean))).sort();
    return unique.join(',');
  }, [threads]);

  useEffect(() => {
    if (!counterpartyIdsKey) return;
    const uids = counterpartyIdsKey.split(',').filter(Boolean);
    const unsubs = uids.map((uid) =>
      onSnapshot(
        doc(db, 'userPresence', uid),
        (snap) => {
          setPresenceByUid((prev) => ({
            ...prev,
            [uid]: snap.exists() ? (snap.data() as UserPresence) : null,
          }));
        },
        () => {
          // Non-fatal if presence doc cannot be read
        },
      ),
    );
    return () => unsubs.forEach((fn) => fn());
  }, [counterpartyIdsKey]);

  const filteredThreads = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return threads.filter((t) => {
      if (filterKind !== 'all' && t.kind !== filterKind) return false;
      if (!q) return true;
      return (
        t.counterpartyName.toLowerCase().includes(q) ||
        t.title.toLowerCase().includes(q) ||
        t.routeLabel.toLowerCase().includes(q) ||
        t.preview.toLowerCase().includes(q)
      );
    });
  }, [threads, filterKind, searchTerm]);

  // Honor incoming initialThreadKey (e.g. clicking "Message" or opening a deep-link from email)
  useEffect(() => {
    if (!initialThreadKey) return;
    setSelectedKey(initialThreadKey);
    setFilterKind('all');
    if (threads.some((t) => t.key === initialThreadKey)) {
      onClearInitialThreadKey?.();
    }
  }, [initialThreadKey, threads, onClearInitialThreadKey]);

  // Auto-select first thread if current selection isn't present (unless waiting on an incoming deep-link)
  useEffect(() => {
    if (filteredThreads.length === 0) return;
    if (initialThreadKey && !threads.some((t) => t.key === initialThreadKey)) {
      return;
    }
    if (!selectedKey || !threads.some((t) => t.key === selectedKey)) {
      setSelectedKey(filteredThreads[0].key);
    }
  }, [filteredThreads, threads, selectedKey, initialThreadKey]);

  const activeThread = useMemo(
    () => threads.find((t) => t.key === selectedKey) || null,
    [threads, selectedKey],
  );

  // Close postings modal and reset typing timers when switching threads
  useEffect(() => {
    setShowPostingsModal(false);
    setEmailQueuedNotice(null);
    lastTypingWriteMsRef.current = 0;
    if (typingClearTimerRef.current) {
      window.clearTimeout(typingClearTimerRef.current);
      typingClearTimerRef.current = null;
    }
  }, [activeThread?.key]);

  // Real-time messages subscription for active thread
  useEffect(() => {
    if (!activeThread) {
      setMessages([]);
      return;
    }

    if (activeThread.kind === 'conversation') {
      const conv = activeThread.conversation;
      const isSender = conv.senderId === currentUser.uid;
      const msgBase = collection(db, 'conversations', conv.id, 'messages');
      const msgQuery = isSender
        ? query(msgBase, where('conversationSenderId', '==', currentUser.uid))
        : query(msgBase, where('conversationTravelerId', '==', currentUser.uid));

      return onSnapshot(
        msgQuery,
        (snap) => {
          const list: NormalizedMsg[] = snap.docs
            .map((d) => {
              const data = d.data() as Omit<DirectMessage, 'id'>;
              return {
                id: d.id,
                authorId: data.authorId,
                authorName: data.authorName,
                text: data.text,
                createdAtLabel: formatTimestamp(data.createdAt),
                createdAtMs: timestampToMillis(data.createdAt),
              };
            })
            .sort((a, b) => a.createdAtMs - b.createdAtMs);
          setMessages(list);
        },
        (err) =>
          handleFirestoreError(
            err,
            OperationType.LIST,
            `conversations/${conv.id}/messages`,
          ),
      );
    }

    const del = activeThread.delivery;
    const isSender = del.senderId === currentUser.uid;
    const msgBase = collection(db, 'deliveries', del.id, 'messages');
    const msgQuery = isSender
      ? query(msgBase, where('deliverySenderId', '==', currentUser.uid))
      : query(msgBase, where('deliveryTravelerId', '==', currentUser.uid));

    return onSnapshot(
      msgQuery,
      (snap) => {
        const list: NormalizedMsg[] = snap.docs
          .map((d) => {
            const data = d.data() as Omit<ChatMessage, 'id'>;
            return {
              id: d.id,
              authorId: data.authorId,
              authorName: data.authorName,
              text: data.text,
              createdAtLabel: formatTimestamp(data.createdAt),
              createdAtMs: timestampToMillis(data.createdAt),
            };
          })
          .sort((a, b) => a.createdAtMs - b.createdAtMs);
        setMessages(list);
      },
      (err) =>
        handleFirestoreError(
          err,
          OperationType.LIST,
          `deliveries/${del.id}/messages`,
        ),
    );
  }, [activeThread?.key, activeThread?.id, activeThread?.kind, currentUser.uid]);

  // Mark thread as read whenever viewing incoming messages
  useEffect(() => {
    if (!activeThread || messages.length === 0) return;
    const lastIncoming = [...messages].reverse().find((m) => m.authorId !== currentUser.uid);
    if (!lastIncoming) return;

    const markKey = `${activeThread.key}:${lastIncoming.id}`;
    const needsReadUpdate =
      activeThread.myLastReadMs === 0 ||
      (lastIncoming.createdAtMs > 0 && activeThread.myLastReadMs < lastIncoming.createdAtMs);

    if (needsReadUpdate && lastMarkedReadKeyRef.current !== markKey) {
      lastMarkedReadKeyRef.current = markKey;
      void markThreadAsRead(activeThread.kind, activeThread.id, activeThread.myRole);
    }
  }, [activeThread, messages, currentUser.uid]);

  // Counterparty active/inactive & typing status
  const counterpartyPresence = activeThread
    ? presenceByUid[activeThread.counterpartyId]
    : undefined;
  const counterpartyIsActive = isPresenceActive(counterpartyPresence, nowMs);

  const isCounterpartyTyping = Boolean(
    activeThread &&
      activeThread.counterpartyTypingMs > 0 &&
      nowMs - activeThread.counterpartyTypingMs < TYPING_VISIBLE_WINDOW_MS,
  );

  // Counterparty's currently active & available postings (travel routes + open package requests)
  const counterpartyActiveTrips = useMemo(() => {
    if (!activeThread) return [];
    return trips.filter(
      (t) =>
        t.travelerId === activeThread.counterpartyId &&
        t.status === 'active' &&
        t.availableSpaceKg > 0,
    );
  }, [trips, activeThread]);

  const counterpartyOpenPackages = useMemo(() => {
    if (!activeThread) return [];
    return packages.filter(
      (p) => p.senderId === activeThread.counterpartyId && p.status === 'open',
    );
  }, [packages, activeThread]);

  const activePostingsCount = counterpartyActiveTrips.length + counterpartyOpenPackages.length;

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, activeThread?.key, isCounterpartyTyping]);

  // Cleanup typing clear timeout on unmount
  useEffect(() => {
    return () => {
      if (typingClearTimerRef.current) {
        window.clearTimeout(typingClearTimerRef.current);
      }
    };
  }, []);

  const handleDraftChange = (value: string) => {
    setDraft(value);
    if (!activeThread) return;

    const trimmed = value.trim();
    if (!trimmed) {
      if (typingClearTimerRef.current) {
        window.clearTimeout(typingClearTimerRef.current);
        typingClearTimerRef.current = null;
      }
      lastTypingWriteMsRef.current = 0;
      void updateThreadTypingStatus(activeThread.kind, activeThread.id, activeThread.myRole, false);
      return;
    }

    const now = Date.now();
    if (now - lastTypingWriteMsRef.current >= TYPING_THROTTLE_MS) {
      lastTypingWriteMsRef.current = now;
      void updateThreadTypingStatus(activeThread.kind, activeThread.id, activeThread.myRole, true);
    }

    if (typingClearTimerRef.current) {
      window.clearTimeout(typingClearTimerRef.current);
    }
    const threadKind = activeThread.kind;
    const threadId = activeThread.id;
    const myRole = activeThread.myRole;
    typingClearTimerRef.current = window.setTimeout(() => {
      lastTypingWriteMsRef.current = 0;
      void updateThreadTypingStatus(threadKind, threadId, myRole, false);
    }, TYPING_IDLE_CLEAR_MS);
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeThread || !draft.trim() || sending) return;
    setSending(true);
    setEmailQueuedNotice(null);
    if (typingClearTimerRef.current) {
      window.clearTimeout(typingClearTimerRef.current);
      typingClearTimerRef.current = null;
    }
    lastTypingWriteMsRef.current = 0;

    try {
      let emailQueued = false;
      if (activeThread.kind === 'conversation') {
        emailQueued = await sendDirectMessage(
          currentUser,
          profile,
          activeThread.conversation,
          draft,
        );
      } else {
        emailQueued = await sendChatMessage(currentUser, profile, activeThread.delivery, draft);
      }
      setDraft('');
      if (emailQueued) {
        setEmailQueuedNotice(
          `${activeThread.counterpartyName} is currently inactive — an email notification has been queued.`,
        );
      }
    } finally {
      setSending(false);
    }
  };

  // Identify the latest sent message by currentUser that has been read by counterparty
  const lastMyMessageId = useMemo(() => {
    const mine = messages.filter((m) => m.authorId === currentUser.uid);
    return mine.length > 0 ? mine[mine.length - 1].id : null;
  }, [messages, currentUser.uid]);

  const inquiryCount = threads.filter((t) => t.kind === 'conversation').length;
  const deliveryCount = threads.filter((t) => t.kind === 'delivery').length;

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 min-h-[560px]">
      {/* Left Pane: Thread Directory */}
      <div className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-slate-200 flex flex-col">
        <div className="p-4 border-b border-slate-200 space-y-3">
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowNewMessageModal(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-blue-700 hover:bg-blue-800 text-white text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              New Message
            </button>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search people, routes, or items..."
              className="w-full pl-9 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-700"
            />
          </div>

          <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
            {(
              [
                { id: 'all', label: `All (${threads.length})` },
                { id: 'conversation', label: `Inquiries (${inquiryCount})` },
                { id: 'delivery', label: `Deliveries (${deliveryCount})` },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilterKind(f.id)}
                className={`py-1 px-2 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap ${
                  filterKind === f.id
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-200 max-h-[520px]">
          {filteredThreads.length === 0 ? (
            <div className="p-8 text-center">
              <MessageSquare className="w-7 h-7 text-slate-400 mx-auto mb-2" />
              <p className="text-sm font-medium text-slate-900">No conversations yet</p>
              <p className="text-xs text-slate-500 mt-1">
                Start a new message conversation with anyone on CarryWay, or open &ldquo;See More
                Details&rdquo; on any route or package request.
              </p>
              <button
                type="button"
                onClick={() => setShowNewMessageModal(true)}
                className="mt-4 inline-flex items-center gap-1.5 px-3.5 py-2 bg-blue-700 hover:bg-blue-800 text-white text-xs font-medium rounded-lg transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                Start a Conversation
              </button>
            </div>
          ) : (
            filteredThreads.map((t) => {
              const isSelected = activeThread?.key === t.key;
              const isOtherOnline = isPresenceActive(presenceByUid[t.counterpartyId], nowMs);
              const isOtherTyping =
                t.counterpartyTypingMs > 0 &&
                nowMs - t.counterpartyTypingMs < TYPING_VISIBLE_WINDOW_MS;
              return (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setSelectedKey(t.key)}
                  className={`w-full text-left p-4 transition-colors flex items-start gap-3 ${
                    isSelected ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="relative shrink-0">
                    <Avatar src={t.counterpartyAvatar} name={t.counterpartyName} size="md" />
                    <span
                      title={isOtherOnline ? 'Active' : 'Inactive'}
                      className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-white ${
                        isOtherOnline ? 'bg-emerald-500' : 'bg-slate-300'
                      }`}
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-slate-900 truncate">
                        {t.counterpartyName}
                      </p>
                      <span className="font-mono tabular-nums text-[11px] text-slate-400 shrink-0">
                        {t.updatedAtLabel}
                      </span>
                    </div>
                    <p className="text-xs font-medium text-blue-700 truncate mt-0.5">
                      {t.badgeLabel} · {t.routeLabel}
                    </p>
                    <p className="text-xs text-slate-700 truncate mt-0.5">{t.title}</p>
                    {isOtherTyping ? (
                      <p className="text-xs font-medium text-blue-600 truncate mt-1">
                        Typing...
                      </p>
                    ) : (
                      <p className="text-xs text-slate-500 truncate mt-1">{t.preview}</p>
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Right Pane: Active Conversation Transcript & Composer */}
      <div className="lg:col-span-8 flex flex-col bg-slate-50/50">
        {!activeThread ? (
          <div className="flex-1 flex flex-col items-center justify-center p-10 text-center">
            <MessageSquare className="w-8 h-8 text-slate-400 mb-3" />
            <h3 className="font-semibold text-slate-900">Select a conversation</h3>
            <p className="text-sm text-slate-500 mt-1 max-w-sm">
              Choose any inquiry or active delivery thread on the left to review past messages and
              continue chatting.
            </p>
          </div>
        ) : (
          <>
            {/* Thread Header */}
            <div className="px-5 py-4 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  onClick={() => onViewUserProfile?.(activeThread.counterpartyId)}
                  className="relative shrink-0 rounded-full hover:opacity-85 transition-opacity"
                  title={`View ${activeThread.counterpartyName}'s profile`}
                >
                  <Avatar
                    src={activeThread.counterpartyAvatar}
                    name={activeThread.counterpartyName}
                    size="md"
                  />
                  <span
                    title={counterpartyIsActive ? 'Active' : 'Inactive'}
                    className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-white ${
                      counterpartyIsActive ? 'bg-emerald-500' : 'bg-slate-300'
                    }`}
                  />
                </button>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span className="font-medium text-blue-700">{activeThread.badgeLabel}</span>
                    <span aria-hidden="true">·</span>
                    <span>{activeThread.counterpartyRoleLabel}</span>
                    <span aria-hidden="true">·</span>
                    <span
                      className={`inline-flex items-center gap-1.5 font-medium ${
                        counterpartyIsActive ? 'text-emerald-700' : 'text-slate-500'
                      }`}
                    >
                      <span
                        className={`w-2 h-2 rounded-full ${
                          counterpartyIsActive ? 'bg-emerald-500' : 'bg-slate-400'
                        }`}
                      />
                      {counterpartyIsActive ? 'Active' : 'Inactive'}
                    </span>
                  </div>
                  <h3 className="font-semibold text-slate-900 truncate">
                    <button
                      type="button"
                      onClick={() => onViewUserProfile?.(activeThread.counterpartyId)}
                      className="hover:text-blue-700 hover:underline transition-colors"
                    >
                      {activeThread.counterpartyName}
                    </button>{' '}
                    — {activeThread.title}
                  </h3>
                  <p className="text-xs text-slate-500 flex items-center gap-1 mt-0.5">
                    {activeThread.kind === 'conversation' &&
                    activeThread.conversation.contextType === 'trip' ? (
                      <Plane className="w-3.5 h-3.5 text-slate-400" />
                    ) : (
                      <Package className="w-3.5 h-3.5 text-slate-400" />
                    )}
                    <span>{activeThread.routeLabel}</span>
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowPostingsModal(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 bg-blue-50 border border-blue-200 hover:bg-blue-100 text-blue-700 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  <Briefcase className="w-3.5 h-3.5" />
                  <span>Active Postings ({activePostingsCount})</span>
                </button>

                {activeThread.kind === 'delivery' && (
                  <button
                    type="button"
                    onClick={() => onOpenDelivery(activeThread.delivery)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 bg-white border border-slate-300 hover:border-blue-700 hover:text-blue-700 text-slate-800 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Tracking &amp; Escrow
                  </button>
                )}
              </div>
            </div>

            {/* Messages Scroll Area */}
            <div className="flex-1 overflow-y-auto p-5 space-y-3 max-h-[440px]">
              {messages.length === 0 ? (
                <div className="py-12 text-center">
                  <p className="text-sm font-medium text-slate-700">No messages sent yet</p>
                  <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
                    Ask about luggage dimensions, pickup flexibility, fragile handling, or handoff
                    timing along {activeThread.routeLabel}.
                  </p>
                </div>
              ) : (
                messages.map((msg) => {
                  const mine = msg.authorId === currentUser.uid;
                  const isReadByOther =
                    mine &&
                    msg.createdAtMs > 0 &&
                    activeThread.counterpartyLastReadMs >= msg.createdAtMs;
                  const isLatestMine = mine && msg.id === lastMyMessageId;
                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}
                    >
                      <div className="flex items-center gap-2 text-[11px] text-slate-500 mb-1">
                        <span className="font-medium text-slate-700">{msg.authorName}</span>
                        <span className="font-mono tabular-nums">{msg.createdAtLabel}</span>
                      </div>
                      <div
                        className={`max-w-[82%] px-3.5 py-2.5 rounded-xl text-sm leading-relaxed ${
                          mine
                            ? 'bg-blue-700 text-white'
                            : 'bg-white border border-slate-200 text-slate-800'
                        }`}
                      >
                        {msg.text}
                      </div>
                      {mine && (
                        <div className="mt-1 flex items-center gap-1 text-[11px]">
                          {isReadByOther ? (
                            <span className="inline-flex items-center gap-1 text-blue-700 font-medium">
                              <CheckCheck className="w-3.5 h-3.5" />
                              {isLatestMine ? 'Read' : ''}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-slate-400">
                              <Check className="w-3.5 h-3.5" />
                              {isLatestMine ? 'Sent' : ''}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}

              {/* Live Typing Animation Bubble */}
              {isCounterpartyTyping && (
                <div className="flex flex-col items-start">
                  <div className="text-[11px] text-slate-500 mb-1 font-medium">
                    {activeThread.counterpartyName} is typing...
                  </div>
                  <div className="px-3.5 py-2.5 rounded-xl bg-white border border-slate-200 inline-flex items-center gap-1.5">
                    <span
                      className="w-2 h-2 rounded-full bg-slate-400 animate-bounce"
                      style={{ animationDelay: '0ms' }}
                    />
                    <span
                      className="w-2 h-2 rounded-full bg-slate-400 animate-bounce"
                      style={{ animationDelay: '150ms' }}
                    />
                    <span
                      className="w-2 h-2 rounded-full bg-slate-400 animate-bounce"
                      style={{ animationDelay: '300ms' }}
                    />
                  </div>
                </div>
              )}

              <div ref={chatEndRef} />
            </div>

            {emailQueuedNotice && (
              <div className="px-4 py-2 bg-blue-50 border-t border-blue-100 flex items-center justify-between gap-2 text-xs text-blue-800">
                <span className="inline-flex items-center gap-1.5">
                  <Mail className="w-3.5 h-3.5 shrink-0" />
                  {emailQueuedNotice}
                </span>
                <button
                  type="button"
                  onClick={() => setEmailQueuedNotice(null)}
                  className="text-blue-700 hover:underline shrink-0"
                >
                  Dismiss
                </button>
              </div>
            )}

            {/* Message Input Bar */}
            <form
              onSubmit={(e) => void handleSend(e)}
              className="p-4 bg-white border-t border-slate-200 flex items-center gap-2.5"
            >
              <input
                type="text"
                value={draft}
                onChange={(e) => handleDraftChange(e.target.value)}
                onBlur={() => {
                  if (activeThread && draft.trim()) {
                    lastTypingWriteMsRef.current = 0;
                    void updateThreadTypingStatus(
                      activeThread.kind,
                      activeThread.id,
                      activeThread.myRole,
                      false,
                    );
                  }
                }}
                placeholder={`Write a message to ${activeThread.counterpartyName}...`}
                className="flex-1 px-3.5 py-2 bg-slate-50 border border-slate-300 rounded-lg text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-700"
              />
              <button
                type="submit"
                disabled={!draft.trim() || sending}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <Send className="w-4 h-4" />
                {sending ? 'Sending...' : 'Send'}
              </button>
            </form>
          </>
        )}
      </div>

      {/* Counterparty Active & Available Postings Modal */}
      {showPostingsModal && activeThread && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowPostingsModal(false)}
        >
          <div
            className="bg-white border border-slate-200 rounded-2xl shadow-xl max-w-2xl w-full max-h-[85vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3 min-w-0">
                <Avatar
                  src={activeThread.counterpartyAvatar}
                  name={activeThread.counterpartyName}
                  size="sm"
                />
                <div className="min-w-0">
                  <h2 className="font-display text-base font-bold text-slate-900 truncate">
                    Active &amp; Available Postings by {activeThread.counterpartyName}
                  </h2>
                  <p className="text-xs text-slate-500">
                    Showing currently open travel routes and package requests.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowPostingsModal(false)}
                aria-label="Close active postings"
                className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              {activePostingsCount === 0 ? (
                <div className="py-10 text-center space-y-2">
                  <Briefcase className="w-8 h-8 text-slate-300 mx-auto" />
                  <p className="text-sm font-semibold text-slate-900">
                    No active postings available right now
                  </p>
                  <p className="text-xs text-slate-500 max-w-sm mx-auto">
                    {activeThread.counterpartyName} does not currently have any active travel routes
                    with remaining space or open package requests.
                  </p>
                </div>
              ) : (
                <>
                  {counterpartyActiveTrips.length > 0 && (
                    <div className="space-y-3">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                        <Plane className="w-3.5 h-3.5 text-blue-700" />
                        Active Travel Routes ({counterpartyActiveTrips.length})
                      </h3>
                      <div className="space-y-3">
                        {counterpartyActiveTrips.map((trip) => {
                          const isCurrent = activeThread.contextId === trip.id;
                          return (
                            <div
                              key={trip.id}
                              className={`p-4 rounded-xl border space-y-2 ${
                                isCurrent
                                  ? 'bg-blue-50/50 border-blue-300'
                                  : 'bg-white border-slate-200'
                              }`}
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex items-center gap-2">
                                  <span className="font-semibold text-sm text-slate-900">
                                    {trip.originCity} → {trip.destinationCity}
                                  </span>
                                  {isCurrent && (
                                    <span className="px-2 py-0.5 text-[10px] font-semibold rounded-full bg-blue-100 text-blue-800">
                                      This Chat
                                    </span>
                                  )}
                                </div>
                                <span className="font-mono text-sm font-semibold text-blue-700">
                                  {formatCurrency(trip.pricePerKgUsd)}/kg
                                </span>
                              </div>
                              <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
                                <span className="inline-flex items-center gap-1">
                                  <Calendar className="w-3.5 h-3.5 text-slate-400" />
                                  {trip.departureDate} · {trip.departureTime}
                                </span>
                                <span className="inline-flex items-center gap-1">
                                  <Weight className="w-3.5 h-3.5 text-slate-400" />
                                  {trip.availableSpaceKg} kg available
                                </span>
                                <span className="capitalize px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-medium">
                                  {trip.transportMode}
                                </span>
                              </div>
                              {trip.pickupArea && (
                                <p className="text-xs text-slate-500 flex items-center gap-1">
                                  <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                  <span>Pickup: {trip.pickupArea}</span>
                                </p>
                              )}
                              {trip.notes && (
                                <p className="text-xs text-slate-600 leading-relaxed pt-1 border-t border-slate-100">
                                  {trip.notes}
                                </p>
                              )}
                              <div className="pt-2 flex justify-end">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setShowPostingsModal(false);
                                    onOpenTripDetails(trip.id);
                                  }}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-300 hover:border-blue-700 hover:text-blue-700 text-slate-800 text-xs font-medium rounded-lg transition-colors"
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                  View Listing Details
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {counterpartyOpenPackages.length > 0 && (
                    <div className="space-y-3">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                        <Package className="w-3.5 h-3.5 text-blue-700" />
                        Open Package Requests ({counterpartyOpenPackages.length})
                      </h3>
                      <div className="space-y-3">
                        {counterpartyOpenPackages.map((pkg) => {
                          const isCurrent = activeThread.contextId === pkg.id;
                          return (
                            <div
                              key={pkg.id}
                              className={`p-4 rounded-xl border space-y-2 ${
                                isCurrent
                                  ? 'bg-blue-50/50 border-blue-300'
                                  : 'bg-white border-slate-200'
                              }`}
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex items-center gap-2 min-w-0">
                                  <span className="font-semibold text-sm text-slate-900 truncate">
                                    {pkg.title}
                                  </span>
                                  {isCurrent && (
                                    <span className="px-2 py-0.5 text-[10px] font-semibold rounded-full bg-blue-100 text-blue-800 shrink-0">
                                      This Chat
                                    </span>
                                  )}
                                </div>
                                <span className="font-mono text-sm font-semibold text-emerald-700 shrink-0">
                                  {formatCurrency(pkg.offeredFeeUsd)}
                                </span>
                              </div>
                              <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
                                <span>
                                  {pkg.originCity} → {pkg.destinationCity}
                                </span>
                                <span className="inline-flex items-center gap-1">
                                  <Weight className="w-3.5 h-3.5 text-slate-400" />
                                  {pkg.weightKg} kg
                                </span>
                                <span className="inline-flex items-center gap-1">
                                  <Calendar className="w-3.5 h-3.5 text-slate-400" />
                                  {pkg.preferredPickupDate}
                                </span>
                                <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-medium">
                                  {CATEGORY_LABELS[pkg.category]}
                                </span>
                              </div>
                              {pkg.notes && (
                                <p className="text-xs text-slate-600 leading-relaxed pt-1 border-t border-slate-100">
                                  {pkg.notes}
                                </p>
                              )}
                              <div className="pt-2 flex justify-end">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setShowPostingsModal(false);
                                    onOpenPackageDetails(pkg.id);
                                  }}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-300 hover:border-blue-700 hover:text-blue-700 text-slate-800 text-xs font-medium rounded-lg transition-colors"
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                  View Listing Details
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>

            <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex justify-end">
              <button
                type="button"
                onClick={() => setShowPostingsModal(false)}
                className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium rounded-lg"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* New Message Modal — start a conversation with anyone */}
      {showNewMessageModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="new-message-modal-title"
        >
          <div className="w-full max-w-lg bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden flex flex-col max-h-[82vh]">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <div>
                <h3
                  id="new-message-modal-title"
                  className="font-display text-base font-bold text-slate-900"
                >
                  Start a New Conversation
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Choose any CarryWay member to send a direct message
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowNewMessageModal(false);
                  setPeopleSearch('');
                }}
                aria-label="Close new message dialog"
                className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 border-b border-slate-200">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={peopleSearch}
                  onChange={(e) => setPeopleSearch(e.target.value)}
                  placeholder="Search members by name..."
                  autoFocus
                  className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-700"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
              {availablePeople.length === 0 ? (
                <div className="p-8 text-center">
                  <p className="text-sm font-medium text-slate-700">No matching members found</p>
                  <p className="text-xs text-slate-500 mt-1">
                    Try a different name or clear your search filter.
                  </p>
                </div>
              ) : (
                availablePeople.map((person) => (
                  <div
                    key={person.uid}
                    className="px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50 transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Avatar src={person.avatarUrl} name={person.displayName} size="md" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <p className="text-sm font-semibold text-slate-900 truncate">
                            {person.displayName}
                          </p>
                          {person.verificationStatus === 'verified' && (
                            <ShieldCheck className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                          )}
                        </div>
                        {person.bio && (
                          <p className="text-xs text-slate-500 truncate mt-0.5">{person.bio}</p>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={startingUid !== null}
                      onClick={() => void handleStartConversationWithUser(person)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      {startingUid === person.uid ? 'Opening...' : 'Message'}
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
