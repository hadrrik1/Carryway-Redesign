import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { onDocumentCreated } from 'firebase-functions/v2/firestore';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import nodemailer from 'nodemailer';

const DATABASE_ID =
  process.env.FIRESTORE_DATABASE_ID || 'ai-studio-0b916da0-7f2d-4e2f-b6da-a54453ef5086';
const APP_URL = (process.env.APP_URL || 'https://carryway.app').replace(/\/+$/, '');

initializeApp();
const db = getFirestore(DATABASE_ID);
const auth = getAuth();

function getTodayIsoDate(): string {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  const d = String(now.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function createTransporter() {
  const host = process.env.SMTP_HOST;
  const port = Number(process.env.SMTP_PORT || 587);
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  if (!host || !user || !pass) {
    return null;
  }
  return nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass },
  });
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
 * Delivers queued email documents written to `/mail/{mailId}`.
 * Resolves `toUids` safely on the server without exposing recipient emails to senders.
 */
export const deliverQueuedMail = onDocumentCreated(
  {
    document: 'mail/{mailId}',
    database: DATABASE_ID,
  },
  async (event) => {
    const snap = event.data;
    if (!snap) return;
    const data = snap.data() as {
      to?: string[];
      toUids?: string[];
      recipientId?: string;
      emailType?: 'new_message' | 'id_expired';
      message?: { subject?: string; text?: string; html?: string };
    };

    const recipientUid = data.recipientId || data.toUids?.[0];
    let recipients: string[] = Array.isArray(data.to) ? data.to.filter(Boolean) : [];

    // Respect user's message notification preference if configured
    if (recipientUid) {
      const privSnap = await db.doc(`userPrivate/${recipientUid}`).get();
      if (privSnap.exists) {
        const priv = privSnap.data() as { email?: string; notifyMessages?: boolean };
        if (data.emailType === 'new_message' && priv.notifyMessages === false) {
          await snap.ref.update({
            delivery: {
              state: 'SKIPPED',
              info: 'Recipient disabled message notifications.',
              endTime: FieldValue.serverTimestamp(),
            },
          });
          return;
        }
        if (recipients.length === 0 && priv.email) {
          recipients = [priv.email];
        }
      }

      if (recipients.length === 0) {
        try {
          const userRecord = await auth.getUser(recipientUid);
          if (userRecord.email) {
            recipients = [userRecord.email];
          }
        } catch {
          // User not found in Firebase Auth
        }
      }
    }

    if (recipients.length === 0) {
      await snap.ref.update({
        delivery: {
          state: 'ERROR',
          error: 'No recipient email could be resolved.',
          endTime: FieldValue.serverTimestamp(),
        },
      });
      return;
    }

    const transporter = createTransporter();
    if (!transporter) {
      await snap.ref.update({
        delivery: {
          state: 'PENDING_SMTP_CONFIG',
          error: 'Configure SMTP_HOST, SMTP_USER, SMTP_PASS, and MAIL_FROM env vars.',
          endTime: FieldValue.serverTimestamp(),
        },
      });
      return;
    }

    try {
      await transporter.sendMail({
        from: process.env.MAIL_FROM || process.env.SMTP_USER,
        to: recipients.join(', '),
        subject: data.message?.subject || 'CarryWay Notification',
        text: data.message?.text || '',
        html: data.message?.html || '',
      });

      await snap.ref.update({
        delivery: {
          state: 'SUCCESS',
          endTime: FieldValue.serverTimestamp(),
        },
      });
    } catch (err) {
      await snap.ref.update({
        delivery: {
          state: 'ERROR',
          error: err instanceof Error ? err.message : String(err),
          endTime: FieldValue.serverTimestamp(),
        },
      });
    }
  },
);

/**
 * Daily scheduled check that automatically marks verified accounts whose ID expiry date
 * has passed as `unverified` and queues an email with a login button to upload a new ID.
 */
export const expireOverdueIdsDaily = onSchedule('every 24 hours', async () => {
  const today = getTodayIsoDate();
  const [profilesSnap, adminsSnap] = await Promise.all([
    db.collection('publicProfiles').where('verificationStatus', '==', 'verified').get(),
    db.collection('admins').get(),
  ]);

  const adminUidSet = new Set(adminsSnap.docs.map((d) => d.id));

  for (const docSnap of profilesSnap.docs) {
    const profile = docSnap.data() as {
      uid: string;
      displayName?: string;
      idExpiryDate?: string;
    };
    if (adminUidSet.has(profile.uid)) continue;
    if (!profile.idExpiryDate || !/^\d{4}-\d{2}-\d{2}$/.test(profile.idExpiryDate)) continue;
    if (profile.idExpiryDate >= today) continue;

    await docSnap.ref.update({
      verificationStatus: 'unverified',
      updatedAt: FieldValue.serverTimestamp(),
    });

    const privRef = db.doc(`userPrivate/${profile.uid}`);
    const privSnap = await privRef.get();
    const privData = privSnap.exists
      ? (privSnap.data() as { email?: string; idExpiryNotifiedFor?: string })
      : null;

    if (privData?.idExpiryNotifiedFor === profile.idExpiryDate) {
      continue;
    }

    const loginUrl = `${APP_URL}/?view=profile&reason=id_expired`;
    const safeName = escapeHtml(profile.displayName || 'CarryWay Member');
    const safeDate = escapeHtml(profile.idExpiryDate);
    const safeUrl = escapeHtml(loginUrl);

    await db.collection('notifications').add({
      recipientId: profile.uid,
      actorId: 'system',
      title: 'Your ID verification has expired',
      body: `Your government ID expired on ${profile.idExpiryDate}. Your account is now unverified — please upload a new ID to re-verify.`,
      type: 'verification',
      relatedId: '',
      read: false,
      createdAt: FieldValue.serverTimestamp(),
    });

    await db.collection('mail').add({
      toUids: [profile.uid],
      ...(privData?.email ? { to: [privData.email] } : {}),
      recipientId: profile.uid,
      actorId: 'system',
      emailType: 'id_expired',
      actionUrl: loginUrl,
      message: {
        subject: 'Action Required: Your CarryWay ID Verification Has Expired',
        text: `Hi ${profile.displayName || 'CarryWay Member'},\n\nYour government ID expired on ${profile.idExpiryDate}. Your CarryWay account is now unverified. Please log in and upload a new valid ID (JPG, PNG, or PDF):\n${loginUrl}`,
        html: `<div style="font-family:sans-serif;max-width:560px;margin:0 auto;padding:24px;border:1px solid #e2e8f0;border-radius:12px;"><h2>Your CarryWay ID Has Expired</h2><p>Hi ${safeName},</p><p>Your current government ID expired on <strong>${safeDate}</strong>. Your account is now unverified.</p><p>Please log in and upload a new ID to restore verified status.</p><p style="margin:24px 0;"><a href="${safeUrl}" style="display:inline-block;padding:12px 22px;background:#1d4ed8;color:#fff;text-decoration:none;border-radius:8px;font-weight:600;">Log In to Upload New ID</a></p></div>`,
      },
      createdAt: FieldValue.serverTimestamp(),
    });

    if (privSnap.exists) {
      await privRef.update({
        idExpiryNotifiedFor: profile.idExpiryDate,
        updatedAt: FieldValue.serverTimestamp(),
      });
    }
  }
});
