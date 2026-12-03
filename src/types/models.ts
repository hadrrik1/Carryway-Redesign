import type { Timestamp } from 'firebase/firestore';

export type WorkspaceRole = 'sender' | 'traveler' | 'admin';

export type VerificationStatus = 'unverified' | 'pending' | 'verified' | 'rejected';

export type TransportMode = 'flight' | 'train' | 'drive';

export type PackageCategory =
  | 'documents'
  | 'clothing'
  | 'family_care'
  | 'electronics'
  | 'gifts'
  | 'other';

export type EscrowStatus =
  | 'pending_funding'
  | 'funded_in_escrow'
  | 'released'
  | 'refunded'
  | 'disputed';

export type DeliveryStatus =
  | 'requested'
  | 'accepted'
  | 'rejected'
  | 'picked_up'
  | 'in_transit'
  | 'arrived'
  | 'delivered'
  | 'completed'
  | 'cancelled'
  | 'disputed';

export type NotificationType =
  | 'route_match'
  | 'booking_request'
  | 'status_update'
  | 'escrow_release'
  | 'message'
  | 'verification';

export type VerificationDocumentMimeType = 'image/jpeg' | 'image/png' | 'application/pdf';

export interface PublicProfile {
  uid: string;
  displayName: string;
  avatarUrl: string;
  homeCity: string;
  bio: string;
  verificationStatus: VerificationStatus;
  idExpiryDate?: string;
  ratingAvg: number;
  reviewCount: number;
  completedDeliveries: number;
  preferredRole: 'sender' | 'traveler';
  isPublic: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface UserPrivate {
  uid: string;
  email: string;
  phone: string;
  address: string;
  payoutMethod: string;
  notifyRouteMatches: boolean;
  notifyStatusUpdates: boolean;
  notifyMessages: boolean;
  notifyEscrow: boolean;
  idExpiryNotifiedFor?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface VerificationRequest {
  id: string;
  userId: string;
  userName: string;
  documentType: 'passport' | 'drivers_license' | 'national_id';
  documentLast4: string;
  issuingCountry: string;
  documentExpiryDate?: string;
  documentFileName?: string;
  documentMimeType?: VerificationDocumentMimeType;
  documentDataUrl?: string;
  selfieConfirmed: boolean;
  status: 'pending' | 'approved' | 'rejected';
  adminNote: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface UserPresence {
  uid: string;
  isOnline: boolean;
  lastActiveAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type EmailNotificationType = 'new_message' | 'id_expired';

export interface EmailQueueItem {
  id: string;
  toUids: string[];
  to?: string[];
  recipientId: string;
  actorId: string;
  emailType: EmailNotificationType;
  actionUrl: string;
  message: {
    subject: string;
    text: string;
    html: string;
  };
  createdAt?: Timestamp;
}

export interface TravelTrip {
  id: string;
  travelerId: string;
  travelerName: string;
  travelerAvatar: string;
  travelerVerified: boolean;
  travelerRating: number;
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
  status: 'active' | 'full' | 'completed' | 'cancelled';
  visibility: 'public' | 'private';
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface PackageListing {
  id: string;
  senderId: string;
  senderName: string;
  senderAvatar: string;
  senderVerified: boolean;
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
  status: 'open' | 'matched' | 'cancelled';
  visibility: 'public' | 'private';
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Delivery {
  id: string;
  senderId: string;
  travelerId: string;
  senderName: string;
  travelerName: string;
  senderAvatar: string;
  travelerAvatar: string;
  tripId: string;
  packageId: string;
  packageTitle: string;
  originCity: string;
  destinationCity: string;
  weightKg: number;
  pickupWindow: string;
  etaLabel: string;
  amountUsd: number;
  platformFeeUsd: number;
  travelerPayoutUsd: number;
  escrowStatus: EscrowStatus;
  escrowReference: string;
  status: DeliveryStatus;
  currentLocation: string;
  progressPercent: number;
  lastCheckpointNote: string;
  senderReviewed: boolean;
  travelerReviewed: boolean;
  senderLastReadAt?: Timestamp | null;
  travelerLastReadAt?: Timestamp | null;
  senderTypingAt?: Timestamp | null;
  travelerTypingAt?: Timestamp | null;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface ChatMessage {
  id: string;
  authorId: string;
  authorName: string;
  deliverySenderId: string;
  deliveryTravelerId: string;
  text: string;
  createdAt?: Timestamp;
}

export interface TrackingCheckpoint {
  id: string;
  actorId: string;
  deliverySenderId: string;
  deliveryTravelerId: string;
  status: DeliveryStatus;
  location: string;
  note: string;
  createdAt?: Timestamp;
}

export interface Review {
  id: string;
  deliveryId: string;
  reviewerId: string;
  reviewerName: string;
  revieweeId: string;
  revieweeName: string;
  roleReviewed: 'traveler' | 'sender';
  rating: number;
  comment: string;
  visibility: 'public';
  createdAt?: Timestamp;
}

export interface AppNotification {
  id: string;
  recipientId: string;
  actorId: string;
  title: string;
  body: string;
  type: NotificationType;
  relatedId: string;
  read: boolean;
  createdAt?: Timestamp;
}

export type ConversationContextType = 'trip' | 'package' | 'general';

export interface DirectConversation {
  id: string;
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
  lastMessageText: string;
  lastMessageSenderId: string;
  senderLastReadAt?: Timestamp | null;
  travelerLastReadAt?: Timestamp | null;
  senderTypingAt?: Timestamp | null;
  travelerTypingAt?: Timestamp | null;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface DirectMessage {
  id: string;
  authorId: string;
  authorName: string;
  conversationSenderId: string;
  conversationTravelerId: string;
  text: string;
  createdAt?: Timestamp;
}

export const GENERATED_ASSETS = {
  heroTransit: '/src/assets/images/hero_transit_courier_1795998909372.jpg',
  avatarJohn: '/src/assets/images/avatar_traveler_john_1795998908875.jpg',
  avatarSarah: '/src/assets/images/avatar_sender_sarah_1795998909655.jpg',
  avatarPriya: '/src/assets/images/avatar_traveler_priya_1795998910517.jpg',
  avatarMarcus: '/src/assets/images/avatar_traveler_marcus_1795998910635.jpg',
} as const;

export const BOOTSTRAPPED_ADMIN_EMAIL = 'hardikjoshi2512@gmail.com';

// Blueprint-synchronized volumetric limits
export const LIMITS = {
  displayName: 80,
  city: 80,
  bio: 300,
  avatarUrl: 500,
  notes: 400,
  title: 120,
  dimensions: 60,
  pickupArea: 120,
  location: 120,
  checkpointNote: 240,
  chatText: 1000,
  reviewComment: 500,
  adminNote: 250,
  phone: 40,
  address: 200,
  payoutMethod: 120,
  notifTitle: 120,
  notifBody: 300,
  contextTitle: 140,
  routeLabel: 120,
  lastMessageText: 300,
  documentFileName: 160,
  documentDataUrl: 920000,
  emailSubject: 160,
  emailText: 2000,
  emailHtml: 8000,
  actionUrl: 500,
} as const;

export function getTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function isValidIsoDate(val?: string | null): boolean {
  if (!val || typeof val !== 'string') return false;
  return /^\d{4}-\d{2}-\d{2}$/.test(val.trim());
}

/**
 * Returns true when an ID expiry date (YYYY-MM-DD) has strictly passed (expiryDate < today).
 */
export function isIdDateExpired(expiryDate?: string | null): boolean {
  if (!isValidIsoDate(expiryDate)) return false;
  return expiryDate!.trim() < getTodayIsoDate();
}

export function formatIsoDate(dateStr?: string | null): string {
  if (!isValidIsoDate(dateStr)) return '';
  const [y, m, d] = dateStr!.trim().split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  return new Intl.DateTimeFormat('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(dt);
}

export function sanitizeStr(val: string, maxLen: number): string {
  return val.trim().slice(0, maxLen);
}

export function generateSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  const ts = Date.now().toString(36);
  return `${prefix}_${ts}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

export function formatCurrency(amount: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

export function timestampToMillis(ts?: Timestamp | null): number {
  if (!ts) return 0;
  try {
    return typeof ts.toMillis === 'function' ? ts.toMillis() : 0;
  } catch {
    return 0;
  }
}

export function formatTimestamp(ts?: Timestamp | null): string {
  const ms = timestampToMillis(ts);
  if (!ms) return 'Just now';
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(ms));
}

export const DELIVERY_STATUS_LABELS: Record<DeliveryStatus, string> = {
  requested: 'Awaiting Traveler',
  accepted: 'Confirmed',
  rejected: 'Declined',
  picked_up: 'Picked Up',
  in_transit: 'In Transit',
  arrived: 'Arrived at Destination',
  delivered: 'Delivered (Awaiting Confirmation)',
  completed: 'Completed',
  cancelled: 'Cancelled',
  disputed: 'Disputed (Admin Review)',
};

export const ESCROW_STATUS_LABELS: Record<EscrowStatus, string> = {
  pending_funding: 'Pending Escrow Funding',
  funded_in_escrow: 'Held in Escrow',
  released: 'Released to Traveler',
  refunded: 'Refunded to Sender',
  disputed: 'Frozen in Dispute',
};

export const CATEGORY_LABELS: Record<PackageCategory, string> = {
  family_care: 'Family Care Package',
  documents: 'Documents',
  clothing: 'Clothing & Apparel',
  electronics: 'Small Electronics',
  gifts: 'Gifts & Keepsakes',
  other: 'General Parcel',
};
