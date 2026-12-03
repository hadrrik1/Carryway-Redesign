import React, { useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertTriangle,
  Bell,
  Calendar,
  CheckCircle2,
  FileText,
  Lock,
  ShieldCheck,
  Star,
  Upload,
  X,
} from 'lucide-react';
import {
  submitIdentityVerification,
  updateUserProfileAndSettings,
} from '../services/carrywayService';
import {
  formatIsoDate,
  formatTimestamp,
  getTodayIsoDate,
  isIdDateExpired,
  PublicProfile,
  Review,
  UserPrivate,
} from '../types/models';
import {
  formatFileSize,
  ProcessedIdDocument,
  processIdDocumentFile,
} from '../utils/idDocumentUpload';
import { Avatar } from './Avatar';

interface ProfileSettingsViewProps {
  currentUser: User;
  publicProfile: PublicProfile;
  privateProfile: UserPrivate;
  reviews: Review[];
  isAdmin: boolean;
  isOwner?: boolean;
  idExpiredAlert?: boolean;
}

export function ProfileSettingsView({
  currentUser,
  publicProfile,
  privateProfile,
  reviews,
  isAdmin,
  isOwner = false,
  idExpiredAlert = false,
}: ProfileSettingsViewProps) {
  const hideIdVerification = isAdmin || isOwner;
  const todayIso = getTodayIsoDate();
  const idIsExpired =
    !hideIdVerification &&
    Boolean(publicProfile.idExpiryDate && isIdDateExpired(publicProfile.idExpiryDate));

  const [displayName, setDisplayName] = useState(publicProfile.displayName);
  const [homeCity, setHomeCity] = useState(publicProfile.homeCity);
  const [bio, setBio] = useState(publicProfile.bio);
  const [preferredRole, setPreferredRole] = useState<'sender' | 'traveler'>(
    publicProfile.preferredRole,
  );

  const [phone, setPhone] = useState(privateProfile.phone);
  const [address, setAddress] = useState(privateProfile.address);
  const [payoutMethod, setPayoutMethod] = useState(privateProfile.payoutMethod);
  const [notifyRouteMatches, setNotifyRouteMatches] = useState(privateProfile.notifyRouteMatches);
  const [notifyStatusUpdates, setNotifyStatusUpdates] = useState(
    privateProfile.notifyStatusUpdates,
  );
  const [notifyMessages, setNotifyMessages] = useState(privateProfile.notifyMessages);
  const [notifyEscrow, setNotifyEscrow] = useState(privateProfile.notifyEscrow);

  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  // Identity Verification form
  const [docType, setDocType] = useState<'passport' | 'drivers_license' | 'national_id'>(
    'passport',
  );
  const [docLast4, setDocLast4] = useState('');
  const [issuingCountry, setIssuingCountry] = useState('Canada');
  const [docExpiryDate, setDocExpiryDate] = useState('');
  const [uploadedDoc, setUploadedDoc] = useState<ProcessedIdDocument | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [verSubmittedNotice, setVerSubmittedNotice] = useState<string | null>(null);
  const [processingFile, setProcessingFile] = useState(false);
  const [selfieConfirmed, setSelfieConfirmed] = useState(true);
  const [submittingVer, setSubmittingVer] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setDisplayName(publicProfile.displayName);
    setHomeCity(publicProfile.homeCity);
    setBio(publicProfile.bio);
    setPreferredRole(publicProfile.preferredRole);
  }, [publicProfile]);

  useEffect(() => {
    setPhone(privateProfile.phone);
    setAddress(privateProfile.address);
    setPayoutMethod(privateProfile.payoutMethod);
    setNotifyRouteMatches(privateProfile.notifyRouteMatches);
    setNotifyStatusUpdates(privateProfile.notifyStatusUpdates);
    setNotifyMessages(privateProfile.notifyMessages);
    setNotifyEscrow(privateProfile.notifyEscrow);
  }, [privateProfile]);

  const myReviews = reviews.filter((r) => r.revieweeId === currentUser.uid);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setSavedNotice(null);
    try {
      await updateUserProfileAndSettings(
        currentUser.uid,
        {
          displayName,
          avatarUrl: publicProfile.avatarUrl,
          homeCity,
          bio,
          preferredRole,
        },
        {
          email: privateProfile.email || currentUser.email || '',
          phone,
          address,
          payoutMethod,
          notifyRouteMatches,
          notifyStatusUpdates,
          notifyMessages,
          notifyEscrow,
        },
      );
      setSavedNotice('Profile and notification preferences saved.');
    } finally {
      setSaving(false);
    }
  };

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadError(null);
    setProcessingFile(true);
    try {
      const processed = await processIdDocumentFile(file);
      setUploadedDoc(processed);
    } catch (err) {
      setUploadedDoc(null);
      setUploadError(
        err instanceof Error ? err.message : 'Unable to process the selected ID file.',
      );
    } finally {
      setProcessingFile(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleSubmitVerification = async (e: React.FormEvent) => {
    e.preventDefault();
    if (hideIdVerification || submittingVer) return;
    setUploadError(null);

    if (docLast4.trim().length !== 4) {
      setUploadError('Please enter the last 4 characters of your government ID.');
      return;
    }
    if (!docExpiryDate) {
      setUploadError('Please enter your ID expiry date.');
      return;
    }
    if (isIdDateExpired(docExpiryDate)) {
      setUploadError('This ID expiry date has already passed. Please upload a valid, unexpired ID.');
      return;
    }
    if (!uploadedDoc) {
      setUploadError('Please upload a picture or PDF of your ID (JPG, PNG, or PDF).');
      return;
    }

    setSubmittingVer(true);
    setSavedNotice(null);
    setVerSubmittedNotice(null);
    try {
      await submitIdentityVerification(currentUser, publicProfile, {
        documentType: docType,
        documentLast4: docLast4,
        issuingCountry,
        documentExpiryDate: docExpiryDate,
        documentFileName: uploadedDoc.fileName,
        documentMimeType: uploadedDoc.mimeType,
        documentDataUrl: uploadedDoc.dataUrl,
        selfieConfirmed,
      });
      setDocLast4('');
      setDocExpiryDate('');
      setUploadedDoc(null);
      const confirmationMsg =
        'Your verification document has been submitted and is pending approval.';
      setVerSubmittedNotice(confirmationMsg);
      setSavedNotice(confirmationMsg);
    } catch (err) {
      const rawMsg =
        err instanceof Error ? err.message : 'Unable to submit identity verification.';
      if (rawMsg.includes('Missing or insufficient permissions')) {
        setUploadError(
          'Firestore rejected this ID upload due to outdated security rules. Please publish the latest firestore.rules to your Firebase project (database: ai-studio-0b916da0-7f2d-4e2f-b6da-a54453ef5086) and try again.',
        );
      } else {
        setUploadError(rawMsg);
      }
    } finally {
      setSubmittingVer(false);
    }
  };

  return (
    <div className="space-y-8 max-w-4xl">
      <div>
        <p className="text-sm text-slate-600">
          {hideIdVerification
            ? 'Manage your public profile, private contact & payout details, and notification alerts.'
            : 'Manage your public courier/sender profile, private contact & payout details, notification alerts, and ID verification status.'}
        </p>
      </div>

      {!hideIdVerification && (idExpiredAlert || idIsExpired) && (
        <div className="p-4 bg-red-50 border border-red-200 rounded-xl flex items-start gap-3 text-sm text-red-900">
          <AlertTriangle className="w-5 h-5 text-red-700 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Your ID Verification Has Expired</p>
            <p className="text-xs text-red-800 mt-0.5">
              {publicProfile.idExpiryDate
                ? `Your government ID expired on ${formatIsoDate(publicProfile.idExpiryDate)}. `
                : 'Your previous government ID has expired. '}
              Your account has been set to unverified. Please upload a new valid ID (JPG, PNG, or
              PDF) below to restore verified status.
            </p>
          </div>
        </div>
      )}

      {savedNotice && (
        <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl flex items-center gap-2 text-sm text-emerald-900">
          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
          <span>{savedNotice}</span>
        </div>
      )}

      {/* Profile & Notification Settings Form */}
      <form
        onSubmit={(e) => void handleSaveSettings(e)}
        className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200"
      >
        {/* Public Profile Section */}
        <div className="p-6 space-y-5">
          <div className="flex items-center gap-4">
            <Avatar src={publicProfile.avatarUrl} name={displayName} size="lg" />
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                Public Marketplace Profile
              </h2>
              <p className="text-xs text-slate-500">
                Visible to other members when browsing routes or package listings. Contains zero
                private PII.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Display Name</label>
              <input
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Home City</label>
              <input
                type="text"
                value={homeCity}
                onChange={(e) => setHomeCity(e.target.value)}
                placeholder="e.g. Toronto"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Default Workspace Role
              </label>
              <select
                value={preferredRole}
                onChange={(e) => setPreferredRole(e.target.value as 'sender' | 'traveler')}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
              >
                <option value="sender">Sender (Ship Packages)</option>
                <option value="traveler">Traveler (Carry Packages)</option>
              </select>
              {hideIdVerification && (
                <p className="text-[11px] text-slate-500 mt-1">
                  Admin accounts automatically open the Admin Console by default on sign-in.
                </p>
              )}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Short Bio &amp; Frequent Corridors
            </label>
            <textarea
              rows={2}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
            />
          </div>
        </div>

        {/* Private Contact & Payout Section (Isolated PII) */}
        <div className="p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Lock className="w-4 h-4 text-blue-700" />
            <h2 className="font-display text-base font-bold text-slate-900">
              Private Contact &amp; Payout Account
            </h2>
          </div>
          <p className="text-xs text-slate-500">
            Stored in a private owner-only collection. Never exposed in public search results.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Account Email
              </label>
              <input
                type="email"
                disabled
                value={privateProfile.email || currentUser.email || ''}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Phone Number</label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Default Handoff Area / Address
              </label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Traveler Escrow Payout Method
              </label>
              <input
                type="text"
                value={payoutMethod}
                onChange={(e) => setPayoutMethod(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
              />
            </div>
          </div>
        </div>

        {/* Notification Preferences */}
        <div className="p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Bell className="w-4 h-4 text-blue-700" />
            <h2 className="font-display text-base font-bold text-slate-900">
              Notification Preferences
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm text-slate-700">
            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={notifyRouteMatches}
                onChange={(e) => setNotifyRouteMatches(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 text-blue-700"
              />
              <span>
                <span className="font-medium text-slate-900 block">Route Match Alerts</span>
                <span className="text-xs text-slate-500">
                  Notify when new packages or travelers match your cities
                </span>
              </span>
            </label>

            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={notifyStatusUpdates}
                onChange={(e) => setNotifyStatusUpdates(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 text-blue-700"
              />
              <span>
                <span className="font-medium text-slate-900 block">Live Parcel Checkpoints</span>
                <span className="text-xs text-slate-500">
                  Real-time alerts for pickup, transit, and arrival milestones
                </span>
              </span>
            </label>

            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={notifyMessages}
                onChange={(e) => setNotifyMessages(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 text-blue-700"
              />
              <span>
                <span className="font-medium text-slate-900 block">Direct Chat Messages</span>
                <span className="text-xs text-slate-500">
                  Alert when a sender or courier messages you
                </span>
              </span>
            </label>

            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={notifyEscrow}
                onChange={(e) => setNotifyEscrow(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 text-blue-700"
              />
              <span>
                <span className="font-medium text-slate-900 block">Escrow &amp; Payout Updates</span>
                <span className="text-xs text-slate-500">
                  Confirmations for deposits, automated releases, and refunds
                </span>
              </span>
            </label>
          </div>
        </div>

        <div className="px-6 py-4 bg-slate-50 flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2 bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-sm font-medium rounded-lg transition-colors"
          >
            {saving ? 'Saving...' : 'Save Changes'}
          </button>
        </div>
      </form>

      {/* Identity Verification Card (Hidden for Owner & Admin users) */}
      {!hideIdVerification && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-blue-700" />
              <div>
                <h2 className="font-display text-base font-bold text-slate-900">
                  Identity Verification System
                </h2>
                <p className="text-xs text-slate-500">
                  Upload a valid government ID (JPG, PNG, or PDF) with its expiry date for admin
                  review. Accounts automatically become unverified once the ID expires.
                </p>
              </div>
            </div>

            <div className="text-right">
              <span
                className={`text-sm font-semibold capitalize block ${
                  publicProfile.verificationStatus === 'verified'
                    ? 'text-emerald-700'
                    : publicProfile.verificationStatus === 'pending'
                      ? 'text-amber-700'
                      : publicProfile.verificationStatus === 'rejected'
                        ? 'text-red-700'
                        : 'text-slate-600'
                }`}
              >
                Status: {publicProfile.verificationStatus}
              </span>
              {publicProfile.idExpiryDate && (
                <span
                  className={`text-xs font-mono flex items-center justify-end gap-1 mt-0.5 ${
                    idIsExpired ? 'text-red-700 font-semibold' : 'text-slate-500'
                  }`}
                >
                  <Calendar className="w-3 h-3" />
                  {idIsExpired
                    ? `Expired ${formatIsoDate(publicProfile.idExpiryDate)}`
                    : `Valid until ${formatIsoDate(publicProfile.idExpiryDate)}`}
                </span>
              )}
            </div>
          </div>

          {verSubmittedNotice && (
            <div
              role="status"
              className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl text-sm text-emerald-900 flex items-start gap-2.5"
            >
              <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">Document Submitted — Pending Approval</p>
                <p className="text-xs text-emerald-800 mt-0.5">{verSubmittedNotice}</p>
              </div>
            </div>
          )}

          {!verSubmittedNotice && publicProfile.verificationStatus === 'pending' && (
            <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <span>
                Your verification document has been submitted and is currently pending admin
                approval.
              </span>
            </div>
          )}

          {uploadError && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
              <span className="min-w-0 break-words">{uploadError}</span>
            </div>
          )}

          <form
            onSubmit={(e) => void handleSubmitVerification(e)}
            className="space-y-4 pt-4 border-t border-slate-200"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Document Type
                </label>
                <select
                  value={docType}
                  onChange={(e) =>
                    setDocType(e.target.value as 'passport' | 'drivers_license' | 'national_id')
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
                >
                  <option value="passport">Passport</option>
                  <option value="drivers_license">Driver’s License</option>
                  <option value="national_id">National ID</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Last 4 ID Characters
                </label>
                <input
                  type="text"
                  required
                  maxLength={4}
                  minLength={4}
                  value={docLast4}
                  onChange={(e) =>
                    setDocLast4(e.target.value.replace(/[^a-zA-Z0-9]/g, '').toUpperCase())
                  }
                  placeholder="e.g. 4921"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Issuing Country
                </label>
                <input
                  type="text"
                  required
                  value={issuingCountry}
                  onChange={(e) => setIssuingCountry(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  ID Expiry Date
                </label>
                <input
                  type="date"
                  required
                  min={todayIso}
                  value={docExpiryDate}
                  onChange={(e) => setDocExpiryDate(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
                />
              </div>
            </div>

            {/* ID Document Upload (JPG, PNG, or PDF) */}
            <div className="space-y-2">
              <label className="block text-xs font-medium text-slate-700">
                Upload Government ID Document (JPG, PNG, or PDF)
              </label>

              {!uploadedDoc ? (
                <label className="flex flex-col items-center justify-center gap-1.5 px-4 py-6 border-2 border-dashed border-slate-300 hover:border-blue-600 hover:bg-blue-50/40 rounded-xl cursor-pointer transition-colors text-center">
                  <Upload className="w-5 h-5 text-slate-500" />
                  <span className="text-sm font-medium text-slate-800">
                    {processingFile
                      ? 'Processing ID document...'
                      : 'Click to upload picture or PDF of your ID'}
                  </span>
                  <span className="text-xs text-slate-500">
                    Accepted formats: JPG, PNG, PDF (PDF up to 650 KB; images auto-optimized)
                  </span>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf"
                    onChange={(e) => void handleFileSelected(e)}
                    className="sr-only"
                  />
                </label>
              ) : (
                <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3 min-w-0">
                    {uploadedDoc.mimeType === 'application/pdf' ? (
                      <div className="w-12 h-12 rounded-lg bg-red-50 border border-red-200 flex items-center justify-center shrink-0">
                        <FileText className="w-6 h-6 text-red-700" />
                      </div>
                    ) : (
                      <img
                        src={uploadedDoc.dataUrl}
                        alt="Uploaded ID preview"
                        className="w-16 h-12 object-cover rounded-lg border border-slate-200 bg-white shrink-0"
                      />
                    )}
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 truncate">
                        {uploadedDoc.fileName}
                      </p>
                      <p className="text-xs text-slate-500">
                        {uploadedDoc.mimeType === 'application/pdf'
                          ? 'PDF Document'
                          : uploadedDoc.mimeType === 'image/png'
                            ? 'PNG Image'
                            : 'JPG Image'}{' '}
                        · {formatFileSize(uploadedDoc.sizeBytes)}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setUploadedDoc(null);
                      setUploadError(null);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-red-700 hover:bg-red-50 rounded-lg transition-colors shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                    Remove
                  </button>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
              <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={selfieConfirmed}
                  onChange={(e) => setSelfieConfirmed(e.target.checked)}
                  className="rounded border-slate-300 text-blue-700"
                />
                I confirm my live liveness selfie matches this government-issued ID.
              </label>

              <button
                type="submit"
                disabled={
                  submittingVer ||
                  processingFile ||
                  docLast4.length !== 4 ||
                  !docExpiryDate ||
                  !uploadedDoc
                }
                className="px-4 py-2 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-sm font-medium rounded-lg transition-colors whitespace-nowrap"
              >
                {submittingVer ? 'Submitting...' : 'Submit for Admin Review'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Reviews Received */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <h2 className="font-display text-base font-bold text-slate-900">
          Ratings &amp; Reviews Received ({myReviews.length})
        </h2>
        {myReviews.length === 0 ? (
          <p className="text-sm text-slate-500">
            Completed deliveries with mutual reviews will appear here.
          </p>
        ) : (
          <div className="divide-y divide-slate-200">
            {myReviews.map((rev) => (
              <div key={rev.id} className="py-4 first:pt-0 last:pb-0">
                <div className="flex items-center justify-between gap-2 text-xs text-slate-500 mb-1">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-slate-900">{rev.reviewerName}</span>
                    <span aria-hidden="true">·</span>
                    <span className="capitalize">As {rev.roleReviewed}</span>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-0.5 font-mono text-slate-800">
                      <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
                      {rev.rating}.0
                    </span>
                  </div>
                  <span className="font-mono tabular-nums">{formatTimestamp(rev.createdAt)}</span>
                </div>
                <p className="text-sm text-slate-700">{rev.comment}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
