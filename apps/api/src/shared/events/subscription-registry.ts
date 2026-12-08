import { Injectable, type OnModuleInit } from '@nestjs/common';
import { DiscoveryService } from '@nestjs/core';
import { isModuleSchema } from '../database/module-schemas.js';
import { EVENT_TYPE_PATTERN } from './envelope.js';
import { type EventHandler, Subscribes } from './event-handler.js';

const EVERY_EVENT = '*';
/** `*.AuditRecorded`: that event from every module. */
const EVERY_MODULE_PATTERN = /^\*\.[A-Z][A-Za-z0-9]*$/;

/**
 * Which consumer handles which event type, found from every provider decorated with
 * `@Subscribes` when the application starts. Both processes build it: the API to know the
 * consumers of a transient event, the worker to run the handlers.
 */
@Injectable()
export class SubscriptionRegistry implements OnModuleInit {
  /** consumer → event type (or `*`) → handlers, in discovery order. */
  private readonly handlers = new Map<string, Map<string, EventHandler[]>>();

  constructor(private readonly discovery: DiscoveryService) {}

  onModuleInit(): void {
    for (const wrapper of this.discovery.getProviders({ metadataKey: Subscribes.KEY })) {
      const options = this.discovery.getMetadataByDecorator(Subscribes, wrapper);
      if (options === undefined) continue;
      const handler: unknown = wrapper.instance;
      const name: string = typeof wrapper.name === 'string' ? wrapper.name : 'A provider';
      if (!isEventHandler(handler)) {
        throw new Error(`${name} is decorated with @Subscribes but has no handle(event) method`);
      }
      this.register(options.consumer, options.events, handler, name);
    }
  }

  /** Registers a handler by hand; tests and the registry itself use it. */
  register(
    consumer: string,
    events: readonly string[] | '*',
    handler: EventHandler,
    name = handler.constructor.name,
  ): void {
    if (!isModuleSchema(consumer)) {
      throw new Error(`${name} subscribes as consumer ${consumer}, which is not a module`);
    }
    const types = events === EVERY_EVENT ? [EVERY_EVENT] : events;
    if (types.length === 0) throw new Error(`${name} subscribes to no event`);
    const byType = this.handlers.get(consumer) ?? new Map<string, EventHandler[]>();
    this.handlers.set(consumer, byType);
    for (const type of types) {
      if (
        type !== EVERY_EVENT &&
        !EVENT_TYPE_PATTERN.test(type) &&
        !EVERY_MODULE_PATTERN.test(type)
      ) {
        throw new Error(
          `${name} subscribes to ${type}, which is not <module>.<EventName> or *.<EventName>`,
        );
      }
      const list = byType.get(type) ?? [];
      list.push(handler);
      byType.set(type, list);
    }
  }

  /** Every consumer with at least one handler: the worker runs one queue per entry. */
  consumers(): string[] {
    return [...this.handlers.keys()];
  }

  /** The consumers an event of `type` must reach. */
  consumersOf(type: string): string[] {
    return this.consumers().filter((consumer) => this.handlersFor(consumer, type).length > 0);
  }

  handlersFor(consumer: string, type: string): EventHandler[] {
    const byType = this.handlers.get(consumer);
    if (byType === undefined) return [];
    const dot = type.indexOf('.');
    const fromEveryModule = dot === -1 ? [] : (byType.get(`*${type.slice(dot)}`) ?? []);
    return [...(byType.get(type) ?? []), ...fromEveryModule, ...(byType.get(EVERY_EVENT) ?? [])];
  }
}

function isEventHandler(value: unknown): value is EventHandler {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { handle?: unknown }).handle === 'function'
  );
}
