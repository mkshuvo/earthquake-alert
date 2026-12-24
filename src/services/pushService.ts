/**
 * Web Push (PWA) service — subscribes the browser to Web Push with
 * self-generated VAPID keys served by our own API (no Firebase/Expo accounts).
 *
 * Server contract (earthquake-alert-server):
 *   GET  {API}/api/push/vapid-public-key -> { publicKey: string }
 *   POST {API}/api/push/subscribe        body: Subscription.toJSON() -> { ok: true }
 *   POST {API}/api/push/unsubscribe      body: { endpoint } -> { ok: true }
 */

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? '';

/** Shape of a serialized PushSubscription (Subscription.toJSON()). */
export interface PushSubscriptionJson {
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
  expirationTime: number | null;
}

export type PushStatus = 'unsupported' | 'denied' | 'subscribed' | 'off';

export type SubscribeResult =
  | { status: 'subscribed' }
  | { status: 'unsupported' }
  | { status: 'denied' }
  | { status: 'error'; message: string };

/** A subscription considered "near expiry" within this window gets refreshed. */
const EXPIRY_REFRESH_WINDOW_MS = 24 * 60 * 60 * 1000; // 24h

/** Feature detection: browser can do Web Push at all. */
export function isPushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

/**
 * Convert a URL-safe base64 VAPID public key into the Uint8Array
 * expected by PushManager.subscribe({ applicationServerKey }).
 */
export function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding)
    .replace(/-/g, '+')
    .replace(/_/g, '/');

  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

/** True when the subscription expires within the refresh window (or already expired). */
export function isSubscriptionExpiringSoon(
  subscription: Pick<PushSubscription, 'expirationTime'>,
  nowMs: number = Date.now()
): boolean {
  if (subscription.expirationTime === null) return false;
  return subscription.expirationTime - nowMs < EXPIRY_REFRESH_WINDOW_MS;
}

async function readJsonSafe(response: Response): Promise<unknown> {
  try {
    return (await response.json()) as unknown;
  } catch {
    return null;
  }
}

/** Fetch the VAPID public key from our API. Never touches the private key. */
export async function fetchVapidPublicKey(): Promise<string> {
  const response = await fetch(`${API_BASE_URL}/api/push/vapid-public-key`);
  if (!response.ok) {
    throw new Error(`Failed to fetch VAPID public key (HTTP ${response.status})`);
  }
  const data = await readJsonSafe(response);
  if (
    typeof data === 'object' &&
    data !== null &&
    'publicKey' in data &&
    typeof (data as { publicKey: unknown }).publicKey === 'string'
  ) {
    return (data as { publicKey: string }).publicKey;
  }
  throw new Error('Invalid VAPID public key response from server');
}

/** Register /sw.js. Returns null (with a console warn) when unsupported. */
export async function registerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (!('serviceWorker' in navigator)) {
    console.warn('[pushService] Service workers are not supported in this browser');
    return null;
  }
  try {
    return await navigator.serviceWorker.register('/sw.js');
  } catch (error) {
    console.error('[pushService] Service worker registration failed:', error);
    return null;
  }
}

/** Persist the subscription server-side. */
async function saveSubscription(subscription: PushSubscription): Promise<boolean> {
  const payload = subscription.toJSON() as unknown as PushSubscriptionJson;
  const response = await fetch(`${API_BASE_URL}/api/push/subscribe`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw new Error(`Server rejected subscription (HTTP ${response.status})`);
  }
  return true;
}

/** Best-effort server-side removal (used before local re-subscribe and on unsubscribe). */
async function removeSubscriptionFromServer(endpoint: string): Promise<void> {
  const response = await fetch(`${API_BASE_URL}/api/push/unsubscribe`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ endpoint }),
  });
  if (!response.ok) {
    console.warn(`[pushService] Server unsubscribe returned HTTP ${response.status}`);
  }
}

/** Current push state for the UI. */
export async function getPushStatus(): Promise<PushStatus> {
  if (!isPushSupported()) return 'unsupported';
  if (window.Notification.permission === 'denied') return 'denied';
  const registration = await navigator.serviceWorker.getRegistration();
  if (!registration) return 'off';
  const subscription = await registration.pushManager.getSubscription();
  return subscription ? 'subscribed' : 'off';
}

/**
 * Full subscribe flow: permission -> SW registration -> pushManager.subscribe
 * (with VAPID key, refreshing near-expiry subscriptions) -> POST to server.
 */
export async function subscribeToPush(): Promise<SubscribeResult> {
  if (!isPushSupported()) return { status: 'unsupported' };

  if (window.Notification.permission === 'denied') return { status: 'denied' };

  if (window.Notification.permission === 'default') {
    const permission = await window.Notification.requestPermission();
    if (permission !== 'granted') return { status: 'denied' };
  }

  try {
    const registration = await registerServiceWorker();
    if (!registration) return { status: 'unsupported' };

    let subscription = await registration.pushManager.getSubscription();

    // Refresh a near-expiry subscription so the server key stays valid.
    if (subscription && isSubscriptionExpiringSoon(subscription)) {
      console.warn('[pushService] Existing subscription is near expiry, re-subscribing');
      await removeSubscriptionFromServer(subscription.endpoint);
      await subscription.unsubscribe();
      subscription = null;
    }

    if (!subscription) {
      subscription = await subscribeWithRetry(registration);
    }

    await saveSubscription(subscription);
    return { status: 'subscribed' };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error('[pushService] Subscribe failed:', error);
    return { status: 'error', message };
  }
}

/**
 * pushManager.subscribe with a single retry: some browsers surface stale
 * subscriptions as errors; clearing and retrying once recovers.
 */
async function subscribeWithRetry(
  registration: ServiceWorkerRegistration
): Promise<PushSubscription> {
  const publicKey = await fetchVapidPublicKey();
  const applicationServerKey = urlBase64ToUint8Array(publicKey);

  try {
    return await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: applicationServerKey as BufferSource,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (/expired|invalid/i.test(message)) {
      console.warn('[pushService] Subscribe failed (expired/invalid), retrying once:', message);
      const existing = await registration.pushManager.getSubscription();
      if (existing) {
        await existing.unsubscribe();
      }
      return registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: applicationServerKey as BufferSource,
      });
    }
    throw error;
  }
}

/**
 * Unsubscribe: remove server-side (best effort), then locally.
 * Returns true when the local subscription is gone (or never existed).
 */
export async function unsubscribeFromPush(): Promise<boolean> {
  if (!isPushSupported()) return false;
  try {
    const registration = await navigator.serviceWorker.getRegistration();
    if (!registration) return true;
    const subscription = await registration.pushManager.getSubscription();
    if (!subscription) return true;

    try {
      await removeSubscriptionFromServer(subscription.endpoint);
    } catch (error) {
      // Server-side cleanup is best effort; never block local unsubscribe.
      console.warn('[pushService] Server unsubscribe failed, continuing locally:', error);
    }

    await subscription.unsubscribe();
    return true;
  } catch (error) {
    console.error('[pushService] Unsubscribe failed:', error);
    return false;
  }
}