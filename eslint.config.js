// @ts-check
import js from '@eslint/js';
import nextPlugin from '@next/eslint-plugin-next';
import prettier from 'eslint-config-prettier';
import jsxA11y from 'eslint-plugin-jsx-a11y';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';
import vetRules from '@vet/eslint-rules';

/** big.js is the engine inside @vet/money; every other package uses Money and Percent. */
const DECIMAL_LIBRARIES = {
  group: ['big.js', 'bignumber.js', 'decimal.js'],
  message: 'Use Money and Percent from @vet/money.',
};

/** next-intl's wrappers keep the locale prefix; the plain Next.js ones would drop it. */
const LOCALE_UNAWARE_NAVIGATION = [
  {
    group: ['next/link'],
    message: 'Use Link from @/i18n/navigation: it keeps the locale prefix.',
  },
  {
    group: ['next/navigation'],
    importNames: ['redirect', 'permanentRedirect', 'usePathname', 'useRouter'],
    message: 'Use the locale-aware version from @/i18n/navigation.',
  },
];

/**
 * PostHog reaches the browser only through the consent-aware wrapper in
 * apps/web/src/lib/analytics (architecture doc, "Analytics"), and the API sends its server events
 * through its own sink, so neither SDK is imported anywhere else, statically or dynamically.
 */
const ANALYTICS_SDKS = {
  group: ['posthog-js', 'posthog-js/*', 'posthog-node', 'posthog-node/*'],
  message:
    'Use track() from @/lib/analytics/client in the web app; the API sends server events through its analytics sink.',
};
const ANALYTICS_SDK_DYNAMIC_IMPORT = {
  selector: 'ImportExpression[source.value=/^posthog-/]',
  message: 'PostHog loads only through @/lib/analytics, after the visitor accepted analytics.',
};

/** Packages that must stay out of business rules and use cases. */
const FRAMEWORK_AND_DB = [
  {
    group: ['@nestjs/*', '@nestjs-cls/*'],
    message: 'domain/ and application/ stay framework-free. Use NestJS in api/ or infrastructure/.',
  },
  {
    group: ['kysely', 'kysely/*', 'pg', 'pg-*', 'ioredis', 'bullmq'],
    message: 'Database and queue access belongs in infrastructure/.',
  },
];

export default tseslint.config(
  {
    ignores: [
      '**/dist/**',
      '**/.turbo/**',
      '**/coverage/**',
      '**/node_modules/**',
      // Generated from the database by apps/api/scripts/database-types.js.
      'apps/api/src/modules/*/infrastructure/database.types.ts',
      // Generated from apps/api/openapi.json by apps/web/scripts/api-types.js.
      'apps/web/src/lib/api/schema.d.ts',
      'apps/web/.next/**',
      'apps/web/next-env.d.ts',
    ],
  },
  js.configs.recommended,
  {
    files: ['**/*.ts', '**/*.tsx'],
    extends: [tseslint.configs.strictTypeChecked, tseslint.configs.stylisticTypeChecked],
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      // Nest modules are classes with decorators and no body.
      '@typescript-eslint/no-extraneous-class': ['error', { allowWithDecorator: true }],
      '@typescript-eslint/consistent-type-imports': 'error',
      // `static of(this: void, ...)` lets `const m = Money.of` pass the unbound-method check.
      '@typescript-eslint/no-invalid-void-type': ['error', { allowAsThisParameter: true }],
      // Money must never be a JavaScript float.
      'no-restricted-globals': [
        'error',
        { name: 'parseFloat', message: 'Use Money from @vet/money for amounts.' },
      ],
      'no-restricted-properties': [
        'error',
        {
          object: 'Number',
          property: 'parseFloat',
          message: 'Use Money from @vet/money for amounts.',
        },
        {
          property: 'setTypeParser',
          message:
            'node-postgres returns numeric and bigint as strings, and that stays (see "Money" in the architecture doc).',
        },
      ],
      // `'' + money` or `+amount` would silently make a float; be explicit instead.
      'no-implicit-coercion': 'error',
      'no-restricted-imports': ['error', { patterns: [DECIMAL_LIBRARIES, ANALYTICS_SDKS] }],
      'no-restricted-syntax': ['error', ANALYTICS_SDK_DYNAMIC_IMPORT],
    },
  },
  {
    files: ['packages/money/**/*.ts'],
    rules: { 'no-restricted-imports': 'off' },
  },
  {
    files: ['**/*.js'],
    languageOptions: { globals: globals.node },
  },
  {
    files: ['apps/api/src/**/*.ts'],
    plugins: { vet: vetRules },
    rules: { 'vet/module-boundaries': 'error' },
  },
  {
    files: ['apps/api/src/modules/*/domain/**/*.ts', 'apps/api/src/modules/*/application/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        { patterns: [DECIMAL_LIBRARIES, ANALYTICS_SDKS, ...FRAMEWORK_AND_DB] },
      ],
    },
  },
  {
    // The web app: Next.js rules, React hooks (with the React Compiler's checks) and accessibility.
    files: ['apps/web/**/*.ts', 'apps/web/**/*.tsx'],
    extends: [
      nextPlugin.configs['core-web-vitals'],
      reactHooks.configs.flat.recommended,
      jsxA11y.flatConfigs.recommended,
    ],
    settings: { next: { rootDir: 'apps/web' } },
    rules: {
      'no-restricted-imports': [
        'error',
        { patterns: [DECIMAL_LIBRARIES, ANALYTICS_SDKS, ...LOCALE_UNAWARE_NAVIGATION] },
      ],
    },
  },
  {
    // The one module that loads PostHog in the browser.
    files: ['apps/web/src/lib/analytics/posthog.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        { patterns: [DECIMAL_LIBRARIES, ...LOCALE_UNAWARE_NAVIGATION] },
      ],
      'no-restricted-syntax': 'off',
    },
  },
  {
    // NestJS decorators need the runtime import of injected classes, so type-only
    // imports would break dependency injection there.
    files: ['apps/api/**/*.ts'],
    rules: {
      '@typescript-eslint/consistent-type-imports': 'off',
      // NestJS types many option objects as classes; plain object literals are how its docs use them.
      '@typescript-eslint/no-unsafe-class-instance-assignment': 'off',
    },
  },
  prettier,
);
