import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, db } from '../firebase';
import {
  EmailNotificationType,
  formatIsoDate,
  generateSafeId,
  LIMITS,
  sanitizeStr,
  timestampToMillis,
  UserPresence,
} from '../types/models';

export const MESSAGE_IDLE_EMAIL_THRESHOLD_MS = 5 * 60 * 1000; // 5 minutes

export function isPresenceActive(
  presence: UserPresence | null | undefined,
  nowMs = Date.now(),
  idleThresholdMs = MESSAGE_IDLE_EMAIL_THRESHOLD_MS,
): boolean {
  if (!presence || !presence.isOnline) return false;
  const lastActiveMs = timestampToMillis(presence.lastActiveAt || presence.updatedAt);
  if (!lastActiveMs) return false;
  return nowMs - lastActiveMs < idleThresholdMs;
}

export function getAppBaseUrl(): string {
  const configured = (import.meta.env?.VITE_APP_URL as string | undefined)?.trim();
  if (configured) {
    return configured.replace(/\/+$/, '');
  }
  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin.replace(/\/+$/, '');
  }
  return 'https://carryway.app';
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Updates the signed-in user's online/activity presence record in Firestore.
 * Call with isOnline=true on login and active heartbeats, and isOnline=false on logout/timeout/tab-close.
 */
export async function updateUserPresence(uid: string, isOnline: boolean): Promise<void> {
  if (!uid) return;
  try {
    await setDoc(doc(db, 'userPresence', uid), {
      uid,
      isOnline,
      lastActiveAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Non-fatal presence update failure (e.g., offline or signing out)
  }
}

/**
 * Returns true if the recipient is not logged in or has been idle for >= 5 minutes.
 */
export async function isRecipientOfflineOrIdle(
  recipientId: string,
  idleThresholdMs = MESSAGE_IDLE_EMAIL_THRESHOLD_MS,
): Promise<boolean> {
  if (!recipientId) return false;
  // Skip seeded/test dummy accounts that have no real Firebase Auth mailbox
  if (
    recipientId.startsWith('sample_') ||
    recipientId.startsWith('test_') ||
    recipientId.startsWith('dummy_')
  ) {
    return false;
  }

  try {
    const snap = await getDoc(doc(db, 'userPresence', recipientId));
    if (!snap.exists()) {
      return true; // Never seen online -> not logged in
    }
    const presence = snap.data() as UserPresence;
    return !isPresenceActive(presence, Date.now(), idleThresholdMs);
  } catch {
    // If presence cannot be read, err on the side of notifying
    return true;
  }
}

interface DispatchEmailParams {
  recipientId: string;
  recipientEmail?: string;
  actorId: string;
  emailType: EmailNotificationType;
  actionUrl: string;
  subject: string;
  text: string;
  html: string;
}

export interface EmailDispatchResult {
  queuedInFirestore: boolean;
  sentViaWebhook: boolean;
  sentViaEmailJs: boolean;
}

/**
 * Transactional email delivery is disabled while on the Firebase Starter Tier so documents
 * do not accumulate in Firestore `/mail`. Set `VITE_ENABLE_EMAIL_DELIVERY=true` (or flip
 * this constant to `true`) once upgraded to the Firebase Blaze plan.
 */
export const EMAIL_DELIVERY_ENABLED =
  String(import.meta.env?.VITE_ENABLE_EMAIL_DELIVERY || '').toLowerCase() === 'true';

/**
 * Queues an email document in Firestore `/mail` (compatible with Firebase's official
 * "Trigger Email from Firestore" extension and the bundled Cloud Function), and also
 * forwards to `VITE_EMAIL_WEBHOOK_URL` or EmailJS if configured.
 */
export async function dispatchEmailNotification(
  params: DispatchEmailParams,
): Promise<EmailDispatchResult> {
  const result: EmailDispatchResult = {
    queuedInFirestore: false,
    sentViaWebhook: false,
    sentViaEmailJs: false,
  };
  if (!EMAIL_DELIVERY_ENABLED) {
    return result;
  }
  const mailId = generateSafeId('mail');
  const cleanEmail = params.recipientEmail?.trim();
  const payload: Record<string, unknown> = {
    toUids: [params.recipientId],
    ...(cleanEmail ? { to: [sanitizeStr(cleanEmail, 160)] } : {}),
    recipientId: params.recipientId,
    actorId: params.actorId,
    emailType: params.emailType,
    actionUrl: sanitizeStr(params.actionUrl, LIMITS.actionUrl),
    message: {
      subject: sanitizeStr(params.subject, LIMITS.emailSubject),
      text: sanitizeStr(params.text, LIMITS.emailText),
      html: sanitizeStr(params.html, LIMITS.emailHtml),
    },
    createdAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'mail', mailId), payload);
    result.queuedInFirestore = true;
  } catch (err) {
    console.warn('Unable to queue email notification in /mail:', err);
  }

  const webhookUrl = (import.meta.env?.VITE_EMAIL_WEBHOOK_URL as string | undefined)?.trim();
  if (webhookUrl) {
    try {
      const idToken = await auth.currentUser?.getIdToken().catch(() => undefined);
      const res = await fetch(webhookUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
        },
        body: JSON.stringify({
          mailId,
          recipientId: params.recipientId,
          to: cleanEmail || undefined,
          emailType: params.emailType,
          actionUrl: params.actionUrl,
          subject: params.subject,
          text: params.text,
          html: params.html,
        }),
      });
      result.sentViaWebhook = res.ok;
    } catch (err) {
      console.warn('Email webhook request failed:', err);
    }
  }

  const emailJsService = (import.meta.env?.VITE_EMAILJS_SERVICE_ID as string | undefined)?.trim();
  const emailJsTemplate = (import.meta.env?.VITE_EMAILJS_TEMPLATE_ID as string | undefined)?.trim();
  const emailJsKey = (import.meta.env?.VITE_EMAILJS_PUBLIC_KEY as string | undefined)?.trim();
  if (emailJsService && emailJsTemplate && emailJsKey && cleanEmail) {
    try {
      const res = await fetch('https://api.emailjs.com/api/v1.0/email/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          service_id: emailJsService,
          template_id: emailJsTemplate,
          user_id: emailJsKey,
          template_params: {
            to_email: cleanEmail,
            subject: params.subject,
            message: params.text,
            action_url: params.actionUrl,
          },
        }),
      });
      result.sentViaEmailJs = res.ok;
    } catch (err) {
      console.warn('EmailJS request failed:', err);
    }
  }

  return result;
}

