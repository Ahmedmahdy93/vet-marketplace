import { ProblemErrorSchema } from '@vet/contracts';
import { z } from 'zod';
import { uploadKeyPattern } from '../../../shared/storage/upload-kinds.js';
import { IMAGE_FETCH_STATUSES } from '../application/ports.js';
import { DEFAULT_MIN_SCORE, DUPLICATE_REASONS } from '../domain/duplicates.js';
import {
  MAX_REQUEST_BRAND_LENGTH,
  MAX_REQUEST_DETAILS_LENGTH,
  MAX_REQUEST_IMAGES,
  MAX_REQUEST_NAME_LENGTH,
  MAX_REQUEST_PACK_LENGTH,
  MAX_REQUEST_REASON_LENGTH,
  PRODUCT_REQUEST_STATUSES,
} from '../domain/product-request.js';
import {
  BARCODE_PATTERN,
  DISPENSING_CLASSES,
  MAX_PRODUCT_DESCRIPTION_LENGTH,
  MAX_PRODUCT_IMAGES,
  MAX_PRODUCT_NAME_LENGTH,
  MAX_STRENGTH_LENGTH,
  PRODUCT_STATUSES,
  STORAGE_CLASSES,
} from '../domain/product.js';
import { IMPORT_MODES } from '../application/import.js';
import { MAX_SLUG_LENGTH, SLUG_PATTERN } from '../domain/slug.js';
import { TERM_CODE_PATTERN, TERM_PATHS } from '../domain/term.js';

export const TermKindParam = z.enum(TERM_PATHS).meta({
  description:
    'The kind of term. Categories have a parent, a position, a description and a slug per language; brands a slug; species and pack units a code.',
});

export const TermIdParam = z.uuid();

const LanguageCode = z
  .string()
  .regex(/^[a-z]{2}$/)
  .meta({ description: 'A language code from GET /v1/languages.' });

const TermName = z.string().trim().min(1).max(160);

const TermSlug = z.string().max(MAX_SLUG_LENGTH).regex(SLUG_PATTERN).meta({
  description:
    'The address in this language: lowercase words joined by hyphens, Arabic words for Arabic. Made from the name when left out of a new translation; kept when left out of an existing one.',
});

export const TermTranslationRequest = z
  .strictObject({
    name: TermName,
    description: z
      .string()
      .trim()
      .min(1)
      .max(2000)
      .nullable()
      .optional()
      .meta({ description: 'Categories only. Null clears it.' }),
    slug: TermSlug.optional(),
  })
  .meta({ id: 'CatalogTermTranslationInput' });

const Translations = z
  .record(LanguageCode, TermTranslationRequest)
  .meta({ description: 'Keyed by language code.' });

const Position = z
  .int()
  .min(0)
  .max(1_000_000)
  .meta({ description: 'Categories: the order among siblings, lowest first.' });

export const CreateTermRequest = z
  .strictObject({
    code: z.string().regex(TERM_CODE_PATTERN).optional().meta({
      description: 'Species and pack units: a short stable code, such as dog or box.',
    }),
    parentId: z
      .uuid()
      .nullable()
      .optional()
      .meta({ description: 'Categories: a top-level category, or null for the top level.' }),
    position: Position.optional(),
    translations: Translations,
  })
  .meta({ description: 'A new term with its text in one or more languages.' });

export const UpdateTermRequest = z
  .strictObject({
    version: z
      .int()
      .min(1)
      .meta({ description: 'The version you read; 409 when it changed since.' }),
    parentId: z.uuid().nullable().optional(),
    position: Position.optional(),
    translations: Translations.optional().meta({
      description: 'The languages to write; the rest keep their rows.',
    }),
  })
  .meta({ description: 'What to change; a missing field keeps its value.' });

export const TermTranslationResponse = z
  .object({
    name: z.string(),
    description: z.string().nullable(),
    slug: z.string().nullable().meta({ description: 'The current address in this language.' }),
  })
  .meta({ id: 'CatalogTermTranslation' });

