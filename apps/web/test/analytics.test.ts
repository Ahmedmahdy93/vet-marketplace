import { serializeFirstTouch } from '@vet/analytics-events';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  expiredFirstTouchCookie,
  FIRST_TOUCH_COOKIE,
  firstTouchCookie,
  firstTouchProperties,
  hasFirstTouchCookie,
  readFirstTouchCookie,
} from '../src/lib/analytics/first-touch-cookie';
import { boundedText } from '../src/lib/analytics/beacon-body';
import { scrubCapture } from '../src/lib/analytics/scrub-capture';
import { analyticsSettings } from '../src/lib/analytics/settings';

const KEY = 'phc_abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG';
const campaign = {
  source: 'facebook',
  medium: 'cpc',
  campaign: 'عرض الشتاء',
  referrerDomain: 'l.facebook.com',
};

describe('PostHog settings', () => {
  it('are read from the runtime variables, only when both look right', () => {
    expect(analyticsSettings({ POSTHOG_KEY: KEY, POSTHOG_HOST: 'https://e.vet.example/' })).toEqual(
      { key: KEY, host: 'https://e.vet.example' },
    );
    expect(analyticsSettings({})).toBeUndefined();
    expect(analyticsSettings({ POSTHOG_KEY: KEY })).toBeUndefined();
    expect(
      analyticsSettings({ POSTHOG_KEY: 'phx_secret', POSTHOG_HOST: 'https://e.vet.example' }),
    ).toBeUndefined();
    expect(
      analyticsSettings({ POSTHOG_KEY: KEY, POSTHOG_HOST: 'http://e.vet.example' }),
    ).toBeUndefined();
    expect(
      analyticsSettings({ POSTHOG_KEY: KEY, POSTHOG_HOST: 'https://e.vet.example/ingest' }),
    ).toBeUndefined();
    expect(analyticsSettings({ POSTHOG_KEY: KEY, POSTHOG_HOST: 'http://localhost:8010' })).toEqual({
      key: KEY,
      host: 'http://localhost:8010',
    });
  });
});

describe('first-touch cookie', () => {
  it('keeps a first touch for 90 days and reads it back from document.cookie', () => {
    const assignment = firstTouchCookie(campaign, true);
    expect(assignment).toMatch(/^vet_ft=[^;\s]+; Max-Age=7776000; Path=\/; SameSite=Lax; Secure$/u);
    const cookieHeader = `vet_vid=abc; ${assignment.split(';')[0] ?? ''}; other=1`;
    expect(readFirstTouchCookie(cookieHeader)).toEqual(campaign);
    expect(hasFirstTouchCookie(cookieHeader)).toBe(true);
  });

  it('keeps a direct visit as an answer too', () => {
    const direct = { source: null, medium: null, campaign: null, referrerDomain: null };
    const value = firstTouchCookie(direct, false).split(';')[0] ?? '';
    expect(value).toBe(`${FIRST_TOUCH_COOKIE}=${encodeURIComponent(serializeFirstTouch(direct))}`);
    expect(readFirstTouchCookie(value)).toEqual(direct);
  });

  it('ignores what does not parse, and deletes with Max-Age=0', () => {
    expect(readFirstTouchCookie('')).toBeNull();
    expect(readFirstTouchCookie('vet_ft=%E0%A4%A')).toBeNull();
    expect(readFirstTouchCookie('vet_ft=v%3D2')).toBeNull();
    expect(hasFirstTouchCookie('vet_ft=v%3D2')).toBe(true);
    expect(expiredFirstTouchCookie(false)).toBe('vet_ft=; Max-Age=0; Path=/; SameSite=Lax');
  });

  it('becomes the super properties the server event uses too', () => {
    expect(firstTouchProperties(campaign)).toEqual({
      first_touch_source: 'facebook',
      first_touch_medium: 'cpc',
      first_touch_campaign: 'عرض الشتاء',
      first_touch_referrer_domain: 'l.facebook.com',
    });
  });
});

