import { describe, expect, expectTypeOf, it } from 'vitest';
import {
  CLIENT_EVENT_NAMES,
  type ClientEventName,
  isClientEventName,
  isServerEventName,
  SERVER_EVENT_NAMES,
  type ServerEventName,
  type Track,
} from './events.js';

describe('the event catalog', () => {
  it('lists every event once, and no name on both sides', () => {
    expect(new Set(CLIENT_EVENT_NAMES).size).toBe(CLIENT_EVENT_NAMES.length);
    expect(new Set(SERVER_EVENT_NAMES).size).toBe(SERVER_EVENT_NAMES.length);
    for (const name of CLIENT_EVENT_NAMES) expect(isServerEventName(name)).toBe(false);
    for (const name of SERVER_EVENT_NAMES) expect(isClientEventName(name)).toBe(false);
  });

  it('names events in past-tense snake_case', () => {
    for (const name of [...CLIENT_EVENT_NAMES, ...SERVER_EVENT_NAMES]) {
      expect(name).toMatch(/^[a-z]+(_[a-z]+)+$/u);
    }
  });

  it('keeps order events out of the browser at build time', () => {
    expectTypeOf<'checkout_completed'>().not.toExtend<ClientEventName>();
    expectTypeOf<'quote_accepted'>().not.toExtend<ClientEventName>();
    expectTypeOf<'user_registered'>().not.toExtend<ClientEventName>();
    expectTypeOf<'checkout_completed'>().toExtend<ServerEventName>();
    const track: Track = () => undefined;
    track('product_viewed', { product_id: 'p' });
    // @ts-expect-error a server event cannot be sent from the browser
    track('checkout_completed', { checkout_id: 'c' });
    // @ts-expect-error unknown names do not compile
    track('page_scrolled', {});
    // @ts-expect-error properties are checked too
    track('product_viewed', { product_id: 'p', amount: '10.00' });
  });
});