export const TermResponse = z
  .object({
    kind: z.enum(TERM_PATHS),
    id: z.uuid(),
    code: z.string().nullable(),
    parentId: z.uuid().nullable(),
    level: z.int().nullable(),
    position: z.int().nullable(),
    version: z.int().min(1),
    translations: z.record(LanguageCode, TermTranslationResponse),
    missingLanguages: z.array(z.string()).meta({
      description: 'The languages required for publishing that the term has no text in.',
    }),
    deletedAt: z.iso.datetime({ offset: true }).nullable(),
    createdAt: z.iso.datetime({ offset: true }),
    updatedAt: z.iso.datetime({ offset: true }),
    updatedBy: z.uuid().nullable().meta({ description: 'The staff user who last changed it.' }),
  })
  .meta({ id: 'CatalogTerm' });

export const TermListResponse = z.object({ terms: z.array(TermResponse) });

export const TermListQuery = z.strictObject({
  includeDeleted: z.stringbool().optional().meta({
    description: 'Categories and brands: also the deleted ones.',
  }),
  parentId: z.uuid().optional().meta({ description: "Categories: one parent's children." }),
  topLevel: z.stringbool().optional().meta({ description: 'Categories: the top level only.' }),
  missingLanguage: LanguageCode.optional().meta({
    description: 'Only terms with no text in this language.',
  }),
  q: z.string().trim().min(1).max(80).optional().meta({
    description: 'A piece of a name in any language, or of the code.',
  }),
});

export const LaunchTermsResponse = z
  .object({
    created: z.int(),
    existing: z.int().meta({ description: 'Already there, left as they are.' }),
  })
  .meta({ id: 'LaunchTermsResult' });

const resolvedFields = {
  id: z.uuid(),
  name: z.string(),
  language: LanguageCode.meta({
    description: 'The language of the text: the one asked for unless it fell back.',
  }),
};

export const CategoryChildResponse = z
  .object({
    ...resolvedFields,
    description: z.string().nullable(),
    slug: z.string().meta({ description: 'The address in `language`.' }),
    position: z.int(),
  })
  .meta({ id: 'CategoryChild' });

export const CategoryResponse = CategoryChildResponse.extend({
  children: z.array(CategoryChildResponse).meta({ description: 'By position.' }),
}).meta({ id: 'Category' });

export const CategoryTreeResponse = z.object({
  categories: z.array(CategoryResponse).meta({ description: 'Top-level categories by position.' }),
});

export const CategorySlugParam = z.string().min(1).max(MAX_SLUG_LENGTH);

/** A term another entity points at: enough for a link. */
const TermLink = z.object({ id: z.uuid(), name: z.string(), slug: z.string() });

export const CategoryDetailsResponse = CategoryChildResponse.extend({
  slugs: z.record(LanguageCode, z.string()).meta({
    description:
      'The current address in every language the category has text in, for hreflang alternates.',
  }),
  parent: TermLink.nullable().meta({ description: 'The top-level category of a sub-category.' }),
  children: z
    .array(CategoryChildResponse)
    .meta({ description: 'By position; none for a sub-category.' }),
}).meta({ id: 'CategoryDetails' });

export const BrandResponse = z
  .object({ ...resolvedFields, slug: z.string() })
  .meta({ id: 'Brand' });

export const BrandListResponse = z.object({
  brands: z.array(BrandResponse).meta({ description: 'Sorted by name in the response language.' }),
});

export const BrandSlugParam = z.string().min(1).max(MAX_SLUG_LENGTH);

export const BrandDetailsResponse = BrandResponse.extend({
  description: z.string().nullable(),
  slugs: z.record(LanguageCode, z.string()).meta({
    description:
      'The current address in every language the brand has text in, for hreflang alternates.',
  }),
}).meta({ id: 'BrandDetails' });

export const SpeciesResponse = z
  .object({ ...resolvedFields, code: z.string().meta({ description: 'Such as dog or poultry.' }) })
  .meta({ id: 'Species' });

export const SpeciesListResponse = z.object({ species: z.array(SpeciesResponse) });

// Products

