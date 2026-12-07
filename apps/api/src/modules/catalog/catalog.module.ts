import { Module } from '@nestjs/common';

/**
 * Catalog module. Owns the `catalog` database schema; no other module may read its tables.
 * Owns: Products, categories, brands, manufacturers, species, active ingredients, pack units, tax categories, product requests, translations and slug history.
 * Publishes: ProductPublished, ProductUpdated, CatalogTermUpdated.
 */
@Module({})
export class CatalogModule {}
