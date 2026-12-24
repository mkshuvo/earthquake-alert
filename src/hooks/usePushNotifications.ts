import { useCallback, useEffect, useState } from 'react';
import {
  getPushStatus,
  isPushSupported,
  subscribeToPush,
  unsubscribeFromPush,
  PushStatus,
} from '../services/pushService';

interface UsePushNotificationsResult {
  status: PushStatus;
  isBusy: boolean;
  lastError: string | null;
  subscribe: () => Promise<void>;
  unsubscribe: () => Promise<void>;
}

export function usePushNotifications(): UsePushNotificationsResult {
  const [status, setStatus] = useState<PushStatus>('off');
  const [isBusy, setIsBusy] = useState(false);
  const [lastError, setLastError] = useState<string | null>(null);

  useEffect(() => {
    if (!isPushSupported()) {
      setStatus('unsupported');
      return;
    }
    let cancelled = false;
    getPushStatus()
      .then((next) => {
        if (!cancelled) setStatus(next);
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          console.error('[usePushNotifications] Failed to read push status:', error);
          setLastError(error instanceof Error ? error.message : 'Failed to read push status');
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const subscribe = useCallback(async () => {
    setIsBusy(true);
    setLastError(null);
    try {
      const result = await subscribeToPush();
      if (result.status === 'error') {
        setLastError(result.message);
      } else {
        setStatus(result.status);
      }
    } finally {
      setIsBusy(false);
    }
  }, []);

  const unsubscribe = useCallback(async () => {
    setIsBusy(true);
    setLastError(null);
    try {
      const ok = await unsubscribeFromPush();
      setStatus(ok ? 'off' : 'subscribed');
    } finally {
      setIsBusy(false);
    }
  }, []);

  return { status, isBusy, lastError, subscribe, unsubscribe };
}