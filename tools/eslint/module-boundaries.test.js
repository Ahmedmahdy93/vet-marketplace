// @ts-check
import { RuleTester } from 'eslint';
import { afterAll, describe, it } from 'vitest';
import { moduleBoundariesRule } from './module-boundaries.js';

RuleTester.afterAll = afterAll;
RuleTester.describe = describe;
RuleTester.it = it;

const tester = new RuleTester({ languageOptions: { ecmaVersion: 'latest', sourceType: 'module' } });
const M = '/repo/apps/api/src/modules';

tester.run('module-boundaries', moduleBoundariesRule, {
  valid: [
    // Another module through its public interface.
    {
      filename: `${M}/orders/application/place-order.ts`,
      code: "import { CatalogModule } from '../../catalog/index.js';",
    },
    // Outside the modules folder, through the public interface.
    {
      filename: '/repo/apps/api/src/app.module.ts',
      code: "import { OrdersModule } from './modules/orders/index.js';",
    },
    // Inside a module, inward-pointing layers.
    {
      filename: `${M}/orders/api/orders.controller.ts`,
      code: "import { placeOrder } from '../application/place-order.js';",
    },
    {
      filename: `${M}/orders/infrastructure/orders.repository.ts`,
      code: "import { Order } from '../domain/order.js';",
    },
    {
      filename: `${M}/orders/application/place-order.ts`,
      code: "import { Order } from '../domain/order.js';",
    },
    // A module's own index and module file may wire up anything inside it.
    {
      filename: `${M}/orders/index.ts`,
      code: "export { OrdersController } from './api/orders.controller.js';",
    },
    // Packages are not checked here.
    { filename: `${M}/orders/domain/order.ts`, code: "import { problem } from '@vet/contracts';" },
  ],
  invalid: [
    {
      filename: `${M}/orders/application/place-order.ts`,
      code: "import { Product } from '../../catalog/domain/product.js';",
      errors: [{ messageId: 'privateImport' }],
    },
    {
      filename: '/repo/apps/api/src/app.module.ts',
      code: "export * from './modules/sellers/infrastructure/sellers.repository.js';",
      errors: [{ messageId: 'privateImport' }],
    },
    {
      filename: `${M}/orders/domain/order.ts`,
      code: "import { db } from '../infrastructure/db.js';",
      errors: [{ messageId: 'layerImport' }],
    },
    {
      filename: `${M}/orders/application/place-order.ts`,
      code: "import { OrdersController } from '../api/orders.controller.js';",
      errors: [{ messageId: 'layerImport' }],
    },
    {
      filename: `${M}/orders/api/orders.controller.ts`,
      code: "const repo = await import('../infrastructure/orders.repository.js');",
      errors: [{ messageId: 'layerImport' }],
    },
  ],
});
