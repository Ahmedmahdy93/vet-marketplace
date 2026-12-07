# Business modules

Each folder is one module of the modular monolith. A module owns one PostgreSQL schema with
the same name, and nothing outside the module may touch its tables or its internal code.

## Folder layout inside a module

| Folder            | What goes there                                                                   | May import                                                |
| ----------------- | --------------------------------------------------------------------------------- | --------------------------------------------------------- |
| `domain/`         | Pure business rules (prices, tiers, commission maths). No framework, no database. | other `domain/` files of the same module, shared packages |
| `application/`    | Use cases that combine domain rules, for example "place order".                   | `domain/`, shared packages                                |
| `infrastructure/` | Database queries (Kysely), external APIs, the outbox.                             | `domain/`, `application/`                                 |
| `api/`            | NestJS controllers and request schemas under `/v1`.                               | `application/`, `domain/`                                 |
| `index.ts`        | The public interface: the only file other modules may import.                     | anything in the module                                    |

`infrastructure/database.types.ts` is generated from the module's schema (`pnpm --filter @vet/api db:types`)
and typed into the `ModuleDatabase` that `DatabaseModule.forModule('<module>')` provides, so a query
on another module's table does not compile. Use cases run in the shared `UnitOfWork`, which every
module called inside it joins (see `apps/api/src/shared/database`).

Modules talk to each other in two ways only: by calling another module's public interface, or
by reacting to its events. The ESLint boundary rule (`tools/eslint/module-boundaries.js`) fails
the build on anything else, and `domain/` and `application/` may not import NestJS or database
packages.

## Modules

| Module          | Owns                                                                                                                                                       | Publishes events                                                                                                          |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `identity`      | Users, credentials, social logins, sessions, OTP, staff roles, language preference, consent records                                                        | UserRegistered, UserErased                                                                                                |
| `organizations` | Buyer organizations (clinics, shops, farms), buyer type, members, addresses, verification documents                                                        | OrganizationCreated, BuyerVerified                                                                                        |
| `sellers`       | Seller profiles, location, delivery regions and fees, team members, status and its history, tax and VAT registration                                       | SellerUpdated, SellerApproved, SellerSuspended, SellerReinstated, SellerClosed                                            |
| `catalog`       | Products, categories, brands, manufacturers, species, active ingredients, pack units, tax categories, product requests, translations and slug history      | ProductPublished, ProductUpdated, CatalogTermUpdated                                                                      |
| `offers`        | Seller offers on products: price, tiers, MOQ, expiry; stock levels, reservations and own-stock receipts; read copies of seller status and delivery regions | OfferChanged, StockLow                                                                                                    |
| `search`        | One search document per product and language, built from Catalog and Offers events; stop words and synonyms                                                | SearchPerformed (transient)                                                                                               |
| `checkout`      | Carts, and checkout that splits into one order per seller                                                                                                  | CheckoutCompleted                                                                                                         |
| `orders`        | Orders, lines (price, tier, VAT, commission and product names frozen at checkout), status history, shipments                                               | OrderPlaced, OrderAccepted, OrderRejected, OrderShipped, OrderDelivered, OrderDeliveryFailed, OrderCancelled, OrderClosed |
| `payments`      | Payment methods (COD, InstaPay now; gateways later), payment proofs and their review, confirmation                                                         | PaymentConfirmed, PaymentProofRejected                                                                                    |
| `quotes`        | Requests for quote, seller quotes on their own offers, expiry, conversion to order                                                                         | QuoteRequested, QuoteAccepted                                                                                             |
| `claims`        | Defect and expiry claims, photos, resolution                                                                                                               | ClaimOpened, ClaimResolved                                                                                                |
| `commission`    | Commission agreements and promo periods (append-only), commission calculation, monthly statements, adjustments, seller payments                            | SettlementIssued, SettlementPaymentRecorded, SettlementOverdue                                                            |
| `notifications` | SMS, WhatsApp, email, later push; templates with one translation row per language; deliveries                                                              | none                                                                                                                      |
| `platform`      | Feature switches, typed settings, regions (Egypt's governorates), languages, VAT rates per tax category, audit log                                         | FeatureToggled                                                                                                            |
| `analytics`     | Event inbox and archive; reporting facts; daily view and search counts; first-touch attribution                                                            | none                                                                                                                      |