export const ProductIdParam = z.uuid();
export const ProductSlugParam = z.string().min(1).max(MAX_SLUG_LENGTH);

const Version = z
  .int()
  .min(1)
  .meta({ description: 'The version you read; 409 when it changed since.' });

const Barcode = z
  .string()
  .regex(BARCODE_PATTERN)
  .meta({ description: 'A GTIN: 8, 12, 13 or 14 digits. Unique among live products.' });

const TaxCategory = z
  .string()
  .regex(/^[a-z][a-z_]{0,30}$/)
  .meta({ description: 'A tax category from GET /v1/admin/tax-rates.' });

const TermCode = z.string().regex(TERM_CODE_PATTERN);

export const ProductTranslationRequest = z
  .strictObject({
    name: z.string().trim().min(1).max(MAX_PRODUCT_NAME_LENGTH),
    description: z
      .string()
      .trim()
      .min(1)
      .max(MAX_PRODUCT_DESCRIPTION_LENGTH)
      .nullable()
      .optional()
      .meta({ description: 'Needed to publish. Null clears it.' }),
    slug: TermSlug.optional(),
  })
  .meta({ id: 'ProductTranslationInput' });

const ProductTranslations = z
  .record(LanguageCode, ProductTranslationRequest)
  .meta({ description: 'Keyed by language code.' });

export const ProductIngredientRequest = z
  .strictObject({
    ingredientId: z.uuid(),
    strength: z
      .string()
      .trim()
      .min(1)
      .max(MAX_STRENGTH_LENGTH)
      .nullable()
      .optional()
      .meta({ description: 'As printed on the pack, such as 200 mg.' }),
  })
  .meta({ id: 'ProductIngredientInput' });

const productFields = {
  brandId: z.uuid().nullable().optional(),
  manufacturerId: z.uuid().nullable().optional(),
  barcode: Barcode.nullable().optional(),
  packQuantity: z
    .int()
    .min(1)
    .max(1_000_000)
    .nullable()
    .optional()
    .meta({ description: 'With packUnitCode: the pack size, such as 100 ml. Needed to publish.' }),
  packUnitCode: TermCode.nullable().optional().meta({ description: 'A pack unit code.' }),
  dispensingClass: z
    .enum(DISPENSING_CLASSES)
    .optional()
    .meta({ description: 'otc unless the product is a regulated item.' }),
  storageClass: z.enum(STORAGE_CLASSES).optional(),
  taxCategory: TaxCategory.optional(),
  speciesCodes: z
    .array(TermCode)
    .max(50)
    .optional()
    .meta({ description: 'Replaces the list when given.' }),
  ingredients: z
    .array(ProductIngredientRequest)
    .max(20)
    .optional()
    .meta({ description: 'Replaces the list when given, in pack order.' }),
};

export const CreateProductRequest = z
  .strictObject({
    categoryId: z.uuid(),
    ...productFields,
    translations: ProductTranslations,
  })
  .meta({
    description:
      'A new product, as a draft, with its text in one or more languages. Classes default to otc and ambient, the tax category to standard.',
  });

export const UpdateProductRequest = z
  .strictObject({
    version: Version,
    categoryId: z.uuid().optional(),
    ...productFields,
    translations: ProductTranslations.optional().meta({
      description: 'The languages to write; the rest keep their rows.',
    }),
  })
  .meta({ description: 'What to change; a missing field keeps its value.' });

export const ProductVersionRequest = z.strictObject({ version: Version });

export const AttachProductImageRequest = z.strictObject({
  uploadKey: z
    .string()
    .regex(uploadKeyPattern('product_image'))
    .meta({ description: 'The key POST /v1/uploads gave for a product_image, once uploaded.' }),
});

export const ReorderProductImagesRequest = z.strictObject({
  imageIds: z
    .array(z.uuid())
    .max(MAX_PRODUCT_IMAGES)
    .meta({ description: 'Every image of the product, once each, in the new order.' }),
});

