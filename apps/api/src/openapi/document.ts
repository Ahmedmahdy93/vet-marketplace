import type { INestApplication } from '@nestjs/common';
import {
  type ContentObject,
  DocumentBuilder,
  type HeadersObject,
  type OpenAPIObject,
  type OperationObject,
  type PathItemObject,
  type ReferenceObject,
  type SchemaObject,
  SwaggerModule,
} from '@nestjs/swagger';
import { MoneyAmount, ProblemDetailsSchema } from '@vet/contracts';
import { DEFAULT_LANGUAGE, LANGUAGES } from '@vet/i18n';
import { fileURLToPath } from 'node:url';
import type { z } from 'zod';
import { createSchema } from 'zod-openapi';
import { type RouteAccess, routeHandlers } from '../shared/auth/index.js';

/** The committed contract. `pnpm openapi` rewrites it; a test fails while it is stale. */
export const OPENAPI_FILE = fileURLToPath(new URL('../../openapi.json', import.meta.url));

const OPENAPI_VERSION = '3.1.0';
const PROBLEM_JSON = 'application/problem+json';

const DESCRIPTION = `The one API behind the web store, the seller dashboard, the admin panel and the mobile apps.

- Every route lives under \`/v1\`. Responses are in Arabic unless \`lang\` or \`Accept-Language\` asks for English; \`Content-Language\` names the language used.
- Every response carries \`X-Request-Id\`. Quote it when asking for support; it finds everything that happened.
- Errors are RFC 9457 problem details (\`application/problem+json\`). Branch on \`code\`, show \`detail\`; both are stable, new codes may appear without an API version change.
- Amounts are Egyptian pounds as decimal strings (the \`Money\` schema), never JSON numbers.
- Every operation says who may call it in \`x-access\`: \`public\` (no token), \`signed-in\` (any account's access token), \`ops\` (staff with the ops or admin role) or \`admin\`. Outside \`/v1/admin\`, a route under an organization or a store (\`{organizationId}\`, \`{sellerId}\`) also wants the caller on its team: anyone else gets 404, as if it did not exist, and a member without the role the step needs gets 403.`;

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

const METHODS = ['get', 'put', 'post', 'delete', 'patch', 'options', 'head', 'trace'] as const;

/**
 * States who may call each operation, read from the decorators the AuthGuard reads
 * (`@Public()`, `@Roles()`), so the contract cannot drift from what the API enforces:
 * `security` names the bearer token on every operation that needs one, `x-access` whose
 * token it must be. An operation without a handler is a bug in this mapping, so it throws.
 */
function describeAccess(app: INestApplication, document: OpenAPIObject): void {
  const accessById = new Map(
    routeHandlers(app).map(({ controller, method, access }) => [
      operationId(controller, method),
      access,
    ]),
  );
  for (const [path, item] of Object.entries(document.paths)) {
    const described: PathItemObject = { ...item };
    for (const method of METHODS) {
      const operation = item[method];
      if (operation === undefined) continue;
      const access = accessById.get(operation.operationId ?? '');
      if (access === undefined) {
        throw new Error(`No route handler for ${method.toUpperCase()} ${path}`);
      }
      const withAccess: OperationObject & { 'x-access': RouteAccess } = {
        ...operation,
        'x-access': access,
      };
      if (access === 'public') delete withAccess.security;
      else withAccess.security = [{ bearer: [] }];
      described[method] = sortedKeys(withAccess);
    }
    document.paths[path] = described;
  }
}

/** Swagger writes an operation's keys in alphabetical order; the added ones keep to it. */
function sortedKeys<T extends object>(value: T): T {
  return Object.fromEntries(
    Object.entries(value).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
  ) as T;
}

/**
 * Builds the OpenAPI 3.1 document from the running app: the request schemas on the route
 * decorators (`@Body({ schema })`, `@Query({ schema })`), the response schemas on
 * `@ApiOkResponse({ standardSchema })`, who may call each route (`describeAccess`), and what
 * every route shares: the `lang` parameter, problem details for every error, and the `Money`
 * schema.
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
  describeAccess(app, document);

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
