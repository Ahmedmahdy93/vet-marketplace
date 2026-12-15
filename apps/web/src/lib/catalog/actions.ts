'use server';

import { hasLocale } from 'next-intl';
import { revalidatePath } from 'next/cache';
import { redirect } from '@/i18n/navigation';
import { type Locale, routing } from '@/i18n/routing';
import { ApiError, unwrap } from '@/lib/api/problem';
import { serverApi } from '@/lib/api/server';
import type { ImportOutcome } from '@/lib/csv-import';
import { failed, type FormStatus, text, textValues } from '@/lib/forms';
import { versionFrom } from '@/lib/organizations/forms';
import type { UploadRequest } from '@/lib/uploads/request';
import { requestUpload } from '@/lib/uploads/server';
import {
  CSV_TYPES,
  type ImportResult,
  isImportMode,
  isImportTarget,
  MAX_IMPORT_BYTES,
} from './csv';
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
import {
  approvalBody,
  type ApprovalValues,
  approvalValuesFrom,
  rejectBody,
  type RejectionValues,
} from './ops';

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

/** The policy for one product image. */
export async function requestImageUpload(
  locale: string,
  contentType: string,
  sizeBytes: number,
): Promise<UploadRequest> {
  return requestUpload(
    asLocale(locale),
    'product_image',
    IMAGE_TYPES,
    MAX_IMAGE_BYTES,
    contentType,
    sizeBytes,
  );
}

/** The policy for one CSV file the catalog import reads back from the bucket. */
export async function requestImportUpload(
  locale: string,
  contentType: string,
  sizeBytes: number,
): Promise<UploadRequest> {
  return requestUpload(
    asLocale(locale),
    'catalog_import',
    CSV_TYPES,
    MAX_IMPORT_BYTES,
    contentType,
    sizeBytes,
  );
}

/**
 * Runs the import of an uploaded file: products or one kind of term, checked only (`validate`) or
 * saved (`apply`). The API's row-and-column errors come back in the problem for the screen's table.
 */
export async function runImport(
  locale: string,
  target: string,
  uploadKey: string,
  mode: string,
): Promise<ImportOutcome<ImportResult>> {
  const lang = asLocale(locale);
  if (!isImportTarget(target) || !isImportMode(mode)) {
    return { ok: false, problem: { status: 422, code: 'common.validation_failed' } };
  }
  try {
    const api = await serverApi({ lang });
    const body = { uploadKey, mode };
    const result =
      target === 'products'
        ? await unwrap(api.POST('/v1/admin/catalog/imports/products', { body }))
        : await unwrap(
            api.POST('/v1/admin/catalog/imports/terms/{kind}', {
              params: { path: { kind: target } },
              body,
            }),
          );
    if (mode === 'apply') refresh(lang);
    return { ok: true, result };
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    return { ok: false, problem: error.problem };
  }
}

// Duplicates

/** Marks two products as different, so the finder stops listing the pair. */
export async function dismissDuplicates(
  locale: string,
  productId: string,
  otherId: string,
): Promise<FormStatus> {
  const lang = asLocale(locale);
  try {
    const api = await serverApi({ lang });
    await unwrap(
      api.PUT('/v1/admin/catalog/duplicates/dismissals/{productId}/{otherId}', {
        params: { path: { productId, otherId } },
      }),
    );
  } catch (error) {
    return failed(error, {});
  }
  refresh(lang);
  return { status: 'success' };
}

/**
 * Folds the duplicate into the survivor, which keeps everything it has and takes the rest, and
 * lands on the survivor's page, where the result can be checked.
 */
export async function mergeProducts(
  locale: string,
  survivorId: string,
  duplicateId: string,
  version: number,
  duplicateVersion: number,
): Promise<FormStatus> {
  const lang = asLocale(locale);
  try {
    const api = await serverApi({ lang });
    await unwrap(
      api.POST('/v1/admin/catalog/products/{id}/merge', {
        ...productParams(survivorId),
        body: { duplicateId, version, duplicateVersion },
      }),
    );
  } catch (error) {
    return failed(error, {});
  }
  refresh(lang);
  return redirect({ href: productsPath(`/${survivorId}`), locale: lang });
}

// Product requests

/** Approves a request: links the product chosen, or creates a draft from it, and lands on that product. */
export async function approveProductRequest(
  locale: string,
  requestId: string,
  languages: readonly string[],
  _previous: FormStatus<ApprovalValues>,
  formData: FormData,
): Promise<FormStatus<ApprovalValues>> {
  const lang = asLocale(locale);
  const values = approvalValuesFrom(formData, languages);
  let productId: string;
  try {
    const api = await serverApi({ lang });
    const result = await unwrap(
      api.POST('/v1/admin/catalog/product-requests/{id}/approve', {
        params: { path: { id: requestId } },
        body: approvalBody(values, languages, versionFrom(formData.get('version'))),
      }),
    );
    productId = result.product.id;
  } catch (error) {
    return failed(error, values);
  }
  refresh(lang);
  return redirect({ href: productsPath(`/${productId}`), locale: lang });
}

/** Declines a request with the reason the seller reads; the page shows the decision. */
export async function rejectProductRequest(
  locale: string,
  requestId: string,
  _previous: FormStatus<RejectionValues>,
  formData: FormData,
): Promise<FormStatus<RejectionValues>> {
  const lang = asLocale(locale);
  const values = textValues(formData, ['reason']);
  try {
    const api = await serverApi({ lang });
    await unwrap(
      api.POST('/v1/admin/catalog/product-requests/{id}/reject', {
        params: { path: { id: requestId } },
        body: rejectBody(values, versionFrom(formData.get('version'))),
      }),
    );
  } catch (error) {
    return failed(error, values);
  }
  refresh(lang);
  return { status: 'success' };
}
