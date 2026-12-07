import type { INestApplication } from '@nestjs/common';
import {
  type ContentObject,
  DocumentBuilder,
  type HeadersObject,
  type OpenAPIObject,
  type ReferenceObject,
  type SchemaObject,
  SwaggerModule,
} from '@nestjs/swagger';
import { MoneyAmount, ProblemDetailsSchema } from '@vet/contracts';
import { DEFAULT_LANGUAGE, LANGUAGES } from '@vet/i18n';
import { fileURLToPath } from 'node:url';
import type { z } from 'zod';
import { createSchema } from 'zod-openapi';

/** The committed contract. `pnpm openapi` rewrites it; a test fails while it is stale. */
export const OPENAPI_FILE = fileURLToPath(new URL('../../openapi.json', import.meta.url));

const OPENAPI_VERSION = '3.1.0';
const PROBLEM_JSON = 'application/problem+json';

const DESCRIPTION = `The one API behind the web store, the seller dashboard, the admin panel and the mobile apps.

- Every route lives under \`/v1\`. Responses are in Arabic unless \`lang\` or \`Accept-Language\` asks for English; \`Content-Language\` names the language used.
- Every response carries \`X-Request-Id\`. Quote it when asking for support; it finds everything that happened.
- Errors are RFC 9457 problem details (\`application/problem+json\`). Branch on \`code\`, show \`detail\`; both are stable, new codes may appear without an API version change.
- Amounts are Egyptian pounds as decimal strings (the \`Money\` schema), never JSON numbers.`;

const problemContent: ContentObject = {
  [PROBLEM_JSON]: { schema: { $ref: '#/components/schemas/ProblemDetails' } },
};

const problemHeaders: HeadersObject = {
  'X-Request-Id': {
    description: 'The support code; the same value as requestId in the body.',
    schema: { type: 'string' },
  },
};

function isZodSchema(schema: unknown): schema is z.ZodType {
  return (
    typeof schema === 'object' &&
    schema !== null &&
    (schema as { '~standard'?: { vendor?: string } })['~standard']?.vendor === 'zod'
  );
}

/** `OrdersController.create` becomes `orders.create`, which generated clients use as the method name. */
function operationId(controllerKey: string, methodKey: string): string {
  const controller = controllerKey.replace(/Controller$/, '');
  return `${controller.charAt(0).toLowerCase()}${controller.slice(1)}.${methodKey}`;
}

/**
 * Builds the OpenAPI 3.1 document from the running app: the request schemas on the route
 * decorators (`@Body({ schema })`, `@Query({ schema })`), the response schemas on
 * `@ApiOkResponse({ standardSchema })`, and what every route shares: the `lang` parameter,
 * problem details for every error, and the `Money` schema.
 */
export function openApiDocument(app: INestApplication): OpenAPIObject {
  const config = new DocumentBuilder()
    .setOpenAPIVersion(OPENAPI_VERSION)
    .setTitle('Vet supplies marketplace API')
    .setDescription(DESCRIPTION)
    .setVersion('1')
    .addBearerAuth({
      type: 'http',
      scheme: 'bearer',
      bearerFormat: 'JWT',
      description: 'The access token from POST /v1/auth/sign-in or /v1/auth/refresh.',
    })
    .addGlobalParameters({
      name: 'lang',
      in: 'query',
      required: false,
      description: 'The response language. Without it, Accept-Language decides, then Arabic.',
      schema: { type: 'string', enum: [...LANGUAGES], default: DEFAULT_LANGUAGE },
    })
    .addGlobalResponse(
      {
        status: '4XX',
        description: 'The request was refused; code says why and errors lists invalid fields.',
        headers: {
          ...problemHeaders,
          'Retry-After': {
            description: 'On 429: seconds to wait before trying again.',
            schema: { type: 'integer' },
          },
        },
        content: problemContent,
      },
      {
        status: '5XX',
        description: 'Something failed on our side. A 503 is temporary: retry after Retry-After.',
        headers: {
          ...problemHeaders,
          'Retry-After': {
            description: 'On 503: seconds to wait before trying again.',
            schema: { type: 'integer' },
          },
        },
        content: problemContent,
      },
    )
    .build();

  const document = SwaggerModule.createDocument(app, config, {
    operationIdFactory: operationId,
    standardSchemaConverter: (schema, { schemaType }) => {
      if (!isZodSchema(schema)) return undefined;
      const converted = createSchema(schema, { io: schemaType, openapiVersion: OPENAPI_VERSION });
      return { schema: converted.schema, components: converted.components };
    },
  });

  // Schemas every client needs even before a route references them.
  const schemas: Record<string, SchemaObject | ReferenceObject> = {
    ...document.components?.schemas,
  };
  for (const shared of [ProblemDetailsSchema, MoneyAmount]) {
    const { components } = createSchema(shared, { io: 'output', openapiVersion: OPENAPI_VERSION });
    for (const [name, schema] of Object.entries(components)) {
      schemas[name] = schema as unknown as SchemaObject;
    }
  }
  document.components = {
    ...document.components,
    schemas: Object.fromEntries(Object.entries(schemas).sort(([a], [b]) => a.localeCompare(b))),
  };
  // DocumentBuilder leaves empty placeholders behind; the contract is tidier without them.
  if (document.info.contact && Object.keys(document.info.contact).length === 0) {
    delete document.info.contact;
  }
  if (document.tags?.length === 0) delete document.tags;
  if (document.servers?.length === 0) delete document.servers;
  return document;
}