describe('scrubCapture (before_send)', () => {
  it('drops query strings, fragments, referring paths and page titles', () => {
    const capture = {
      uuid: 'x',
      event: '$pageview',
      properties: {
        $current_url: 'https://vet.example/ar/search?q=0100+123+4567#top',
        $referrer: 'https://mail.example.com/inbox/message/42?token=secret',
        $pathname: '/ar/search',
        title: 'عيادة د. منى · السوق',
        product_id: '0193a1b2-0000-7000-8000-000000000000',
      },
      $set_once: {
        $initial_current_url: 'https://vet.example/ar?utm_source=x&email=a@b.co',
        $initial_referrer: '$direct',
      },
    };
    expect(scrubCapture(capture)).toEqual({
      uuid: 'x',
      event: '$pageview',
      properties: {
        $current_url: 'https://vet.example/ar/search',
        $referrer: 'https://mail.example.com',
        $pathname: '/ar/search',
        product_id: '0193a1b2-0000-7000-8000-000000000000',
      },
      $set_once: { $initial_current_url: 'https://vet.example/ar', $initial_referrer: '$direct' },
    });
  });

  it("cleans PostHog's session-entry and first-touch copies and drops campaign values", () => {
    const capture = {
      properties: {
        $session_entry_url: 'https://vet.example/ar/search?q=01012345678',
        $session_entry_referrer: 'https://www.bing.com/search?q=mona+01012345678',
        $session_entry_referring_domain: 'www.bing.com',
        $session_entry_pathname: '/ar/search',
        $session_entry_utm_campaign: 'ahmed@example.com',
        $session_entry_gclid: 'Cj0KCQ',
        $search_engine: 'bing',
        ph_keyword: 'mona 01012345678',
        utm_source: 'newsletter',
        first_touch_campaign: 'spring',
        first_touch_referrer_domain: 'l.facebook.com',
      },
      $set_once: {
        $initial_utm_campaign: 'ahmed@example.com',
        $initial_fbclid: 'IwAR0',
        $initial_ph_keyword: 'mona',
        $initial_current_url: 'https://vet.example/?utm_campaign=ahmed%40example.com',
        $initial_referrer: 'https://www.bing.com/search?q=mona',
      },
    };
    expect(scrubCapture(capture)).toEqual({
      properties: {
        $session_entry_url: 'https://vet.example/ar/search',
        $session_entry_referrer: 'https://www.bing.com',
        $session_entry_referring_domain: 'www.bing.com',
        $session_entry_pathname: '/ar/search',
        $search_engine: 'bing',
        first_touch_campaign: 'spring',
        first_touch_referrer_domain: 'l.facebook.com',
      },
      $set_once: {
        $initial_current_url: 'https://vet.example/',
        $initial_referrer: 'https://www.bing.com',
      },
    });
  });

  it('drops an address it cannot read rather than keep its query string', () => {
    expect(
      scrubCapture({ properties: { $current_url: 'https://[bad?email=a@b.co' } }).properties,
    ).toEqual({ $current_url: null });
  });
});

/** document.cookie as a browser keeps it: one jar, written one cookie at a time. */
class CookieJar {
  private readonly jar = new Map<string, string>();

  get cookie(): string {
    return [...this.jar].map(([name, value]) => `${name}=${value}`).join('; ');
  }

  set cookie(assignment: string) {
    const [pair = '', ...attributes] = assignment.split(';').map((part) => part.trim());
    const at = pair.indexOf('=');
    const name = pair.slice(0, at);
    if (attributes.includes('Max-Age=0')) this.jar.delete(name);
    else this.jar.set(name, pair.slice(at + 1));
  }
}

interface FakePostHog {
  capture: ReturnType<typeof vi.fn>;
  identify: ReturnType<typeof vi.fn>;
  reset: ReturnType<typeof vi.fn>;
  opt_out_capturing: ReturnType<typeof vi.fn>;
  opt_in_capturing: ReturnType<typeof vi.fn>;
  has_opted_out_capturing: () => boolean;
  get_distinct_id: () => string;
  get_property: (name: string) => unknown;
}

const posthog = vi.hoisted(() => ({ current: undefined as FakePostHog | undefined }));
const started = vi.hoisted(() => ({ settings: [] as unknown[], firstTouch: [] as unknown[] }));

vi.mock('../src/lib/analytics/posthog', () => ({
  startPostHog: (settings: unknown, firstTouch: unknown) => {
    started.settings.push(settings);
    started.firstTouch.push(firstTouch);
    return posthog.current;
  },
}));

function fakePostHog(): FakePostHog {
  let distinctId = 'anonymous-1';
  let identified = false;
  let optedOut = false;
  const fake: FakePostHog = {
    capture: vi.fn(),
    identify: vi.fn((id: string) => {
      distinctId = id;
      identified = true;
    }),
    reset: vi.fn(() => {
      distinctId = 'anonymous-2';
      identified = false;
    }),
    opt_out_capturing: vi.fn(() => {
      optedOut = true;
    }),
    opt_in_capturing: vi.fn(() => {
      optedOut = false;
    }),
    has_opted_out_capturing: () => optedOut,
    get_distinct_id: () => distinctId,
    get_property: (name) => (name === '$user_state' && identified ? 'identified' : 'anonymous'),
  };
  return fake;
}

