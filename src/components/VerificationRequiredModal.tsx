import { ShieldAlert, X } from 'lucide-react';
import { VerificationStatus } from '../types/models';

interface VerificationRequiredModalProps {
  isOpen: boolean;
  actionLabel: string;
  verificationStatus: VerificationStatus;
  onClose: () => void;
  onGoToVerification: () => void;
}

export function VerificationRequiredModal({
  isOpen,
  actionLabel,
  verificationStatus,
  onClose,
  onGoToVerification,
}: VerificationRequiredModalProps) {
  if (!isOpen) return null;

  const bodyText =
    verificationStatus === 'pending'
      ? `Your government ID verification is currently pending review. You cannot ${actionLabel} until an admin verifies your account. You can still message anyone in the meantime.`
      : verificationStatus === 'rejected'
        ? `Your previous identity verification was rejected. Please upload a valid government ID in Profile & Settings to verify your account before you can ${actionLabel}.`
        : `Your account is not verified yet. Please verify your account by uploading a government ID in Profile & Settings before you can ${actionLabel}.`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-xs p-4"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="verification-required-title"
    >
      <div className="w-full max-w-md bg-white border border-red-200 rounded-xl shadow-xl overflow-hidden">
        <div className="px-6 py-4 bg-red-50 border-b border-red-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <ShieldAlert className="w-5 h-5 text-red-700 shrink-0" />
            <h3
              id="verification-required-title"
              className="font-display text-base font-bold text-red-950"
            >
              Account Verification Required
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close verification notice"
            className="p-1 text-red-700/70 hover:text-red-900 rounded-lg transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          <p className="text-sm text-slate-700 leading-relaxed">{bodyText}</p>
          <p className="text-xs text-slate-500">
            Note: Unverified accounts can still browse listings and start message conversations with
            anyone on CarryWay.
          </p>
        </div>

        <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-white border border-slate-300 hover:border-slate-400 text-slate-700 text-sm font-medium rounded-lg transition-colors"
          >
            Dismiss
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              onGoToVerification();
            }}
            className="px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white text-sm font-medium rounded-lg transition-colors"
          >
            Verify Account
          </button>
        </div>
      </div>
    </div>
  );
}
