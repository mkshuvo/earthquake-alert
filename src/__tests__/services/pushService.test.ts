import {
  urlBase64ToUint8Array,
  isPushSupported,
  isSubscriptionExpiringSoon,
  fetchVapidPublicKey,
  subscribeToPush,
  unsubscribeFromPush,
  getPushStatus,
} from '../../services/pushService';

// 65 bytes (P-256 uncompressed point) as base64url, no padding.
const VAPID_KEY =
  'AQIDBAUGBwgJCgsMDQ4PEBESExQVFhcYGRobHB0eHyAhIiMkJSYnKCkqKywtLi8wMTIzNDU2Nzg5Ojs8PT4_QEE';

/** Minimal Response stand-in (jsdom in this Jest env has no global Response). */
function makeResponse(body: string, status: number): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: () => Promise.resolve(JSON.parse(body)),
  } as unknown as Response;
}

interface MockSubscription {
  endpoint: string;
  expirationTime: number | null;
  toJSON: jest.Mock;
  unsubscribe: jest.Mock;
}

function makeSubscription(overrides: Partial<MockSubscription> = {}): MockSubscription {
  const subscription: MockSubscription = {
    endpoint: 'https://push.example.com/endpoint/abc123',
    expirationTime: null,
    toJSON: jest.fn(() => ({
      endpoint: subscription.endpoint,
      keys: { p256dh: 'p256dh-key', auth: 'auth-key' },
      expirationTime: subscription.expirationTime,
    })),
    unsubscribe: jest.fn(() => Promise.resolve(true)),
    ...overrides,
  };
  return subscription;
}

function installPushMocks(options: {
  supported?: boolean;
  permission?: NotificationPermission;
  existingSubscription?: MockSubscription | null;
  subscribeImpl?: (opts: unknown) => Promise<MockSubscription>;
  fetchImpl?: jest.Mock;
}) {
  const {
    supported = true,
    permission = 'granted',
    existingSubscription = null,
    subscribeImpl,
    fetchImpl,
  } = options;

  const subscribeMock = jest.fn(
    subscribeImpl ?? ((() => Promise.resolve(makeSubscription())) as (opts: unknown) => Promise<MockSubscription>)
  );
  const getSubscriptionMock = jest.fn(() => Promise.resolve(existingSubscription));

  const pushManager = {
    subscribe: subscribeMock,
    getSubscription: getSubscriptionMock,
  };

  const registration = {
    pushManager,
    scope: 'http://localhost/',
  };

  const serviceWorker = {
    register: jest.fn(() => Promise.resolve(registration as unknown as ServiceWorkerRegistration)),
    getRegistration: jest.fn(() => Promise.resolve(registration as unknown as ServiceWorkerRegistration)),
  };

  const defaultFetch = jest.fn((url: string | URL, init?: RequestInit) => {
    const href = String(url);
    if (href.includes('/api/push/vapid-public-key')) {
      return Promise.resolve(
        makeResponse(JSON.stringify({ publicKey: VAPID_KEY }), 200)
      );
    }
    if (href.includes('/api/push/subscribe') || href.includes('/api/push/unsubscribe')) {
      return Promise.resolve(makeResponse(JSON.stringify({ ok: true }), 200));
    }
    return Promise.resolve(makeResponse('not found', 404));
  });

  if (supported) {
    Object.defineProperty(window.navigator, 'serviceWorker', {
      value: serviceWorker,
      configurable: true,
      writable: true,
    });
    Object.defineProperty(window, 'PushManager', {
      value: class PushManager {},
      configurable: true,
      writable: true,
    });
  } else {
    Reflect.deleteProperty(window.navigator, 'serviceWorker');
    Reflect.deleteProperty(window, 'PushManager');
  }

  // jsdom does not implement Notification — install a fresh mock constructor.
  const NotificationMock = function Notification() {
    /* noop constructor */
  };
  Object.defineProperty(NotificationMock, 'permission', {
    value: permission,
    configurable: true,
    writable: true,
  });
  Object.defineProperty(NotificationMock, 'requestPermission', {
    value: jest.fn(() => Promise.resolve(permission)),
    configurable: true,
    writable: true,
  });
  Object.defineProperty(window, 'Notification', {
    value: NotificationMock,
    configurable: true,
    writable: true,
  });

  global.fetch = (fetchImpl ?? defaultFetch) as unknown as typeof fetch;

  return { subscribeMock, getSubscriptionMock, serviceWorker, defaultFetch: fetchImpl ?? defaultFetch };
}

