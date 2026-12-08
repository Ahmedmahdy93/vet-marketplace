'use server';

import { hasLocale } from 'next-intl';
import { revalidatePath } from 'next/cache';
import { redirect } from '@/i18n/navigation';
import { type Locale, routing } from '@/i18n/routing';
import { ApiError, type Problem, unwrap } from '@/lib/api/problem';
import type { components } from '@/lib/api/schema';
import { serverApi } from '@/lib/api/server';
import { failed, type FormStatus, text } from '@/lib/forms';
import { versionFrom } from '@/lib/organizations/forms';
import {
  catalogPath,
  createTermBody,
  IMAGE_TYPES,
  languagesFrom,
  MAX_IMAGE_BYTES,
  productBody,
  type ProductFormValues,
  productsPath,
  productValuesFrom,
  type TermFormValues,
  type TermKind,
  termsPath,
  termValuesFrom,
  updateTermBody,
} from './forms';

type UploadPolicy = components['schemas']['UploadPolicy'];

const asLocale = (locale: string): Locale =>
  hasLocale(routing.locales, locale) ? locale : routing.defaultLocale;

/** Every catalog page shows fresh data after a change. */
const refresh = (lang: Locale) => {
  revalidatePath(`/${lang}${catalogPath()}`, 'layout');
};

const productParams = (id: string) => ({ params: { path: { id } } });

// Terms

/** Creates a term and lands on its page, or saves one in place. */
export async function saveTerm(
  locale: string,
  kind: TermKind,
  termId: string | null,
  _previous: FormStatus<TermFormValues>,
  formData: FormData,
): Promise<FormStatus<TermFormValues>> {
  const lang = asLocale(locale);
  const values = termValuesFrom(formData, languagesFrom(formData));
  let createdId: string | undefined;
  try {
    const api = await serverApi({ lang });
    if (termId === null) {
      const term = await unwrap(
        api.POST('/v1/admin/catalog/terms/{kind}', {
          params: { path: { kind } },
          body: createTermBody(kind, values),
        }),
      );
      createdId = term.id;
    } else {
      await unwrap(
        api.PUT('/v1/admin/catalog/terms/{kind}/{id}', {
          params: { path: { kind, id: termId } },
          body: updateTermBody(kind, values, versionFrom(formData.get('version'))),
        }),
      );
    }
  } catch (error) {
    return failed(error, values);
  }
  refresh(lang);
  if (createdId !== undefined) {
    return redirect({ href: termsPath(kind, `/${createdId}`), locale: lang });
  }
  return { status: 'success', values };
}

export async function deleteTerm(
  locale: string,
  kind: TermKind,
  termId: string,
): Promise<FormStatus> {
  const lang = asLocale(locale);
  try {
    const api = await serverApi({ lang });
    await unwrap(
      api.DELETE('/v1/admin/catalog/terms/{kind}/{id}', {
        params: { path: { kind, id: termId } },
      }),
    );
  } catch (error) {
    return failed(error, {});
  }
  refresh(lang);
  return redirect({ href: termsPath(kind), locale: lang });
}

export type LaunchTermsValues = Record<'created' | 'existing', string>;

/** Loads the spec's launch list once; running it again changes nothing. */
export async function loadLaunchTerms(locale: string): Promise<FormStatus<LaunchTermsValues>> {
  const lang = asLocale(locale);
  let result: { created: number; existing: number };
  try {
    const api = await serverApi({ lang });
    result = await unwrap(api.POST('/v1/admin/catalog/launch-terms'));
  } catch (error) {
    return failed(error, {});
  }
  refresh(lang);
  return {
    status: 'success',
    values: { created: String(result.created), existing: String(result.existing) },
  };
}

// Products

/** Creates a product as a draft and lands on its page, or saves one in place. */
export async function saveProduct(
  locale: string,
  productId: string | null,
  _previous: FormStatus<ProductFormValues>,
  formData: FormData,
): Promise<FormStatus<ProductFormValues>> {
  const lang = asLocale(locale);
  const values = productValuesFrom(formData, languagesFrom(formData));
  let createdId: string | undefined;
  try {
    const api = await serverApi({ lang });
    if (productId === null) {
      const product = await unwrap(
        api.POST('/v1/admin/catalog/products', { body: productBody(values) }),
      );
      createdId = product.id;
    } else {
      await unwrap(
        api.PUT('/v1/admin/catalog/products/{id}', {
          ...productParams(productId),
          body: { version: versionFrom(formData.get('version')), ...productBody(values) },
        }),
      );
    }
  } catch (error) {
    return failed(error, values);
  }
  refresh(lang);
  if (createdId !== undefined) {
    return redirect({ href: productsPath(`/${createdId}`), locale: lang });
  }
  return { status: 'success', values };
}