export const ProductImageResponse = z
  .object({
    id: z.uuid(),
    url: z.string().meta({ description: 'Where to fetch it; a signed link may expire.' }),
    contentType: z.string(),
    sizeBytes: z.int(),
    position: z.int(),
  })
  .meta({ id: 'ProductImage' });

export const ProductTranslationResponse = z
  .object({
    name: z.string(),
    description: z.string().nullable(),
    slug: z.string().meta({ description: 'The current address in this language.' }),
  })
  .meta({ id: 'ProductTranslation' });

export const ProductIngredientResponse = z
  .object({ ingredientId: z.uuid(), strength: z.string().nullable() })
  .meta({ id: 'ProductIngredient' });

export const AdminProductResponse = z
  .object({
    id: z.uuid(),
    status: z.enum(PRODUCT_STATUSES),
    categoryId: z.uuid(),
    brandId: z.uuid().nullable(),
    manufacturerId: z.uuid().nullable(),
    barcode: z.string().nullable(),
    packQuantity: z.int().nullable(),
    packUnitCode: z.string().nullable(),
    dispensingClass: z.enum(DISPENSING_CLASSES),
    storageClass: z.enum(STORAGE_CLASSES),
    taxCategory: z.string(),
    speciesCodes: z.array(z.string()),
    ingredients: z.array(ProductIngredientResponse).meta({ description: 'In pack order.' }),
    images: z
      .array(ProductImageResponse)
      .meta({ description: 'By position; the first is the main image.' }),
    translations: z.record(LanguageCode, ProductTranslationResponse),
    missingLanguages: z.array(z.string()).meta({
      description: 'The languages required for publishing that the product has no text in.',
    }),
    publishGaps: z.array(z.string()).meta({
      description:
        'JSON pointers of what publishing still needs, such as /translations/en/description; empty when it can go live.',
    }),
    version: z.int().min(1),
    publishedAt: z.iso.datetime({ offset: true }).nullable(),
    deletedAt: z.iso.datetime({ offset: true }).nullable(),
    mergedIntoId: z.uuid().nullable().meta({
      description:
        'For a deleted product: the product it was merged into, which now answers at its addresses.',
    }),
    createdAt: z.iso.datetime({ offset: true }),
    updatedAt: z.iso.datetime({ offset: true }),
    updatedBy: z.uuid().nullable().meta({ description: 'The staff user who last changed it.' }),
  })
  .meta({ id: 'CatalogProduct' });

export const MergeProductRequest = z
  .strictObject({
    duplicateId: z
      .uuid()
      .meta({ description: 'The product to fold into this one; it ends deleted, pointing here.' }),
    version: Version,
    duplicateVersion: z
      .int()
      .min(1)
      .meta({ description: "The duplicate's version you read; 409 when it changed since." }),
  })
  .meta({ description: 'Which product to merge into this one, with both versions as read.' });

export const ProductMergeResponse = z
  .object({
    product: AdminProductResponse.meta({
      description: 'The product that stays, with what it took over.',
    }),
    merged: AdminProductResponse.meta({
      description: 'The duplicate: deleted, with mergedIntoId.',
    }),
  })
  .meta({ id: 'ProductMergeResult' });

// Duplicates

