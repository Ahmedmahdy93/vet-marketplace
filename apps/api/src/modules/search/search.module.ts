import { Module } from '@nestjs/common';

/**
 * Search module. Owns the `search` database schema; no other module may read its tables.
 * Owns: One search document per product and language, built from Catalog and Offers events; stop words and synonyms.
 * Publishes: SearchPerformed (transient).
 */
@Module({})
export class SearchModule {}
