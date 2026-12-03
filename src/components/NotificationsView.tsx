import { Bell, Check, ExternalLink } from 'lucide-react';
import { markNotificationRead } from '../services/carrywayService';
import { AppNotification, Delivery, formatTimestamp } from '../types/models';

interface NotificationsViewProps {
  notifications: AppNotification[];
  deliveries: Delivery[];
  onOpenDelivery: (delivery: Delivery) => void;
}

const TYPE_LABELS: Record<AppNotification['type'], string> = {
  route_match: 'Route Match',
  booking_request: 'Delivery Request',
  status_update: 'Tracking Update',
  escrow_release: 'Escrow Payout',
  message: 'Direct Chat',
  verification: 'Verification',
};

export function NotificationsView({
  notifications,
  deliveries,
  onOpenDelivery,
}: NotificationsViewProps) {
  const unreadCount = notifications.filter((n) => !n.read).length;

  const handleMarkAllRead = async () => {
    const unread = notifications.filter((n) => !n.read);
    await Promise.all(unread.map((n) => markNotificationRead(n.id)));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-sm text-slate-600">
            Real-time alerts for route matches, incoming delivery requests, parcel checkpoints, and
            escrow payouts.
          </p>
        </div>
        {unreadCount > 0 && (
          <button
            type="button"
            onClick={() => void handleMarkAllRead()}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-white border border-slate-300 hover:border-slate-400 text-slate-700 text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Check className="w-4 h-4" />
            Mark all as read ({unreadCount})
          </button>
        )}
      </div>

      {notifications.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
          <Bell className="w-8 h-8 text-slate-400 mx-auto mb-3" />
          <h2 className="font-semibold text-slate-900">You are all caught up</h2>
          <p className="text-sm text-slate-500 mt-1">
            Route matches, chat messages, and escrow status alerts will appear here in real time.
          </p>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
          {notifications.map((notif) => {
            const linkedDelivery = deliveries.find((d) => d.id === notif.relatedId);
            return (
              <div
                key={notif.id}
                className={`p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4 ${
                  !notif.read ? 'bg-blue-50/40' : 'bg-white'
                }`}
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span className="font-medium text-blue-700">{TYPE_LABELS[notif.type]}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {formatTimestamp(notif.createdAt)}
                    </span>
                    {!notif.read && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-semibold text-slate-900">Unread</span>
                      </>
                    )}
                  </div>
                  <h3 className="text-sm font-semibold text-slate-900">{notif.title}</h3>
                  <p className="text-sm text-slate-600">{notif.body}</p>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  {linkedDelivery && (
                    <button
                      type="button"
                      onClick={() => {
                        if (!notif.read) void markNotificationRead(notif.id);
                        onOpenDelivery(linkedDelivery);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 bg-white border border-blue-200 hover:bg-blue-50 rounded-lg transition-colors whitespace-nowrap"
                    >
                      Open Delivery
                      <ExternalLink className="w-3.5 h-3.5" />
                    </button>
                  )}
                  {!notif.read && (
                    <button
                      type="button"
                      onClick={() => void markNotificationRead(notif.id)}
                      className="text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap"
                    >
                      Mark read
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
