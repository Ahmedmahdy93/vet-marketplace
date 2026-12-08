import { describe, expect, it } from 'vitest';
import type { DiscoveryService } from '@nestjs/core';
import type { DomainEvent } from './envelope.js';
import { SubscriptionRegistry } from './subscription-registry.js';

class Handler {
  readonly seen: DomainEvent[] = [];

  async handle(event: DomainEvent): Promise<void> {
    this.seen.push(event);
    await Promise.resolve();
  }
}

const discovery = {} as DiscoveryService;

describe('SubscriptionRegistry', () => {
  it('routes an event type to the consumers that handle it, wildcard included', () => {
    const registry = new SubscriptionRegistry(discovery);
    const payments = new Handler();
    const archive = new Handler();
    const notifications = new Handler();
    registry.register('payments', ['orders.OrderPlaced'], payments);
    registry.register('analytics', '*', archive);
    registry.register(
      'notifications',
      ['orders.OrderPlaced', 'orders.OrderShipped'],
      notifications,
    );

    expect(registry.consumers()).toEqual(['payments', 'analytics', 'notifications']);
    expect(registry.consumersOf('orders.OrderPlaced')).toEqual([
      'payments',
      'analytics',
      'notifications',
    ]);
    expect(registry.consumersOf('orders.OrderShipped')).toEqual(['analytics', 'notifications']);
    expect(registry.consumersOf('catalog.ProductChanged')).toEqual(['analytics']);
    expect(registry.handlersFor('notifications', 'orders.OrderShipped')).toEqual([notifications]);
    expect(registry.handlersFor('analytics', 'catalog.ProductChanged')).toEqual([archive]);
    expect(registry.handlersFor('payments', 'orders.OrderShipped')).toEqual([]);
  });

  it('refuses a consumer that is not a module, an empty subscription and a malformed type', () => {
    const registry = new SubscriptionRegistry(discovery);
    expect(() => {
      registry.register('billing', ['orders.OrderPlaced'], new Handler());
    }).toThrow('not a module');
    expect(() => {
      registry.register('payments', [], new Handler());
    }).toThrow('no event');
    expect(() => {
      registry.register('payments', ['OrderPlaced'], new Handler());
    }).toThrow('<module>.<EventName>');
  });
});
