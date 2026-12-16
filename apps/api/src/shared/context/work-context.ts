import { Global, Injectable, Module } from '@nestjs/common';
import type { Language } from '@vet/i18n';
import { CLS_ID, ClsService } from 'nestjs-cls';

/**
 * What every piece of work carries: the request it serves, or the request that caused the event a
 * job is handling. It is what events record as their request context (architecture doc, "Modules
 * and boundaries"). Identity fills in the organization and the client once it exists.
 */
export interface WorkContext {
  /** The support code: X-Request-Id of the request, kept by every event and job that follows from it. */
  readonly requestId: string;
  readonly language: Language;
  readonly organizationId?: string | undefined;
  /** The seller the request acts for, once the Sellers module has checked the caller belongs to its team. */
  readonly sellerId?: string | undefined;
  /** `web`, `ios` or `android`: the X-Platform header the clients send. */
  readonly platform?: Platform | undefined;
  /** The X-App-Version header of the native apps. */
  readonly appVersion?: string | undefined;
}

/** Who is acting: the signed-in user, or nobody when the system acts (a job, a provider callback). */
export interface WorkActor {
  readonly userId: string;
}

/** The keys under which the context and the actor travel in the nestjs-cls store. */
export const WORK_CONTEXT = 'workContext';
export const WORK_ACTOR = 'workActor';

export const PLATFORMS = ['web', 'ios', 'android'] as const;
export type Platform = (typeof PLATFORMS)[number];

export function isPlatform(value: string): value is Platform {
  return (PLATFORMS as readonly string[]).includes(value);
}

/**
 * The context of whatever is being handled right now. The HTTP middleware stores it (see
 * DatabaseModule); a job calls `run` with the context its event carries.
 */
@Injectable()
export class CurrentContext {
  constructor(private readonly cls: ClsService) {}

  get(): WorkContext | undefined {
    if (!this.cls.isActive()) return undefined;
    return this.cls.get<WorkContext | undefined>(WORK_CONTEXT);
  }

  /** The signed-in user of this request, once the AuthGuard has checked the token. */
  actor(): WorkActor | undefined {
    if (!this.cls.isActive()) return undefined;
    return this.cls.get<WorkActor | undefined>(WORK_ACTOR);
  }

  setActor(actor: WorkActor): void {
    this.cls.set(WORK_ACTOR, actor);
  }

  /** Scopes the rest of the request to an organization, once its module has checked the caller belongs to it. */
  setOrganization(organizationId: string): void {
    const current = this.get();
    if (current !== undefined) this.cls.set(WORK_CONTEXT, { ...current, organizationId });
  }

  /** Scopes the rest of the request to a seller, once its module has checked the caller is on its team. */
  setSeller(sellerId: string): void {
    const current = this.get();
    if (current !== undefined) this.cls.set(WORK_CONTEXT, { ...current, sellerId });
  }

  /** Runs `work` with `context` as the current one. The request id becomes the CLS id, so logs carry it. */
  run<T>(context: WorkContext, work: () => Promise<T>): Promise<T> {
    return this.cls.run({ ifNested: 'inherit' }, async () => {
      this.cls.set(CLS_ID, context.requestId);
      this.cls.set(WORK_CONTEXT, context);
      return work();
    });
  }
}

@Global()
@Module({ providers: [CurrentContext], exports: [CurrentContext] })
export class WorkContextModule {}