export async function queueExpiredIdEmail(input: {
  recipientId: string;
  recipientEmail?: string;
  recipientName: string;
  expiryDate: string;
  actorId: string;
}): Promise<void> {
  if (!EMAIL_DELIVERY_ENABLED) {
    return;
  }
  const loginUrl = `${getAppBaseUrl()}/?view=profile&reason=id_expired`;
  const formattedDate = formatIsoDate(input.expiryDate) || input.expiryDate;
  const safeName = escapeHtml(input.recipientName || 'CarryWay Member');
  const safeDate = escapeHtml(formattedDate);
  const safeUrl = escapeHtml(loginUrl);

  const subject = 'Action Required: Your CarryWay ID Verification Has Expired';
  const text = [
    `Hi ${input.recipientName || 'CarryWay Member'},`,
    '',
    `Your government ID on file expired on ${formattedDate}. As a result, your CarryWay account has been marked as unverified.`,
    '',
    'Please log in to CarryWay and upload a new valid government ID (JPG, PNG, or PDF) to restore your verified status:',
    loginUrl,
    '',
    '— The CarryWay Team',
  ].join('\n');

  const html = `
<div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; color: #0f172a; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 12px;">
  <h2 style="margin: 0 0 12px; font-size: 20px; color: #0f172a;">Your CarryWay ID Has Expired</h2>
  <p style="margin: 0 0 12px; font-size: 14px; line-height: 1.6; color: #334155;">Hi ${safeName},</p>
  <p style="margin: 0 0 16px; font-size: 14px; line-height: 1.6; color: #334155;">
    Your current government ID expired on <strong>${safeDate}</strong>. Your account status has been changed to <strong>unverified</strong> until a new valid ID is uploaded and approved.
  </p>
  <p style="margin: 0 0 20px; font-size: 14px; line-height: 1.6; color: #334155;">
    Please log in to your account and upload a new ID (JPG, PNG, or PDF) in the Profile &amp; Verification section.
  </p>
  <div style="margin: 24px 0;">
    <a href="${safeUrl}" style="display: inline-block; padding: 12px 22px; background-color: #1d4ed8; color: #ffffff; text-decoration: none; font-weight: 600; font-size: 14px; border-radius: 8px;">
      Log In to Upload New ID
    </a>
  </div>
  <p style="margin: 16px 0 0; font-size: 12px; color: #64748b;">
    If the button does not work, copy and paste this link into your browser:<br />
    <a href="${safeUrl}" style="color: #1d4ed8;">${safeUrl}</a>
  </p>
</div>`.trim();

  await dispatchEmailNotification({
    recipientId: input.recipientId,
    recipientEmail: input.recipientEmail,
    actorId: input.actorId,
    emailType: 'id_expired',
    actionUrl: loginUrl,
    subject,
    text,
    html,
  });
}

