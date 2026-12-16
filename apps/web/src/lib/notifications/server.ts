import 'server-only';
import { cache } from 'react';
import type { Locale } from '@/i18n/routing';
import { orSignIn } from '@/lib/account/server';
import { requireStaff } from '@/lib/admin/server';
import type { ApiClient } from '@/lib/api/client';
import { unwrap } from '@/lib/api/problem';
import { serverApi } from '@/lib/api/server';
import { orNotFound } from '@/lib/catalog/server';
import {
  type Delivery,
  type DeliveryFilter,
  deliveriesPath,
  deliveryPath,
  type NotificationTemplate,
  notificationsPath,
  type TemplateKey,
  templatePath,
} from './forms';

async function staffApi(locale: Locale, path: string): Promise<ApiClient> {
  await requireStaff(locale, path);
  return serverApi({ lang: locale });
}

/** Every template, in the API's order (the kinds the code knows). */
export async function loadTemplates(locale: Locale): Promise<NotificationTemplate[]> {
  const path = notificationsPath();
  const api = await staffApi(locale, path);
  const { templates } = await orSignIn(
    locale,
    path,
    unwrap(api.GET('/v1/admin/notifications/templates')),
  );
  return templates;
}

export const loadTemplate = cache(
  async (locale: Locale, key: TemplateKey): Promise<NotificationTemplate> => {
    const path = templatePath(key);
    const api = await staffApi(locale, path);
    return orSignIn(
      locale,
      path,
      orNotFound(
        unwrap(api.GET('/v1/admin/notifications/templates/{key}', { params: { path: { key } } })),
      ),
    );
  },
);

export interface DeliveryPage {
  readonly deliveries: Delivery[];
  readonly nextCursor: string | null;
}

/** One page of the delivery log, newest first; `nextCursor` is the `before` of the next page. */
export async function loadDeliveries(
  locale: Locale,
  filter: DeliveryFilter,
): Promise<DeliveryPage> {
  const path = deliveriesPath();
  const api = await staffApi(locale, path);
  return orSignIn(
    locale,
    path,
    unwrap(api.GET('/v1/admin/notifications/deliveries', { params: { query: filter } })),
  );
}

export const loadDelivery = cache(async (locale: Locale, deliveryId: string): Promise<Delivery> => {
  const path = deliveryPath(deliveryId);
  const api = await staffApi(locale, path);
  return orSignIn(
    locale,
    path,
    orNotFound(
      unwrap(
        api.GET('/v1/admin/notifications/deliveries/{deliveryId}', {
          params: { path: { deliveryId } },
        }),
      ),
    ),
  );
});
