import { Clock, LogOut } from 'lucide-react';

interface SessionTimeoutModalProps {
  remainingSeconds: number;
  totalWarningSeconds: number;
  onStaySignedIn: () => void;
  onLogOutNow: () => void;
}

export function SessionTimeoutModal({
  remainingSeconds,
  totalWarningSeconds,
  onStaySignedIn,
  onLogOutNow,
}: SessionTimeoutModalProps) {
  const safeSeconds = Math.max(0, remainingSeconds);
  const mins = Math.floor(safeSeconds / 60);
  const secs = safeSeconds % 60;
  const formattedTime = `${mins}:${String(secs).padStart(2, '0')}`;
  const progressPercent = Math.max(
    0,
    Math.min(100, (safeSeconds / Math.max(1, totalWarningSeconds)) * 100),
  );

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="session-timeout-title"
      aria-describedby="session-timeout-desc"
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div className="bg-white border border-slate-200 rounded-2xl shadow-xl max-w-md w-full p-6 space-y-5">
        <div className="flex items-start gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center shrink-0">
            <Clock className="w-5 h-5 text-amber-700" />
          </div>
          <div>
            <h2
              id="session-timeout-title"
              className="font-display text-lg font-bold text-slate-900"
            >
              Session Timing Out Soon
            </h2>
            <p id="session-timeout-desc" className="text-sm text-slate-600 mt-1">
              You have been inactive for 8 minutes. For your security, you will be automatically
              signed out when the timer reaches zero.
            </p>
          </div>
        </div>

        <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-center space-y-2.5">
          <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
            Automatic Sign Out In
          </p>
          <p className="font-mono tabular-nums text-4xl font-bold text-amber-700">
            {formattedTime}
          </p>
          <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
            <div
              className="h-full bg-amber-600 transition-all duration-500 ease-linear"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
          <p className="text-xs text-slate-500">
            Move your cursor or touch any part of the screen to dismiss this timer and stay signed
            in.
          </p>
        </div>

        <div className="flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onLogOutNow}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-slate-300 hover:border-slate-400 text-slate-700 text-sm font-medium rounded-lg transition-colors"
          >
            <LogOut className="w-4 h-4" />
            Sign Out Now
          </button>
          <button
            type="button"
            onClick={onStaySignedIn}
            className="px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white text-sm font-medium rounded-lg transition-colors"
          >
            Stay Signed In
          </button>
        </div>
      </div>
    </div>
  );
}