export const DuplicateListQuery = z.strictObject({
  productId: z
    .uuid()
    .optional()
    .meta({ description: 'Only pairs with this product on either side.' }),
  minScore: z.coerce
    .number()
    .min(0)
    .max(1)
    .default(DEFAULT_MIN_SCORE)
    .meta({ description: 'Pairs scoring below this are left out. 0 to 1.' }),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const DuplicateProductResponse = z
  .object({
    id: z.uuid(),
    name: z.string(),
    language: LanguageCode.meta({
      description: 'The language of the name: the one asked for unless it fell back.',
    }),
    status: z.enum(PRODUCT_STATUSES),
    barcode: z.string().nullable(),
    categoryId: z.uuid(),
    brandId: z.uuid().nullable(),
    packQuantity: z.int().nullable(),
    packUnitCode: z.string().nullable(),
    image: z.string().nullable().meta({ description: 'The main image, if any.' }),
    version: z.int().min(1).meta({ description: 'What a merge sends for this product.' }),
    createdAt: z.iso.datetime({ offset: true }),
  })
  .meta({ id: 'DuplicateProduct' });

export const DuplicatePairResponse = z
  .object({
    product: DuplicateProductResponse,
    other: DuplicateProductResponse,
    score: z.number().meta({ description: '0 to 1: how alike the two look. 1 for the same name.' }),
    reasons: z.array(z.enum(DUPLICATE_REASONS)).meta({ description: 'What the two share.' }),
  })
  .meta({ id: 'DuplicatePair' });

export const DuplicateListResponse = z.object({
  pairs: z.array(DuplicatePairResponse).meta({ description: 'Best score first.' }),
  total: z.int().meta({ description: 'Pairs over minScore in all.' }),
  page: z.int(),
  limit: z.int(),
});

// Product requests

export const ProductRequestIdParam = z.uuid();
export const SellerIdParam = z.uuid();

export const CreateProductRequestRequest = z
  .strictObject({
    productName: z.string().trim().min(1).max(MAX_REQUEST_NAME_LENGTH),
    brandText: z
      .string()
      .trim()
      .min(1)
      .max(MAX_REQUEST_BRAND_LENGTH)
      .nullable()
      .optional()
      .meta({ description: 'The brand as printed on the pack.' }),
    barcode: Barcode.nullable().optional(),
    packText: z
      .string()
      .trim()
      .min(1)
      .max(MAX_REQUEST_PACK_LENGTH)
      .nullable()
      .optional()
      .meta({ description: 'The pack size as printed, such as "100 ml bottle".' }),
    categoryId: z
      .uuid()
      .nullable()
      .optional()
      .meta({ description: 'A category from the public tree, if you know it.' }),
    details: z.string().trim().min(1).max(MAX_REQUEST_DETAILS_LENGTH).nullable().optional().meta({
      description: 'Anything else staff should know: species, ingredients, a link to the maker.',
    }),
    imageKeys: z
      .array(z.string().regex(uploadKeyPattern('product_image')))
      .max(MAX_REQUEST_IMAGES)
      .optional()
      .meta({ description: 'Photos of the pack: keys of product_image uploads, once uploaded.' }),
  })
  .meta({
    id: 'ProductRequestInput',
    description:
      'A product the seller wants to list that the catalog does not have, in their own words.',
  });

export const ProductRequestResponse = z
  .object({
    id: z.uuid(),
    sellerId: z.uuid(),
    sellerName: z.string().nullable().meta({ description: "The seller's store name." }),
    requestedBy: z.uuid().meta({ description: 'The team member who asked.' }),
    status: z.enum(PRODUCT_REQUEST_STATUSES),
    productName: z.string(),
    nameLanguage: LanguageCode.meta({
      description: 'Detected from the script of the name; never translated.',
    }),
    brandText: z.string().nullable(),
    barcode: z.string().nullable(),
    packText: z.string().nullable(),
    categoryId: z.uuid().nullable(),
    details: z.string().nullable(),
    detailsLanguage: LanguageCode.nullable(),
    images: z
      .array(z.object({ key: z.string(), url: z.string() }))
      .meta({ description: 'Photos of the pack.' }),
    productId: z.uuid().nullable().meta({ description: 'Once approved: the product it is.' }),
    reason: z.string().nullable().meta({ description: 'Once rejected: why, for the seller.' }),
    decidedBy: z.uuid().nullable(),
    decidedAt: z.iso.datetime({ offset: true }).nullable(),
    version: z.int().min(1),
    createdAt: z.iso.datetime({ offset: true }),
    updatedAt: z.iso.datetime({ offset: true }),
  })
  .meta({ id: 'ProductRequest' });

export const ProductRequestListResponse = z.object({
  requests: z.array(ProductRequestResponse).meta({ description: 'Newest first.' }),
  nextCursor: z.string().nullable().meta({ description: 'Send as cursor for the next page.' }),
});

export const SellerProductRequestListQuery = z.strictObject({
  status: z.enum(PRODUCT_REQUEST_STATUSES).optional(),
  cursor: z.uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const AdminProductRequestListQuery = SellerProductRequestListQuery.extend({
  sellerId: z.uuid().optional(),
});

export const ApproveProductRequestRequest = z
  .strictObject({
    version: Version,
    productId: z
      .uuid()
      .optional()
      .meta({ description: 'The product the request is about, when the catalog has it.' }),
    product: CreateProductRequest.optional().meta({
      description: "Else, the draft to create from the request; it takes the request's photos.",
    }),
  })
  .refine((body) => (body.productId === undefined) !== (body.product === undefined), {
    path: ['productId'],
    error: 'Send productId or product, not both',
  })
  .meta({ description: 'What the request becomes: an existing product, or a new draft.' });

export const ApproveProductRequestResponse = z
  .object({ request: ProductRequestResponse, product: AdminProductResponse })
  .meta({ id: 'ProductRequestApproval' });

export const RejectProductRequestRequest = z.strictObject({
  version: Version,
  reason: z
    .string()
    .trim()
    .min(1)
    .max(MAX_REQUEST_REASON_LENGTH)
    .meta({ description: 'What the seller reads.' }),
});

// Image fetches

export const ImageFetchListQuery = z.strictObject({
  productId: z.uuid().optional(),
  status: z.enum(IMAGE_FETCH_STATUSES).optional(),
  cursor: z.uuid().optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

export const ImageFetchResponse = z
  .object({
    id: z.uuid(),
    productId: z.uuid(),
    sourceUrl: z.string(),
    position: z.int().meta({ description: "Its place in the row's images cell." }),
    status: z.enum(IMAGE_FETCH_STATUSES),
    storageKey: z.string().nullable(),
    url: z
      .string()
      .nullable()
      .meta({ description: 'Where the fetched image can be seen, once done.' }),
    failure: z.string().nullable().meta({
      description: 'Why it failed, such as http_error, unsupported_type, private_address.',
    }),
    requestedBy: z.uuid().nullable(),
    createdAt: z.iso.datetime({ offset: true }),
    finishedAt: z.iso.datetime({ offset: true }).nullable(),
  })
  .meta({ id: 'ImageFetch' });

export const ImageFetchListResponse = z.object({
  fetches: z.array(ImageFetchResponse).meta({ description: 'Newest first.' }),
  nextCursor: z.string().nullable(),
});

export const AdminProductListResponse = z.object({
  products: z.array(AdminProductResponse).meta({ description: 'Newest first.' }),
  nextCursor: z.string().nullable().meta({ description: 'Send as cursor for the next page.' }),
});

export const AdminProductListQuery = z.strictObject({
  status: z.enum(PRODUCT_STATUSES).optional(),
  categoryId: z.uuid().optional(),
  brandId: z.uuid().optional(),
  manufacturerId: z.uuid().optional(),
  speciesCode: TermCode.optional(),
  missingLanguage: LanguageCode.optional().meta({
    description: 'Only products with no text in this language.',
  }),
  q: z.string().trim().min(1).max(80).optional().meta({
    description: 'A piece of a name in any language, or a whole barcode.',
  }),
  includeDeleted: z.stringbool().optional(),
  ids: z
    .string()
    .meta({
      description:
        'Up to 100 product ids, comma-separated: the products another screen points at, such as offers.',
    })
    .transform((value) => value.split(','))
    .pipe(z.array(z.uuid()).min(1).max(100))
    .optional(),
  cursor: z.uuid().optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

export const ProductSummaryResponse = z
  .object({
    id: z.uuid(),
    name: z.string(),
    slug: z.string().meta({ description: 'The address in `language`.' }),
    language: LanguageCode.meta({
      description: 'The language of the text: the one asked for unless it fell back.',
    }),
    image: z.string().nullable().meta({ description: 'The main image, if any.' }),
    category: TermLink,
    brand: TermLink.nullable(),
    pack: z.object({ quantity: z.int(), unitCode: z.string(), unitName: z.string() }).nullable(),
    speciesCodes: z.array(z.string()),
  })
  .meta({ id: 'ProductSummary' });

export const ProductResponse = ProductSummaryResponse.extend({
  description: z.string().nullable(),
  slugs: z.record(LanguageCode, z.string()).meta({
    description:
      'The current address in every language the product has text in, for hreflang alternates.',
  }),
  manufacturer: z.object({ id: z.uuid(), name: z.string() }).nullable(),
  barcode: z.string().nullable(),
  dispensingClass: z.enum(DISPENSING_CLASSES),
  storageClass: z.enum(STORAGE_CLASSES),
  species: z.array(z.object({ code: z.string(), name: z.string() })),
  ingredients: z.array(
    z.object({ id: z.uuid(), name: z.string(), strength: z.string().nullable() }),
  ),
  images: z.array(z.object({ id: z.uuid(), url: z.string() })),
  publishedAt: z.iso.datetime({ offset: true }),
}).meta({ id: 'Product' });

export const ProductListResponse = z.object({
  products: z.array(ProductSummaryResponse).meta({ description: 'Newest first.' }),
  nextCursor: z.string().nullable(),
});

export const ProductListQuery = z.strictObject({
  categoryId: z.uuid().optional().meta({
    description: 'A category; a top-level one includes its sub-categories.',
  }),
  brandId: z.uuid().optional(),
  speciesCode: TermCode.optional(),
  ids: z
    .string()
    .meta({
      description:
        "Up to 100 product ids, comma-separated: the products another screen points at, such as a seller's offers. Unpublished ones are left out.",
    })
    .transform((value) => value.split(','))
    .pipe(z.array(z.uuid()).min(1).max(100))
    .optional(),
  cursor: z.uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(24),
});

// CSV import and export

export const CatalogImportRequest = z.strictObject({
  uploadKey: z.string().regex(uploadKeyPattern('catalog_import')).meta({
    description: 'The key POST /v1/uploads gave for a catalog_import, once the file is uploaded.',
  }),
  mode: z.enum(IMPORT_MODES).default('apply').meta({
    description:
      'validate runs every row and changes nothing; apply writes them all, or nothing when any row fails.',
  }),
});

export const CatalogImportResultResponse = z
  .object({
    mode: z.enum(IMPORT_MODES),
    rows: z.int().meta({ description: 'Rows in the file, blank ones left out.' }),
    created: z.int(),
    updated: z.int(),
    unchanged: z.int().meta({ description: 'Rows that matched an entry and changed nothing.' }),
    published: z.int(),
    unpublished: z.int(),
    imagesQueued: z.int().meta({
      description:
        'Pictures named by address in the images column, left for the worker to fetch; see GET /v1/admin/catalog/image-fetches.',
    }),
    warnings: z.array(ProblemErrorSchema).meta({
      description:
        'Rows that went through but deserve a look, such as a new product whose name is close to an existing one (catalog.possible_duplicate, naming it).',
    }),
  })
  .meta({
    id: 'CatalogImportResult',
    description: 'What the import did, or with mode validate, what it would do.',
  });

const ExportLanguages = z
  .string()
  .regex(/^[a-z]{2}(,[a-z]{2})*$/)
  .optional()
  .meta({
    description:
      'The languages to write columns for, comma separated, such as ar,en; every active language when left out.',
  });

const ExportTemplate = z
  .stringbool()
  .optional()
  .meta({ description: 'The header line only: an empty file to fill in.' });

export const ProductExportQuery = z.strictObject({
  status: z.enum(PRODUCT_STATUSES).optional(),
  categoryId: z.uuid().optional(),
  brandId: z.uuid().optional(),
  manufacturerId: z.uuid().optional(),
  speciesCode: TermCode.optional(),
  missingLanguage: LanguageCode.optional().meta({
    description: 'Only products with no text in this language: the file for a translator.',
  }),
  q: z.string().trim().min(1).max(80).optional(),
  languages: ExportLanguages,
  template: ExportTemplate,
});

export const TermExportQuery = z.strictObject({
  languages: ExportLanguages,
  template: ExportTemplate,
});
