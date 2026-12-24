'use client';

import { BellRing, BellOff, Loader2, ShieldAlert, Smartphone } from 'lucide-react';
import { usePushNotifications } from '../../hooks/usePushNotifications';

export default function PushNotificationsCard() {
  const { status, isBusy, lastError, subscribe, unsubscribe } = usePushNotifications();

  if (status === 'unsupported') {
    return (
      <div className="p-5 bg-slate-900/60 border border-slate-800 rounded-2xl">
        <h3 className="text-sm font-bold text-white flex items-center gap-2 mb-1">
          <Smartphone className="w-4 h-4 text-slate-400" />
          Earthquake Alerts (Push)
        </h3>
        <p className="text-xs text-slate-400">
          This browser does not support push notifications.
        </p>
      </div>
    );
  }

  return (
    <div className="p-5 bg-slate-900/60 border border-slate-800 rounded-2xl">
      <h3 className="text-sm font-bold text-white flex items-center gap-2 mb-1">
        <Smartphone className="w-4 h-4 text-emerald-400" />
        Earthquake Alerts (Push)
      </h3>
      <p className="text-xs text-slate-400 mb-3">
        Get alerts on this device even when the site is closed.
      </p>

      {status === 'denied' && (
        <div className="flex items-start gap-2 text-xs text-amber-300 bg-amber-500/10 border border-amber-500/20 rounded-lg p-2 mb-3">
          <ShieldAlert className="w-4 h-4 flex-shrink-0 mt-0.5" />
          <span>Notifications are blocked. Enable them in your browser settings to use push alerts.</span>
        </div>
      )}

      {lastError && (
        <div className="text-xs text-red-300 bg-red-500/10 border border-red-500/20 rounded-lg p-2 mb-3">
          {lastError}
        </div>
      )}

      {status === 'subscribed' ? (
        <div className="space-y-2">
          <div className="w-full py-2 bg-emerald-500/15 border border-emerald-500/30 rounded-lg text-xs font-semibold text-emerald-300 flex items-center justify-center gap-2">
            <BellRing className="w-4 h-4" />
            Push alerts subscribed
          </div>
          <button
            onClick={unsubscribe}
            disabled={isBusy}
            className="w-full py-2 bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-slate-300 rounded-lg text-xs font-semibold transition-colors flex items-center justify-center gap-2"
          >
            {isBusy ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <BellOff className="w-4 h-4" />
            )}
            Unsubscribe
          </button>
        </div>
      ) : (
        <button
          onClick={subscribe}
          disabled={isBusy || status === 'denied'}
          className="w-full py-2 bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-700 disabled:text-slate-400 text-white rounded-lg text-xs font-semibold transition-colors flex items-center justify-center gap-2"
        >
          {isBusy ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              Subscribing...
            </>
          ) : (
            <>
              <BellRing className="w-4 h-4" />
              Enable Earthquake Alerts (push)
            </>
          )}
        </button>
      )}
    </div>
  );
}