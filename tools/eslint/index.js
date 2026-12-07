// @ts-check
import { moduleBoundariesRule } from './module-boundaries.js';

/** ESLint plugin holding the repository's own rules. */
const plugin = {
  meta: { name: '@vet/eslint-rules' },
  rules: { 'module-boundaries': moduleBoundariesRule },
};

export default plugin;