async function productStep(
  locale: string,
  step: (api: Awaited<ReturnType<typeof serverApi>>) => Promise<unknown>,
): Promise<FormStatus> {
  const lang = asLocale(locale);
  try {
    const api = await serverApi({ lang });
    await step(api);
  } catch (error) {
    return failed(error, {});
  }
  refresh(lang);
  return { status: 'success' };
}

export async function publishProduct(
  locale: string,
  productId: string,
  version: number,
): Promise<FormStatus> {
  return productStep(locale, (api) =>
    unwrap(
      api.POST('/v1/admin/catalog/products/{id}/publish', {
        ...productParams(productId),
        body: { version },
      }),
    ),
  );
}

export async function unpublishProduct(
  locale: string,
  productId: string,
  version: number,
): Promise<FormStatus> {
  return productStep(locale, (api) =>
    unwrap(
      api.POST('/v1/admin/catalog/products/{id}/unpublish', {
        ...productParams(productId),
        body: { version },
      }),
    ),
  );
}

export async function deleteProduct(locale: string, productId: string): Promise<FormStatus> {
  const lang = asLocale(locale);
  try {
    const api = await serverApi({ lang });
    await unwrap(api.DELETE('/v1/admin/catalog/products/{id}', productParams(productId)));
  } catch (error) {
    return failed(error, {});
  }
  refresh(lang);
  return redirect({ href: productsPath(), locale: lang });
}

/** Attaches a file the browser has already put in the bucket; `uploadKey` is the policy's key. */
export async function attachProductImage(
  locale: string,
  productId: string,
  _previous: FormStatus,
  formData: FormData,
): Promise<FormStatus> {
  const uploadKey = text(formData, 'uploadKey');
  return productStep(locale, (api) =>
    unwrap(
      api.POST('/v1/admin/catalog/products/{id}/images', {
        ...productParams(productId),
        body: { uploadKey },
      }),
    ),
  );
}

export async function removeProductImage(
  locale: string,
  productId: string,
  imageId: string,
): Promise<FormStatus> {
  return productStep(locale, (api) =>
    unwrap(
      api.DELETE('/v1/admin/catalog/products/{id}/images/{imageId}', {
        params: { path: { id: productId, imageId } },
      }),
    ),
  );
}

export async function reorderProductImages(
  locale: string,
  productId: string,
  imageIds: readonly string[],
): Promise<FormStatus> {
  return productStep(locale, (api) =>
    unwrap(
      api.PUT('/v1/admin/catalog/products/{id}/images', {
        ...productParams(productId),
        body: { imageIds: [...imageIds] },
      }),
    ),
  );
}

export type UploadRequest =
  | { readonly ok: true; readonly policy: UploadPolicy }
  | { readonly ok: false; readonly problem: Problem };

/**
 * A signed policy for one product image, for the browser to POST the file straight to the
 * bucket: the file never passes through the web server or the API. Called from the uploader,
 * not from a form, so it answers a plain result instead of a FormStatus.
 */
export async function requestImageUpload(
  locale: string,
  contentType: string,
  sizeBytes: number,
): Promise<UploadRequest> {
  const lang = asLocale(locale);
  if (
    !(IMAGE_TYPES as readonly string[]).includes(contentType) ||
    !Number.isInteger(sizeBytes) ||
    sizeBytes <= 0 ||
    sizeBytes > MAX_IMAGE_BYTES
  ) {
    return { ok: false, problem: { status: 422, code: 'uploads.unsupported_content_type' } };
  }
  try {
    const api = await serverApi({ lang });
    const policy = await unwrap(
      api.POST('/v1/uploads', { body: { kind: 'product_image', contentType, sizeBytes } }),
    );
    return { ok: true, policy };
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    return { ok: false, problem: error.problem };
  }
}
