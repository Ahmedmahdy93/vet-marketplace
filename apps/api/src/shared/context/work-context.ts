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
  /** `web`, `ios` or `android`, from the client's User-Agent or app header, later. */
  readonly platform?: string | undefined;
  readonly appVersion?: string | undefined;
}

/** The key under which the context travels in the nestjs-cls store. */
export const WORK_CONTEXT = 'workContext';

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