const settings = { key: KEY, host: 'https://e.vet.example' };

describe('the browser wrapper', () => {
  let cookies: CookieJar;

  beforeEach(() => {
    vi.resetModules();
    cookies = new CookieJar();
    posthog.current = fakePostHog();
    started.settings.length = 0;
    started.firstTouch.length = 0;
    vi.stubGlobal('window', {
      location: {
        href: 'https://vet.example/ar/products/amoxicillin?utm_source=Facebook&utm_medium=cpc&utm_campaign=launch',
        protocol: 'https:',
      },
    });
    vi.stubGlobal('document', {
      referrer: 'https://l.facebook.com/l.php?u=whatever',
      get cookie() {
        return cookies.cookie;
      },
      set cookie(value: string) {
        cookies.cookie = value;
      },
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const loadWrapper = () => import('../src/lib/analytics/client');
  const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

  it('sends nothing and keeps nothing when the visitor refuses', async () => {
    const { configureAnalytics, rememberLanding, track } = await loadWrapper();
    rememberLanding();
    track('product_viewed', { product_id: 'p1' });
    configureAnalytics({ settings, consent: false, userId: undefined });
    track('product_viewed', { product_id: 'p2' });
    await settle();
    expect(started.settings).toEqual([]);
    expect(cookies.cookie).toBe('');
  });

  it('after acceptance loads PostHog, keeps the first touch and sends what waited', async () => {
    const { configureAnalytics, rememberLanding, track } = await loadWrapper();
    rememberLanding();
    // A child's effect runs before the provider's: the event waits for the answer.
    track('product_viewed', { product_id: 'p1' });
    configureAnalytics({ settings, consent: true, userId: 'user-1' });
    track('cart_item_added', { product_id: 'p1', offer_id: 'o1', quantity: 2 });
    await settle();
    expect(started.settings).toEqual([settings]);
    const firstTouch = {
      source: 'facebook',
      medium: 'cpc',
      campaign: 'launch',
      referrerDomain: 'l.facebook.com',
    };
    expect(started.firstTouch).toEqual([firstTouch]);
    expect(readFirstTouchCookie(cookies.cookie)).toEqual(firstTouch);
    expect(posthog.current?.identify).toHaveBeenCalledWith('user-1');
    expect(posthog.current?.capture.mock.calls).toEqual([
      ['product_viewed', { product_id: 'p1' }],
      ['cart_item_added', { product_id: 'p1', offer_id: 'o1', quantity: 2 }],
    ]);

    // Signing out resets PostHog to a new anonymous id; a later refusal stops it.
    configureAnalytics({ settings, consent: true, userId: undefined });
    expect(posthog.current?.reset).toHaveBeenCalledTimes(1);
    configureAnalytics({ settings, consent: false, userId: undefined });
    expect(posthog.current?.opt_out_capturing).toHaveBeenCalledTimes(1);
    expect(hasFirstTouchCookie(cookies.cookie)).toBe(false);
    track('product_viewed', { product_id: 'p3' });
    expect(posthog.current?.capture).toHaveBeenCalledTimes(2);
  });

  it('keeps the first touch of an earlier visit, and keeps it without PostHog too', async () => {
    cookies.cookie = firstTouchCookie(
      { source: 'google', medium: null, campaign: null, referrerDomain: null },
      true,
    );
    const { configureAnalytics, rememberLanding, track } = await loadWrapper();
    rememberLanding();
    track('product_viewed', { product_id: 'p1' });
    configureAnalytics({ settings: undefined, consent: true, userId: undefined });
    await settle();
    expect(started.settings).toEqual([]);
    expect(readFirstTouchCookie(cookies.cookie)?.source).toBe('google');
  });
});

describe('the view beacon body', () => {
  const streamed = (chunks: string[]) =>
    new Request('https://vet.example/v1/product-views', {
      method: 'POST',
      body: new ReadableStream<Uint8Array>({
        start(controller) {
          for (const chunk of chunks) controller.enqueue(new TextEncoder().encode(chunk));
          controller.close();
        },
      }),
      duplex: 'half',
    } as RequestInit & { duplex: 'half' });

  it('reads a small body, chunked or not', async () => {
    expect(await boundedText(streamed(['{"productId":', '"x"}']), 1024)).toBe('{"productId":"x"}');
    expect(await boundedText(new Request('https://vet.example', { method: 'POST' }), 1024)).toBe(
      '',
    );
  });

  it('stops reading a chunked body without a length once it passes the limit', async () => {
    expect(await boundedText(streamed(['a'.repeat(600), 'b'.repeat(600)]), 1024)).toBeUndefined();
  });
});