describe('pushService', () => {
  afterEach(() => {
    jest.restoreAllMocks();
    Reflect.deleteProperty(globalThis, 'fetch');
  });

  describe('urlBase64ToUint8Array', () => {
    it('decodes standard base64 into bytes', () => {
      // base64 of bytes [0x01, 0x00, 0x01] is 'AQAB'
      const bytes = urlBase64ToUint8Array('AQAB');
      expect(Array.from(bytes)).toEqual([1, 0, 1]);
    });

    it('handles url-safe characters and missing padding', () => {
      // base64url without padding must equal the padded form
      expect(Array.from(urlBase64ToUint8Array('AQAB'))).toEqual([1, 0, 1]);
      // '-' and '_' map to '+' and '/'
      // bytes 0xFB 0xFF -> base64 '+/8=' -> url-safe '-_8'
      expect(Array.from(urlBase64ToUint8Array('-_8'))).toEqual([0xfb, 0xff]);
    });

    it('produces 65 bytes for a real P-256 VAPID key', () => {
      const bytes = urlBase64ToUint8Array(VAPID_KEY);
      expect(bytes.length).toBe(65);
    });
  });

  describe('isSubscriptionExpiringSoon', () => {
    it('is false when expirationTime is null', () => {
      expect(isSubscriptionExpiringSoon({ expirationTime: null })).toBe(false);
    });

    it('is true when expiry is within 24h (or past)', () => {
      const now = 1_000_000;
      expect(isSubscriptionExpiringSoon({ expirationTime: now + 60_000 }, now)).toBe(true);
      expect(isSubscriptionExpiringSoon({ expirationTime: now - 1 }, now)).toBe(true);
      expect(isSubscriptionExpiringSoon({ expirationTime: now + 48 * 3600 * 1000 }, now)).toBe(false);
    });
  });

  describe('isPushSupported', () => {
    it('returns false without serviceWorker/PushManager', () => {
      const mocks = installPushMocks({ supported: false });
      expect(isPushSupported()).toBe(false);
      Reflect.deleteProperty(window.navigator, 'serviceWorker');
    });

    it('returns true with serviceWorker + PushManager present', () => {
      installPushMocks({ supported: true });
      expect(isPushSupported()).toBe(true);
    });
  });

  describe('fetchVapidPublicKey', () => {
    it('returns the public key from the API', async () => {
      installPushMocks({});
      const key = await fetchVapidPublicKey();
      expect(key).toBe(VAPID_KEY);
    });

    it('throws on non-OK response', async () => {
      installPushMocks({
        fetchImpl: jest.fn(() => Promise.resolve(makeResponse('boom', 500))),
      });
      await expect(fetchVapidPublicKey()).rejects.toThrow(/HTTP 500/);
    });

    it('throws on malformed payload', async () => {
      installPushMocks({
        fetchImpl: jest.fn(() =>
          Promise.resolve(makeResponse(JSON.stringify({ wrong: 'shape' }), 200))
        ),
      });
      await expect(fetchVapidPublicKey()).rejects.toThrow(/Invalid VAPID/);
    });
  });

  describe('subscribeToPush', () => {
    it('subscribes with the VAPID key and POSTs the subscription to the server', async () => {
      const subscription = makeSubscription();
      const mocks = installPushMocks({ subscribeImpl: () => Promise.resolve(subscription) });

      const result = await subscribeToPush();

      expect(result).toEqual({ status: 'subscribed' });
      expect(mocks.serviceWorker.register).toHaveBeenCalledWith('/sw.js');
      expect(mocks.subscribeMock).toHaveBeenCalledTimes(1);
      const opts = mocks.subscribeMock.mock.calls[0][0] as {
        userVisibleOnly: boolean;
        applicationServerKey: BufferSource;
      };
      expect(opts.userVisibleOnly).toBe(true);
      expect(opts.applicationServerKey).toBeInstanceOf(Uint8Array);
      expect(Array.from(opts.applicationServerKey as Uint8Array)).toEqual(
        Array.from(urlBase64ToUint8Array(VAPID_KEY))
      );

      const subscribeCall = mocks.defaultFetch.mock.calls.find((call) =>
        String(call[0]).includes('/api/push/subscribe')
      );
      expect(subscribeCall).toBeDefined();
      expect(JSON.parse(String(subscribeCall?.[1]?.body))).toMatchObject({
        endpoint: subscription.endpoint,
        keys: { p256dh: 'p256dh-key', auth: 'auth-key' },
      });
    });

    it('requests permission when default, and bails when denied', async () => {
      installPushMocks({ permission: 'default' });
      const requestPermission = window.Notification.requestPermission as jest.Mock;
      // First call grants
      requestPermission.mockResolvedValueOnce('granted');
      const result = await subscribeToPush();
      expect(result.status).toBe('subscribed');
      expect(requestPermission).toHaveBeenCalled();

      // Now denied
      installPushMocks({ permission: 'denied' });
      const denied = await subscribeToPush();
      expect(denied).toEqual({ status: 'denied' });
    });

    it('returns unsupported when the browser lacks push', async () => {
      installPushMocks({ supported: false });
      const result = await subscribeToPush();
      expect(result).toEqual({ status: 'unsupported' });
    });

    it('re-subscribes once when the existing subscription is near expiry', async () => {
      const oldSubscription = makeSubscription({ expirationTime: Date.now() + 60_000 });
      const freshSubscription = makeSubscription({
        endpoint: 'https://push.example.com/endpoint/fresh',
      });
      let call = 0;
      const mocks = installPushMocks({
        existingSubscription: oldSubscription,
        subscribeImpl: () => {
          call += 1;
          return Promise.resolve(call === 1 ? oldSubscription : freshSubscription);
        },
      });
      // getSubscription returns the old one first, then null after unsubscribe
      mocks.getSubscriptionMock.mockImplementation(() =>
        Promise.resolve(oldSubscription.unsubscribe.mock.calls.length > 0 ? null : oldSubscription)
      );

      const result = await subscribeToPush();

      expect(result).toEqual({ status: 'subscribed' });
      expect(oldSubscription.unsubscribe).toHaveBeenCalled();
      // server-side cleanup happened before local re-subscribe
      const unsubscribeCall = mocks.defaultFetch.mock.calls.find((c) =>
        String(c[0]).includes('/api/push/unsubscribe')
      );
      expect(unsubscribeCall).toBeDefined();
      expect(JSON.parse(String(unsubscribeCall?.[1]?.body))).toEqual({ endpoint: oldSubscription.endpoint });
    });

    it('surfaces server errors instead of swallowing them', async () => {
      installPushMocks({
        fetchImpl: jest.fn((url: string | URL) => {
          const href = String(url);
          if (href.includes('/api/push/vapid-public-key')) {
            return Promise.resolve(
              makeResponse(JSON.stringify({ publicKey: VAPID_KEY }), 200)
            );
          }
          return Promise.resolve(makeResponse('nope', 500));
        }),
      });

      const result = await subscribeToPush();
      expect(result.status).toBe('error');
      if (result.status === 'error') {
        expect(result.message).toMatch(/HTTP 500/);
      }
    });
  });

  describe('unsubscribeFromPush', () => {
    it('POSTs the endpoint to the server then unsubscribes locally', async () => {
      const subscription = makeSubscription();
      const mocks = installPushMocks({ existingSubscription: subscription });

      const ok = await unsubscribeFromPush();

      expect(ok).toBe(true);
      const unsubscribeCall = mocks.defaultFetch.mock.calls.find((c) =>
        String(c[0]).includes('/api/push/unsubscribe')
      );
      expect(unsubscribeCall).toBeDefined();
      expect(JSON.parse(String(unsubscribeCall?.[1]?.body))).toEqual({
        endpoint: subscription.endpoint,
      });
      expect(subscription.unsubscribe).toHaveBeenCalled();
    });

    it('still unsubscribes locally when the server call fails', async () => {
      const subscription = makeSubscription();
      installPushMocks({
        existingSubscription: subscription,
        fetchImpl: jest.fn(() => Promise.resolve(makeResponse('boom', 500))),
      });

      const ok = await unsubscribeFromPush();
      expect(ok).toBe(true);
      expect(subscription.unsubscribe).toHaveBeenCalled();
    });

    it('returns true (no-op) when no subscription exists', async () => {
      installPushMocks({ existingSubscription: null });
      expect(await unsubscribeFromPush()).toBe(true);
    });

    it('returns false when unsupported', async () => {
      installPushMocks({ supported: false });
      expect(await unsubscribeFromPush()).toBe(false);
    });
  });

  describe('getPushStatus', () => {
    it('reports subscribed / off / denied / unsupported', async () => {
      installPushMocks({ existingSubscription: makeSubscription() });
      expect(await getPushStatus()).toBe('subscribed');

      installPushMocks({ existingSubscription: null });
      expect(await getPushStatus()).toBe('off');

      installPushMocks({ permission: 'denied' });
      expect(await getPushStatus()).toBe('denied');

      installPushMocks({ supported: false });
      expect(await getPushStatus()).toBe('unsupported');
    });
  });
});