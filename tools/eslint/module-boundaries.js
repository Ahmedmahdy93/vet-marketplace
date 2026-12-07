// @ts-check
import path from 'node:path';

/**
 * Enforces the modular monolith's boundaries (see apps/api/src/modules/README.md).
 *
 * 1. Code outside a module may import it only through its public `index.ts`.
 * 2. Inside a module, layers point inwards: api -> application -> domain,
 *    infrastructure -> application and domain. domain/ and application/ never
 *    import infrastructure/ or api/.
 *
 * Framework and database packages are banned from domain/ and application/ by
 * `no-restricted-imports` in eslint.config.js.
 */

const LAYERS = ['domain', 'application', 'infrastructure', 'api'];

/** Which layers each layer may import from inside its own module. */
const ALLOWED_LAYER_IMPORTS = {
  domain: ['domain'],
  application: ['domain', 'application'],
  infrastructure: ['domain', 'application', 'infrastructure'],
  api: ['domain', 'application', 'api'],
};

/**
 * @param {string} file absolute path
 * @returns {{ module: string, moduleDir: string, layer: string | null, rest: string } | null}
 */
export function locate(file) {
  const parts = path.normalize(file).split(path.sep);
  for (let i = parts.length - 3; i >= 0; i--) {
    if (parts[i] === 'src' && parts[i + 1] === 'modules' && parts.length > i + 3) {
      const module = /** @type {string} */ (parts[i + 2]);
      const rest = parts.slice(i + 3);
      const first = rest[0] ?? '';
      const moduleDir = parts.slice(0, i + 3).join(path.sep);
      return {
        module,
        moduleDir,
        layer: LAYERS.includes(first) ? first : null,
        rest: rest.join('/'),
      };
    }
  }
  return null;
}

/** @param {string} rest path inside the module folder */
function isPublicEntry(rest) {
  return rest === '' || /^index(\.(js|ts|mjs|mts))?$/.test(rest);
}

/** @type {import('eslint').Rule.RuleModule} */
export const moduleBoundariesRule = {
  meta: {
    type: 'problem',
    docs: { description: 'Keep business modules and their layers apart' },
    schema: [],
    messages: {
      privateImport:
        "Import '{{target}}' only through its public interface: '{{suggestion}}'. Other modules' internals are private.",
      layerImport:
        "The '{{from}}' layer may not import from the '{{to}}' layer. Allowed: {{allowed}}.",
    },
  },
  create(context) {
    const filename = context.filename;
    const from = locate(filename);

    /** @param {import('estree').Node & { source?: unknown }} node */
    function check(node) {
      const source = /** @type {{ value?: unknown } | null | undefined} */ (node.source);
      if (!source || typeof source.value !== 'string') return;
      const spec = source.value;
      if (!spec.startsWith('.')) return;

      const resolved = path.resolve(path.dirname(filename), spec);
      // A bare `./modules/catalog` folder import resolves like the folder itself.
      const to = locate(resolved) ?? locate(path.join(resolved, 'index'));
      if (!to) return;

      if (!from || from.module !== to.module) {
        if (!isPublicEntry(to.rest)) {
          const relToFolder = path
            .relative(path.dirname(filename), to.moduleDir)
            .split(path.sep)
            .join('/');
          context.report({
            node: /** @type {import('estree').Node} */ (source),
            messageId: 'privateImport',
            data: {
              target: to.module,
              suggestion: `${relToFolder.startsWith('.') ? relToFolder : `./${relToFolder}`}/index.js`,
            },
          });
        }
        return;
      }

      if (from.layer && to.layer) {
        const allowed =
          ALLOWED_LAYER_IMPORTS[/** @type {keyof typeof ALLOWED_LAYER_IMPORTS} */ (from.layer)];
        if (!allowed.includes(to.layer)) {
          context.report({
            node: /** @type {import('estree').Node} */ (source),
            messageId: 'layerImport',
            data: { from: from.layer, to: to.layer, allowed: allowed.join(', ') },
          });
        }
      }
    }

    return {
      ImportDeclaration: check,
      ExportNamedDeclaration: check,
      ExportAllDeclaration: check,
      ImportExpression: check,
    };
  },
};