export async function maybeQueueNewMessageEmail(input: {
  senderId: string;
  senderName: string;
  recipientId: string;
  messagePreview: string;
  threadKey: string;
  contextLabel?: string;
}): Promise<boolean> {
  if (!EMAIL_DELIVERY_ENABLED) {
    return false;
  }
  if (!input.recipientId || input.recipientId === input.senderId) {
    return false;
  }

  const shouldEmail = await isRecipientOfflineOrIdle(input.recipientId);
  if (!shouldEmail) {
    return false;
  }

  const messageUrl = `${getAppBaseUrl()}/?view=messages&thread=${encodeURIComponent(input.threadKey)}`;
  const cleanSender = sanitizeStr(input.senderName || 'A CarryWay member', LIMITS.displayName);
  const cleanPreview = sanitizeStr(input.messagePreview, 240);
  const cleanContext = input.contextLabel ? sanitizeStr(input.contextLabel, 140) : '';

  const safeSender = escapeHtml(cleanSender);
  const safePreview = escapeHtml(cleanPreview);
  const safeContext = escapeHtml(cleanContext);
  const safeUrl = escapeHtml(messageUrl);

  const subject = `New message from ${cleanSender} on CarryWay`;
  const text = [
    `You have a new message from ${cleanSender} on CarryWay.`,
    cleanContext ? `Regarding: ${cleanContext}` : '',
    '',
    `"${cleanPreview}"`,
    '',
    'View and reply to this message:',
    messageUrl,
  ]
    .filter(Boolean)
    .join('\n');

  const html = `
<div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; color: #0f172a; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 12px;">
  <h2 style="margin: 0 0 12px; font-size: 20px; color: #0f172a;">New message from ${safeSender}</h2>
  ${safeContext ? `<p style="margin: 0 0 12px; font-size: 13px; color: #64748b;">Regarding: <strong style="color: #334155;">${safeContext}</strong></p>` : ''}
  <blockquote style="margin: 0 0 20px; padding: 12px 16px; background: #f8fafc; border-left: 3px solid #1d4ed8; border-radius: 6px; font-size: 14px; color: #1e293b; line-height: 1.5;">
    ${safePreview}
  </blockquote>
  <div style="margin: 24px 0;">
    <a href="${safeUrl}" style="display: inline-block; padding: 12px 22px; background-color: #1d4ed8; color: #ffffff; text-decoration: none; font-weight: 600; font-size: 14px; border-radius: 8px;">
      View Message
    </a>
  </div>
  <p style="margin: 16px 0 0; font-size: 12px; color: #64748b;">
    Or open this link in your browser:<br />
    <a href="${safeUrl}" style="color: #1d4ed8;">${safeUrl}</a>
  </p>
</div>`.trim();

  await dispatchEmailNotification({
    recipientId: input.recipientId,
    actorId: input.senderId,
    emailType: 'new_message',
    actionUrl: messageUrl,
    subject,
    text,
    html,
  });

  return true;
}
