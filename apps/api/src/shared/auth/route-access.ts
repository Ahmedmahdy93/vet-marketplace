import type { INestApplication, Type } from '@nestjs/common';
import { PATH_METADATA } from '@nestjs/common/constants.js';
import { MetadataScanner, ModulesContainer, Reflector } from '@nestjs/core';
import { IS_PUBLIC, REQUIRED_ROLE } from './decorators.js';
import type { StaffRole } from './principal.js';

/** Who may call a route: anyone, anyone signed in, or staff holding the role (`admin` covers `ops`). */
export type RouteAccess = 'public' | 'signed-in' | StaffRole;

/** A handler and its controller, in the order the Reflector reads them (the handler's own wins). */
type MetadataTargets = Parameters<Reflector['getAllAndOverride']>[1];

/**
 * Who may call a handler, from the metadata `@Public()` and `@Roles()` leave on it or its
 * controller. The AuthGuard enforces exactly this, and the OpenAPI document states it as
 * `x-access`, so the contract and the guard cannot drift apart.
 */
export function accessOf(reflector: Reflector, targets: MetadataTargets): RouteAccess {
  if (reflector.getAllAndOverride<boolean | undefined>(IS_PUBLIC, targets) === true) {
    return 'public';
  }
  return reflector.getAllAndOverride<StaffRole | undefined>(REQUIRED_ROLE, targets) ?? 'signed-in';
}

export interface RouteHandler {
  /** The controller's class name, as `OrdersController`. */
  readonly controller: string;
  /** The handler's method name, inherited ones included. */
  readonly method: string;
  readonly access: RouteAccess;
}

/** Every route handler the app registered, with who may call it. */
export function routeHandlers(app: INestApplication): RouteHandler[] {
  const reflector = new Reflector();
  const scanner = new MetadataScanner();
  const handlers: RouteHandler[] = [];
  for (const module of app.get(ModulesContainer).values()) {
    for (const wrapper of module.controllers.values()) {
      const controller = wrapper.metatype as Type | null;
      if (controller === null) continue;
      const prototype = controller.prototype as Record<string, unknown>;
      for (const method of scanner.getAllMethodNames(prototype)) {
        const handler = prototype[method];
        if (typeof handler !== 'function') continue;
        // Only methods with a route decorator (@Get, @Post…) carry a path.
        if (Reflect.getMetadata(PATH_METADATA, handler) === undefined) continue;
        handlers.push({
          controller: controller.name,
          method,
          access: accessOf(reflector, [handler, controller]),
        });
      }
    }
  }
  return handlers;
}
