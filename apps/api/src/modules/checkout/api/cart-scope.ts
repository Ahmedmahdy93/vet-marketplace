import { Inject, Injectable } from '@nestjs/common';
import type { Language } from '@vet/i18n';
import { PinoLogger } from 'nestjs-pino';
import type { Principal } from '../../../shared/auth/principal.js';
import { CurrentContext } from '../../../shared/context/work-context.js';
import type { CartActor } from '../application/carts.js';
import {
  LANGUAGE_ORDER,
  type LanguageOrder,
  ORGANIZATION_ACCESS,
  type OrganizationAccessPort,
} from '../application/ports.js';

/**
 * Enters an organization for the rest of the request through Organizations' membership check
 * (404 for a stranger): every member has a cart there and may check it out. Also answers the
 * request's language and the order its product names follow.
 */
@Injectable()
export class CartScope {
  constructor(
    @Inject(ORGANIZATION_ACCESS) private readonly organizations: OrganizationAccessPort,
    @Inject(LANGUAGE_ORDER) private readonly languages: LanguageOrder,
    private readonly context: CurrentContext,
    private readonly logger: PinoLogger,
  ) {}

  async enter(principal: Principal, organizationId: string): Promise<CartActor> {
    await this.organizations.require(principal, organizationId);
    this.context.setOrganization(organizationId);
    this.logger.assign({ orgId: organizationId });
    return { organizationId, userId: principal.userId };
  }

  language(): Language {
    return this.context.get()?.language ?? 'ar';
  }

  /** The languages to try for a product name, the request's first. */
  languageOrder(): Promise<readonly string[]> {
    return this.languages.order(this.language());
  }
}
