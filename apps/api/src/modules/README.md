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

## Use cases and ports

`application/` holds plain classes (no decorators) that depend on ports: interfaces in
`application/ports.ts` for the repositories, the password hasher, the token issuer and the
outbox. The module file wires them with `useFactory` and binds each port to its
`infrastructure/` implementation (see `identity/identity.module.ts`), so a use case is tested
with fakes and the framework stays in `api/` and `infrastructure/`.

A provider call (an SMS, a provider's signing keys) never happens inside `UnitOfWork.run()`:
`identity/application/otp-sign-in.ts` saves the code, commits, sends the SMS with a 5 s limit
and no retries, and deletes the row when the send fails. A repeating job of the module's own
lives in a provider that starts it only in the worker, by checking `EVENTS_CONFIG.process` in
`onApplicationBootstrap` (see `identity/infrastructure/identity-maintenance.ts`).

## Who is calling

Every route needs a bearer access token unless it is marked `@Public()` (`apps/api/src/shared/auth`).
`@CurrentUser()` gives the `Principal`: user id, session id, staff roles and preferred language.
Staff routes carry `@Roles('ops')` or `@Roles('admin')`; `admin` satisfies `ops`. The signed-in user
is also the default `actor` of every event published in the request. Who may call a route is
`accessOf` (`shared/auth/route-access.ts`), which the `AuthGuard` enforces and the OpenAPI document
states per operation as `x-access` (`public`, `signed-in`, `ops`, `admin`), adding the bearer
`security` itself, so controllers carry no `@ApiBearerAuth()`. Staff roles belong under `/v1/admin`
and nowhere else. `test/security/route-access.e2e.test.ts` keeps the public routes to an agreed list
(a new one is added there on purpose) and sends every other route no token, broken, foreign, unsigned
and expired tokens (401), and every staff route a token without the role (403);
`test/security/membership.db.test.ts` calls every route under `{organizationId}` or `{sellerId}`
outside `/v1/admin` as a signed-in outsider with a body the schema accepts and expects 404 after
`OrganizationAccess` or `SellerAccess` was asked (a route it cannot reach for a rule the schema does
not show gets a body in `BODY_OVERRIDES`). Ownership checks (a buyer sees
only its organization, a seller only its own orders) belong to the module that owns the rows, and
answer 404, not 403. The Organizations module shows the shape: a route under
`/v1/organizations/{organizationId}` first calls `OrganizationScope.enter(principal, organizationId,
role?)` (`api/organization-scope.ts`), which runs the `OrganizationAccess` use case (404
`common.not_found` for a non-member, 403 `common.forbidden` for a member without the role), then
records the organization in the work context, so events carry it, and adds `orgId` to the request's
log lines. A write that clients can race carries the `version` the client read; a stale one answers
409 `common.version_conflict` and the client reads again. People join an organization through
invites: an owner creates one (`POST /v1/organizations/{organizationId}/invites`) and passes the
one-time code on; `POST /v1/invites/accept` makes the signed-in caller a member with the invite's
role. Member lists show display names that Organizations gets from Identity's `UserDirectory`
(bound to its `MEMBER_DIRECTORY` port), never emails or phones.

### Buyer admin: organizations and blocked accounts

Staff see every buyer and block two things (spec, "Admin and operations": view organizations,
block accounts). Ops read `GET /v1/admin/organizations` (newest first; `q` = part of the name or
the whole tax number, `buyerType`, `verificationStatus`, `status`, cursor) and
`GET /v1/admin/organizations/{id}` (members with display names, roles and whether their account
may sign in through `UserDirectory.accountsOf`, never contact data; addresses; verification and
block history); the organization's orders are on the orders desk with `?organizationId=`.

- An admin blocks an organization with `POST /v1/admin/organizations/{id}/block { version, reason }`
  and lifts it with `.../unblock { version, reason? }`
  (`organizations/application/organization-admin.ts`). The status and the block's reason sit on the
  organization row, which its members read (`status`, `blockedReason` in their organization body);
  every step is a row of the append-only `organizations.status_changes`, publishes
  `organizations.OrganizationBlocked|OrganizationUnblocked` (ids and the buyer type) and
  `organizations.AuditRecorded` (`organization.blocked|unblocked`). Other modules ask
  `OrganizationStanding` from `organizations/index.ts`: Checkout lists
  `organizations.organization_blocked` as a cart issue and refuses the checkout with 403 before
  anything else, and Quotes refuses asking and accepting (`BuyerChecks.assertMayBuy`). Members of a
  blocked organization still sign in, read and cancel their orders, pay for them and open claims;
  orders already placed go on, and staff cancel them from the desk when needed.
- An admin suspends an account with `POST /v1/admin/users/{id}/suspend { version, reason }` and
  reinstates it with `.../reinstate { version, reason? }`
  (`identity/application/user-administration.ts`): every session is revoked with reason `staff`,
  and sign-in, refresh, SMS codes and password reset answer 403 `identity.account_suspended`; an
  access token already out lapses within its 15 minutes. Staff cannot suspend themselves (409
  `identity.cannot_suspend_self`). Each step is a row of the append-only
  `identity.user_status_changes` (the reason is for staff only) and publishes
  `identity.UserSuspended|UserReinstated` (the user's id) and `identity.AuditRecorded`
  (`user.suspended|reinstated`). `GET /v1/admin/users/{id}` (ops) shows the account without its
  email or phone: name, status, staff role, when a session was last used and the history.

## Feature switches

Optional features (buyer verification, SMS OTP, quotes, social login) sit behind switches that
the Platform module owns: rows of `platform.feature_switches`, inserted by a changeset and
flipped by an admin through `PUT /v1/admin/features/:key`, which also publishes
`platform.FeatureToggled`. Clients read `GET /v1/features` and hide what is off. A module
that guards work with a switch declares a port in its `application/ports.ts` and binds it to
the `FeatureSwitches` class from `platform/index.ts` in its module file (see
`identity/identity.module.ts`, `organizations/organizations.module.ts`); `assertEnabled('social_login')`
throws `platform.feature_disabled` (403) when the switch is off. Buyer verification shows the whole
shape: `organizations/application/verification.ts` asks the switch before an owner's request,
records every step in the append-only `verification_changes`, moves the status with a conditional
update (so two staff cannot decide the same request), and exports `BuyerVerification.isVerified`
for the checkout rule that will need it. A new switch is a line in `platform/domain/feature-switch.ts` and
a changeset that inserts its row with `ON CONFLICT DO NOTHING`.

## Platform settings

Typed settings (the default commission, the promo months, the claim window, the settlement grace
period, the hours to accept an order, the days to pay a statement) are one row of
`platform.settings`: a column each, so a new setting is a column, a migration and a line in
`platform/domain/settings.ts`. A module reads them through a port of its
own bound to `Settings` from `platform/index.ts` (`current()`). Admins change them with
`PUT /v1/admin/settings`, which carries the `version` they read and answers 409 when it is stale;
every change is an audit entry (below).

## Catalog terms, languages and VAT rates

The terms that describe products (categories, brands, manufacturers, species, active ingredients,
pack units) live in the Catalog module, one table per kind with a translation table (one row per
language) and, for categories and brands, a slug table that keeps every address a page ever had
per language, so an old address redirects and is never reused (architecture doc, "Multilingual
data" and "SEO"). Terms are not reference data: staff create them through `/v1/admin/catalog/terms/{kind}`
(one set of routes for every kind, exchanging translations keyed by language code) or load the
spec's launch list once with `POST /v1/admin/catalog/launch-terms`, so `catalog.CatalogTermUpdated`
(the text in every language) and `catalog.AuditRecorded` reach Search, Analytics and the audit log.
`catalog/application/terms.ts` shows the shape: all languages written in one transaction, a slug
made from the name unless one is given and kept on a rename, 409 `catalog.slug_taken` for an
address another term has or once had. Public reads (`GET /v1/catalog/categories|brands|species`)
take the request language and fall back by whole row in the order Platform's `Languages` gives
(`order(requested)`: the requested language, the default, the rest); a module that holds
translations binds a port of its own to that class, and `@vet/i18n`'s `pickTranslation` picks the
row. `platform.languages` is reference data from a changeset (`GET /v1/languages`); a language marked
`required_for_publish` must have a translation before a product goes live.

Products (`catalog.products` with `product_translations`, `product_slugs`, `product_species`,
`product_ingredients`, `product_images`) follow the same shape: `catalog/application/products.ts`
writes the product, its translations, lists and any new slug in one transaction and publishes
`catalog.ProductUpdated` (ids, codes and the text in every language) with `catalog.AuditRecorded`;
publishing (`POST /v1/admin/catalog/products/{id}/publish`) needs name, slug and description in
every language marked `required_for_publish` and a pack size, otherwise 422
`catalog.publish_incomplete` lists each gap by JSON pointer in `errors`, and publishes
`catalog.ProductPublished` instead. A live product cannot lose what publishing needed. References
to terms are checked through the terms repository (422 `catalog.unknown_reference` naming the
field); a term that live products point at cannot be deleted (409 `catalog.term_in_use`). Images are
objects the browser uploaded with `POST /v1/uploads` (kind `product_image`), attached by key after a
`head()` check and served through `PUBLIC_FILES_URL` once a CDN fronts the bucket, else by signed
link. Buyers read published products at `GET /v1/catalog/products` (by category, brand or species,
newest first, cursor paged) and `GET /v1/catalog/products/{slug}` in the request language: an old
slug still answers, with the current one in `slug`, so the web page can redirect; `slugs` lists the
current address per language for hreflang alternates. A `DomainError` may carry `errors` items
(pointer, code, params); the problem-details filter adds their `detail` in the request's language.

CSV import and export (`catalog/application/import.ts`, `export.ts`, formats in
`catalog/domain/*-csv.ts`, the RFC 4180 reader and writer in `packages/csv`) are how staff load a
supplier's list and how translators work: `GET /v1/admin/catalog/exports/products|terms/{kind}`
answers a UTF-8 CSV (byte order mark for Excel, one `name_<lang>`, `description_<lang>`,
`slug_<lang>` column per active language, `?languages=ar,en` to pick them, `?template=true` for the
header alone, the product filters of the admin list) and `POST /v1/admin/catalog/imports/products|terms/{kind}`
reads a file the browser uploaded as a `catalog_import` back from the bucket (`ObjectStorage.read`,
20 MiB cap) and runs every row through the same use cases as the admin screens, so the rules,
events and audit entries are the same. The whole file is one transaction with a savepoint per row
(`UnitOfWork.run(work, { propagation: 'nested' })`), so a failing row leaves the others intact and
every error is collected: 422 `catalog.import_invalid` lists them as `errors` with pointers
`/rows/<n>/<column>` in spreadsheet numbering (the header is row 1), and nothing is written.
`mode: validate` runs the same path and rolls back on purpose, so a dry run checks database
constraints too. An empty cell leaves a field unchanged; a missing column is never touched. A
product row matches by `id`, then barcode, then a given slug, else it is created; a term row by
`id`, `code`, a slug in any language or the exact name in the same language. References (category,
brand, manufacturer, pack unit, species, ingredients) accept an id, a code, a current slug in any
language or an exact name; several matches answer `catalog.ambiguous_reference`, so the id or slug
is the safe choice. `status` of `published` publishes (gaps come back by column), `draft` unpublishes.
The `images` column lists pictures separated by `;`: a `product_image` upload key the browser put in
the bucket is attached at once, and an outside link becomes a `catalog.image_fetches` row that the
worker job `catalog.image_fetch` fetches (`infrastructure/image-fetcher.ts`: public addresses only,
redirects followed by hand, size and type caps) and attaches, so the supplier's sheet can point at
the pictures on their own site; `GET /v1/admin/catalog/image-fetches` shows the outcomes. The export
writes the links, and a file never removes a picture. The import result also carries `warnings`,
such as `catalog.possible_duplicate` when a new row's name is close to a live product's.

Duplicates and merging (`catalog/domain/duplicates.ts`, `merge.ts`, `application/duplicates.ts`):
`GET /v1/admin/catalog/duplicates` scores pairs of live products whose names in one language are
trigram-similar (the `pg_trgm` index on `lower(name)`), adding the same brand, pack and category,
and staff dismiss a pair they have checked (`PUT /v1/admin/catalog/duplicates/dismissals/{a}/{b}`,
`catalog.duplicate_dismissals`, audited) or merge it:
`POST /v1/admin/catalog/products/{id}/merge { duplicateId, version, duplicateVersion }` keeps
everything the survivor has, takes the duplicate's empty fields, missing translations, species,
ingredients and images, and its slugs in every language (so the old addresses redirect), then
soft-deletes the duplicate with `merged_into_id` and publishes `catalog.ProductMerged` as its last
event, which Offers consumes (`offers/infrastructure/on-product-merged.ts`: the duplicate's offers
move to the survivor, a seller's second offer on the survivor is withdrawn) and Search treats as a
deletion. Imports still reach the survivor through the duplicate's id, barcode or old slug
(`CatalogProducts.follow`). Product requests (`domain/product-request.ts`,
`application/product-requests.ts`): a seller's team asks for a missing product at
`POST /v1/sellers/{sellerId}/product-requests` (name and details keep the language of their script,
up to three photos as `product_image` uploads) and can withdraw it; staff list them at
`GET /v1/admin/catalog/product-requests` and approve one with an existing product or a new draft
that takes the request's photos (`POST .../{id}/approve { version, productId | product }`) or
reject it with a reason the seller reads; every step publishes `catalog.ProductRequestSubmitted|
ProductRequestWithdrawn|ProductRequestDecided` and decisions are audited.

Tax categories (`standard`, `exempt`, `reduced`, in `platform/domain/tax-rate.ts`) are what Catalog
gives each product; `platform.tax_rates` holds the dated VAT percent of each, with periods that
never overlap. Admins add a rate from a date with `POST /v1/admin/tax-rates`, which ends the
current period and writes an audit entry; Checkout will copy `TaxRates.percentOn(category, day)`
onto every order line, so a later change never touches an old order.

## Commission terms

The percent the platform keeps of a sale lives in the Commission module as history (architecture
doc, "Commission history"): `commission.agreements` (per seller, for one category and the
categories under it, or for all categories) and `commission.promo_periods` (a percent that
replaces every agreement between two times) are append-only rows with a start and an end. The
database keeps them honest: two exclusion constraints stop one key's periods from overlapping, and
the `guard_period_history` trigger lets only the end move, never once the period is over and never
to a time behind the transaction's `now()`. `commission/application/commission-terms.ts` shows the
shape: setting a percent from a time ends the row in effect there, withdraws the rows planned after
it (ended where they start) and inserts the new row in one transaction, each step an audit entry
numbered by the row's `version`; the clock is the database's own `now()` to the millisecond, so the
application and the trigger agree. Approving a seller opens its first terms from Platform's settings
through the `sellers.SellerApproved` consumer. Another module binds a port to `CommissionRates` from
`commission/index.ts`: `rateFor(sellerId, categoryId, at)` answers the first percent in effect
(promo, the category's agreement, the nearest category above it, all categories, otherwise the
settings default) with the row that set it, and `commissionOn` rounds a line's commission to the
piastre. Orders snapshots percent, source and amount on every line, so a later change touches no
order and a statement can explain each line.

### Monthly statements

Once a month each marketplace seller gets a statement of the commission it owes (architecture doc,
"Monthly settlement"). Commission cannot read Orders (Orders already reads Commission), so the
lines come with the event: `orders.OrderClosed` carries the delivery time and every line as the
order froze it (quantity, price, line total, commission percent, amount and source), and the
consumer (`infrastructure/on-order-closed.ts`, consumer `commission`) inserts them into
`commission.statement_lines` waiting on no statement. The platform's own store is left out: the
platform collects its sales itself.

- `StatementRun` (`application/statement-run.ts`): at 03:00 Cairo time on the 1st the worker job
  `commission.statement_run` queues one `commission.statement` job per seller with lines waiting,
  deduplicated by `settlement-<sellerId>-<yyyy-mm>` while it waits or runs, so one seller's bad
  data fails only its own job. Each job issues the seller's statement for the month that ended in
  one transaction: the lines that closed by the month's end (Cairo time) and wait for a statement,
  their stored commission summed without rounding again, VAT at the `standard` tax category's rate
  of the issue day on the commission (rounded half up once, zero while no rate is on record), due
  the `settlementDueDays` setting after the issue day, `status` `open`, or `settled` when nothing
  is due (the launch promotion). The lines join it and `commission.SettlementIssued` is published.
- One statement per seller and month (unique), so a rerun issues nothing twice; a line that closes
  after its month's statement is out goes on the next one, never lost. A line joins one statement
  once and never changes after (the `statement_lines_history_guard` trigger); statement amounts
  are whole piastres and `total_due = commission_total + adjustments_total + vat_amount` is a
  CHECK, never below zero.
- Routes: the seller's team reads `GET /v1/sellers/{id}/statements[/{statementId}]`; ops read
  `GET /v1/admin/statements[/{statementId}]` (filters `sellerId`, `month`, `status`, `overdue`,
  cursor pages); admins queue a month that has ended again with
  `POST /v1/admin/statements/runs { month }` (202, the sellers queued; 422
  `commission.month_not_over` for the running month).

### Adjustments, payments and the overdue suspension

What a statement takes besides its lines, what stores pay against it and what happens when they do
not (architecture doc, "Monthly settlement"):

- Adjustments (`commission.statement_adjustments`, `application/statement-adjustments.ts`, signed,
  whole piastres) wait on no statement until the seller's next one takes them, like late lines:
  `claim_refund` from `claims.ClaimClosed` (`infrastructure/on-claim-closed.ts`; a refund that
  stands credits back `commissionOn(refund, the percent the line froze)`, negative, once per
  claim; nothing for the platform's own store, a replacement, a rejection or 0%), `correction`
  (`POST /v1/admin/statement-adjustments { sellerId, amount, reason }`, admins, audited
  `adjustment.recorded`; 409 `commission.own_store_not_billed`) and `carried_credit`. VAT is
  charged on the commission and the adjustments together; credits never take a statement below
  zero: what they leave over is carried out as a positive row on it and into the next statement
  as a negative row that waits (`carried_from_statement_id`). A seller with only carried credit
  waiting gets no statement. `commission.SettlementIssued` lists the adjustments it took. Reads:
  `GET /v1/admin/statement-adjustments` (ops; `sellerId`, `kind`, `waiting`) and
  `GET /v1/sellers/{id}/statement-adjustments` (the team).
- Payments (`commission.settlement_payments`, `application/settlement-payments.ts`, insert and
  read only): admins record what a store paid with
  `POST /v1/admin/statements/{statementId}/payments { version, amount, method, reference?, receivedOn }`
  (an `Idempotency-Key`, `commission.idempotency_keys`; at most the balance, 422
  `commission.payment_too_large { balance }`, 409 `commission.statement_settled`, 422
  `commission.invalid_received_on` for a day after today) and reverse one typed wrong with
  `POST .../payments/{paymentId}/reverse { version, reason }` (a negative row naming it, once).
  The paid total is the sum of the rows, never stored; the statement is `settled` once its balance
  is zero and `open` again when a reversal leaves it owing. Each step raises the statement's
  `version`, publishes `commission.SettlementPaymentRecorded` and is audited.
- Overdue: every day at 03:30 Cairo time the worker job `commission.overdue`
  (`application/overdue-statements.ts`) marks each open statement whose due date and
  `settlementGraceDays` have passed (`overdue_at`, kept as history once paid) and publishes
  `commission.SettlementOverdue`, each statement in its own transaction. Every step that may change
  a store's overdue count recounts it under a lock in `commission.seller_standings`, whose
  `version` grows only when the count does, and both events carry `overdueCount` and
  `standingVersion`.
- Sellers keeps a copy of the standing (`sellers.settlement_standings`, the sequence rule) through
  `infrastructure/on-settlement-standing.ts` (consumer `sellers`) and moves the store only when the
  count changes: a rising count suspends an active store with source `settlement` and a reason in
  both languages; a count of zero reinstates a store whose latest suspension was the settlement's.
  A staff decision in between stands until the next change. `SellerSuspended` and
  `SellerReinstated` say who moved the store (`source`).

## Orders and stock reservations

Checkout runs one transaction per checkout. Inside it, for each seller, Orders
freezes the order and Offers holds the stock; Checkout then records its own rows. Any failure
rolls everything back, so an order never exists without its holds and the other way round.

```ts
await this.uow.run(async () => {
  // Orders: the snapshot, the number and OrderPlaced. The unit of work joins this transaction.
  const placed = await this.placement.place({
    checkoutId,
    organizationId,
    addressId,
    sellerId,
    paymentMethod,
    deliveryFee,
    placedBy,
    lines, // offerId, productId, quantity, listUnitPrice, unitPrice, tierMinQuantity, leadTimeDays, unitCost
  });
  // Offers: the holds, in offer id order; 409 offers.insufficient_stock names every short line.
  await this.reservations.reserve({
    orderId: placed.order.id,
    items: placed.lines.map((line) => ({
      orderLineId: line.id,
      offerId: line.offerId,
      quantity: line.quantity,
    })),
  });
});
```

- `OrderPlacement.place()` copies everything a later reader needs onto the order (the buyer's and the
  store's names and tax numbers, the address, each product's category, barcode, pack and names, the
  VAT percent of the day, the commission percent, amount and source), so a later change in another
  module touches no order. The order number is the checkout's number plus the order's position in it
  (1042-1, 1042-2).
- `StockReservations`: `reserve` takes the stock rows in offer id order with
  `WHERE on_hand - reserved >= quantity`; `commit`, `release` and `markReturned` move the order's
  rows from their expected status only. Offers' consumer of the order events
  (`offers/infrastructure/on-order-changed.ts`) calls them: shipped commits, rejected and cancelled
  release, a failed delivery commits then marks returned (so it puts the packs back even when it
  arrives before the shipping's event). Every step is safe to repeat.
- Reads: buyers at `/v1/organizations/{id}/orders`, the seller's team at `/v1/sellers/{id}/orders`,
  staff at `/v1/admin/orders` (the orders desk). Each side sees only its own orders (404 otherwise);
  buyers never see the commission or the late flags, and only staff see who took each step.
- Other modules read an order through `modules/orders/index.ts`: `OrderDirectory` (the frozen
  names and who placed it, for messages) and `OrderLineDirectory` (the order's status, store,
  delivery time and lines with their prices, names and commission, for claims).

### The order's life

`domain/lifecycle.ts` lists every step and who may take it; `OrderCommands.change(command, side)` is
the one way an order moves.

| From        | To                              | Who                                         | Reason                                                               |
| ----------- | ------------------------------- | ------------------------------------------- | -------------------------------------------------------------------- |
| `placed`    | `accepted` / `rejected`         | the seller's team, staff                    | a rejection says why                                                 |
| `placed`    | `cancelled`                     | the buyer, staff                            | optional for the buyer                                               |
| `accepted`  | `shipped`                       | the seller's team, staff                    | none; courier name and tracking number optional (`orders.shipments`) |
| `accepted`  | `cancelled`                     | the buyer, the seller's team, staff         | the seller says why                                                  |
| `shipped`   | `delivered` / `delivery_failed` | the seller's team, staff                    | a failed delivery says why                                           |
| `delivered` | `closed`                        | the system, once the claim window has ended | none                                                                 |

- Every call carries the `version` the caller read (409 `common.version_conflict` when stale); a
  step the side may not take answers 409 `orders.invalid_status_transition` with the status and
  the step; staff always give a reason (422 `orders.reason_required` otherwise). An InstaPay order
  ships only once Payments has its payment confirmed (409 `orders.payment_not_confirmed`, asked
  through a port bound to `OrderPayments`); its body says `awaitingPayment` and leaves `shipped`
  out of `nextStatuses` until then. The step updates
  `status` and `version` together, writes the `status_changes` row and publishes the step's event
  (`orders.OrderAccepted` … `OrderClosed`, sequence = the new version; ids, number, amounts,
  reason, courier details, never the address or the buyer's people) plus `orders.AuditRecorded`
  (`order.<status>`).
- Routes: the seller's team posts `accept`, `reject`, `ship`, `deliver`, `fail-delivery` and
  `cancel` under `/v1/sellers/{id}/orders/{orderId}/`; the buyer posts `cancel` under
  `/v1/organizations/{id}/orders/{orderId}/`; ops post `{ status, reason }` to
  `/v1/admin/orders/{orderId}/status`. Every order body lists `nextStatuses`, the steps the reader
  may take now.
- Two worker jobs watch the clock (`infrastructure/order-jobs.ts`, `application/order-deadlines.ts`):
  `orders.overdue` every 15 minutes flags an order still `placed` after the `orderAcceptHours`
  setting (`not_accepted`) or still `accepted` after its longest line's lead time, at least a day
  (`not_shipped`), one `orders.overdue_flags` row and one `orders.OrderOverdue` event per order and
  kind; `orders.close` every hour closes the orders delivered more than `claimWindowDays` ago, as
  the system. `orders.OrderClosed` also carries the delivery time and the lines with their
  commission, which Commission's monthly statements bill. A flag counts only while the order is in the status it was raised for; seller and
  staff lists filter with `?overdue=not_accepted|not_shipped|any`.

### The invoice

A `delivered` or `closed` order has an invoice (`domain/invoice.ts`, `application/order-invoices.ts`),
the same document for every reader: the buyer's members at
`GET /v1/organizations/{id}/orders/{orderId}/invoice`, the store's team at
`GET /v1/sellers/{id}/orders/{orderId}/invoice` and ops at `GET /v1/admin/orders/{orderId}/invoice`
(404 for anyone else's order, 409 `orders.invoice_not_available { status }` before the delivery or
for an order that will never have one).

- It is built only from what the order froze when it was placed: the lines (product names in
  every language, barcode, pack, quantity, price, VAT percent), the totals of `orders.order_totals`,
  the buyer's name and tax number, the delivery address, and the store's trade name, legal name,
  tax number, commercial register number and address (copied from `SellerDirectory.billingDetails`
  at placing, so a later change to the store's profile never rewrites an invoice; orders placed
  before the copy show them as not recorded). Governorate and pack unit names, reference data,
  come in every active language through `RegionNameSource` (Platform's `Regions`) and
  `PackUnitSource` (Catalog's `CatalogTerms`, deleted units included).
- Its number is the order's number and its date the delivery's (the last `delivered` status
  change); it lists the payment method, the claim window of the day it is read
  (`claimWindowDays`) and the active languages, so the page labels it in each.
- Never commission, for any reader. VAT columns appear once lines carry a VAT amount; until VAT
  is itemized the invoice shows no VAT and claims nothing about it.
- The web pages print it through the browser (the site's chrome hides on paper); there is no PDF
  rendering on the server and it is not the Egyptian Tax Authority's e-invoice, which comes later
  from `orders.OrderDelivered`.

## Carts, checkout and idempotency keys

A cart is one person's in one organization (`checkout.carts`, one open row per user and organization,
locked `FOR UPDATE` by every change and by checkout). Its reads and checkout share `CartPricing`:
Offers' `OfferCatalog.check()` re-checks every line for the delivery governorate (the price for the
quantity after tiers, `canSell()`, delivery, minimum quantity, stock: never a hold), Catalog says
whether each product is still sold, and the pure `buildCart()` in `checkout/domain/cart.ts` groups
the lines by seller, adds up the totals and lists the issues. A cart answers its issues in the shape
of the errors of 409 `checkout.cart_out_of_date` (`code`, `detail`, `params`, and `lineId` or
`sellerId`), so a client handles a cart and a refused checkout with the same code. A `DomainErrorItem`
carries such ids in `records`; `problemErrorOf()` in `shared/http/problem-errors.ts` renders one.

A keyed operation runs inside its module's `ModuleIdempotency` (`IdempotencyModule.forModule('<schema>')`,
a `<schema>.idempotency_keys` table with the shape of `shared/idempotency/idempotency-tables.ts`):

```ts
@Post()
@HttpCode(201)
@ApiIdempotencyKey()
async checkout(
  @Body({ schema: CheckoutRequest }) body: z.infer<typeof CheckoutRequest>,
  @IdempotencyKey() key: string, // 400 common.idempotency_key_missing or _invalid
  @Res({ passthrough: true }) res: Response,
) {
  const result = await this.idempotency.run(
    { caller: userId, operation: 'checkout', key, request: { organizationId, body } },
    async () => ({ status: 201, body: checkoutBody(await this.checkouts.complete(actor, body)) }),
  );
  return idempotentReply(res, result); // Idempotent-Replayed: true on a replay
}
```

`run` opens the unit of work, takes `pg_try_advisory_xact_lock` on the schema, caller, operation and
key (409 `common.idempotency_key_in_use` with `Retry-After: 1` while another request holds it),
replays a saved response for the same request hash (422 `common.idempotency_key_reused` for another
request) and otherwise saves the response in the same transaction as the work, so a failed attempt
saves nothing. The body must be the same in every language, since a retry may come in another one.
The worker's `IdempotencyCleanup` deletes keys older than 24 hours in every schema that has the
table, at 04:40 Cairo time.

## Payments

An order's payment (`payments.payments`) is opened in the checkout's transaction: checkout asks
`OrderPayments.methodsFor(sellerIds)` which methods each seller takes (cash on delivery always,
InstaPay while the seller has an address in `payments.instapay_accounts`; 422
`checkout.payment_method_unavailable` otherwise, and the cart lists `paymentMethods` per seller)
and calls `OrderPayments.open()` after each order is placed and its stock held. The payment copies
the order's number, buyer, seller, total due and, for InstaPay, the seller's address of that moment,
so a later change of address redirects only later orders.

| From         | To           | Who                                                                            |
| ------------ | ------------ | ------------------------------------------------------------------------------ |
| `pending`    | `confirmed`  | the seller's team (InstaPay), staff (the platform store's own payments only)   |
| `pending`    | `confirmed`  | the order's delivery, for a marketplace seller's cash on delivery (`delivery`) |
| `pending`    | `failed`     | the order ending: rejected, cancelled or not delivered                         |
| `confirmed`  | `refund_due` | the order ending after the money came in                                       |
| `failed`     | `refund_due` | the seller or staff confirming an InstaPay transfer that came anyway           |
| `refund_due` | `refunded`   | the seller's team, staff (own stock), with the transfer's reference if any     |

- People's steps (`PaymentCommands.confirm|refund|rejectProof`) carry the payment's `version` and
  publish the status's event (`payments.PaymentConfirmed|PaymentRefundDue|PaymentRefunded`,
  sequence = the new version) and `payments.AuditRecorded`; staff acting on a marketplace seller's
  payment get 409 `payments.not_own_stock`, a marketplace seller confirming cash by hand 409
  `payments.cod_confirmed_by_delivery`. Payments' consumer of the order events
  (`infrastructure/on-order-step.ts`, consumer `payments`) locks the payment row first and moves
  it from its status only, so a person's step at the same moment is never lost and a redelivery
  changes nothing.
- Proofs: the buyer sends the InstaPay transfer's reference, a `payment_proof` upload or both
  (`POST /v1/organizations/{id}/orders/{orderId}/payment/proofs`, with an `Idempotency-Key`, kept
  in `payments.idempotency_keys`); the file is checked with `head()` before the key's transaction.
  Up to `MAX_PROOFS` (5) per payment, while it is pending or failed. Confirming accepts the waiting
  proofs; rejecting one says why (`payments.PaymentProofRejected`, the buyer reads the reason).
- Routes: buyers read `/v1/organizations/{id}/payments` and `.../orders/{orderId}/payment`; the
  seller's team reads `/v1/sellers/{id}/payments` and posts `confirm`, `refund` and
  `proofs/{proofId}/reject` under `.../orders/{orderId}/payment/`; owners set the address with
  `PUT /v1/sellers/{id}/payment-methods/instapay { address | null, version }` (0 for a seller that
  never had one); ops work the payments desk at `/v1/admin/payments` (`ownStock`,
  `proofSubmitted`, status, method, seller, organization) and the same steps under
  `/v1/admin/orders/{orderId}/payment/`; admins set any seller's address under
  `/v1/admin/sellers/{id}/payment-methods/instapay`. Every payment body lists `nextActions`.
- Events carry ids, numbers, the method, amounts and statuses, never the InstaPay address (it may
  be a person's mobile number); the audit log keeps it masked (`maskInstapayAddress`).

## Requests for quote

A buyer asks up to `MAX_REQUEST_SELLERS` (5) stores for a price on up to `MAX_REQUEST_ITEMS` (20)
products for one of its addresses (`quotes.quote_requests` + `request_items`, numbered from 1001);
each store gets one quote (`quotes.quotes`) to answer within `ANSWER_DAYS` (7). A store can be
asked only when it has an offer on one of the products that sells to the address's governorate
(Offers' `OfferCatalog.forProducts`, `canSell()` included), and it quotes only on its own offers,
so an accepted quote holds real stock.

| From        | To                       | Who                                                                      |
| ----------- | ------------------------ | ------------------------------------------------------------------------ |
| `requested` | `submitted`, `declined`  | the store's team, until the request's `answer_by`                        |
| `submitted` | `submitted`, `withdrawn` | the store's team, while the quote is valid (a new revision of the lines) |
| `submitted` | `accepted`, `rejected`   | any member of the buyer's organization, while the quote is valid         |
| `requested` | `expired`                | the worker job `quotes.expire` (every 15 minutes), after `answer_by`     |
| `submitted` | `expired`                | the same job, after the quote's `valid_until`                            |
| open        | `cancelled`              | the buyer closing the request, or accepting another store's quote        |

- Every step locks the request, then all its quotes in id order (`QuoteSteps`), takes the quote's
  `version` (409 `common.version_conflict`), publishes `quotes.Quote<Step>` (aggregate `quote`,
  sequence = the quote's version) and bumps the request's version, so a buyer who closes a request
  after an answer it has not seen gets 409. The request closes once no quote waits.
- A line prices a request item on the store's live offer for the item's product, at most the
  offer's own price for that many packs after tiers (422 `quotes.price_above_list`); the store may
  leave items out or change the packs. Lines are kept per revision (`quote_lines`, primary key
  quote, revision, item); the quote's `revision` names the current one. The delivery fee defaults
  to the store's fee for the governorate; a quote holds at most `MAX_VALIDITY_DAYS` (30).
- Accepting (`QuoteAcceptance.accept`, with an `Idempotency-Key` in `quotes.idempotency_keys`)
  works like checkout in one transaction: `OfferCatalog.check` again for the governorate, Catalog's
  status of each product, then `OrderPlacement.place()` with its own checkout number, the quoted
  delivery fee and each line at the quoted price or the offer's current price for those packs when
  that is lower (`orderUnitPrice`; `order_lines.quote_id` names the quote), then Offers holds the
  stock (`StockReservations.reserve()`) and Payments opens the payment (`OrderPayments.open()`).
  Anything that changed answers 409 `quotes.quote_out_of_date` with one item per line (`itemId`).
  The offer's minimum quantity and the store's minimum order value do not apply to a quote's
  order: the store agreed to it.
- `closeOtherQuotes` (default true) cancels the request's other waiting quotes on acceptance;
  false keeps them, so a buyer can take different items from different stores.
- The `quotes` switch gates asking, answering with prices and accepting; declining, withdrawing,
  rejecting, closing and reading stay open. While `buyer_verification` is on, a clinic, pet shop
  or farm that is not verified can neither ask nor accept (403 `quotes.buyer_not_verified`); a
  consumer is never verified, so it never waits (`BuyerVerification.awaitsVerification`).
- Reads (`QuoteReads`): buyers see every store's quote with `nextActions` and, while it may be
  accepted, `paymentMethods` (the store's methods now, from Payments' `OrderPayments.methodsFor`,
  asked once per read for the stores concerned); a store sees only its own quote, the items and the buyer's note (never the address or the other stores) with its
  offer per item and its default fee; ops read everything at `/v1/admin/quote-requests`. An open
  quote whose time ran out reads `expired` before the job marks it.

## Defect claims

Returns are only for defective or expired packs, and the store that sold them answers. A member of
the buyer's organization opens a claim (`claims.claims`, numbered from 1001) on packs of one line
of a delivered order within the `claimWindowDays` setting (default 7) from the delivery: `defective`
or `expired`, how many packs, what is wrong (kept with the language of its script) and one to
`MAX_PHOTOS` (5) `claim_photo` uploads, checked with `head()` (422 `claims.photo_upload_missing` by
pointer) and attached to one claim only (409 `claims.photo_already_attached`). The claim copies
what it needs from the order (Orders' `OrderLineDirectory`: the organization's and store's names,
the price paid, the line's commission percent), so it reads the same after the order closes. A line
has one claim in progress at a time (a partial unique index, 409 `claims.claim_in_progress`) and
its packs are claimed once: a withdrawn claim or a rejection that closed frees them (422
`claims.quantity_too_large { available }`).

| From                           | To          | Who                                                                                    |
| ------------------------------ | ----------- | -------------------------------------------------------------------------------------- |
| `open`                         | `withdrawn` | the buyer                                                                              |
| `open`, `resolved`             | `resolved`  | the store's team: refund (at most packs × price paid), replace, or reject with reasons |
| `open`                         | `disputed`  | the buyer, once the store's `ANSWER_DAYS` (3) passed with no answer (`answer_by`)      |
| `resolved`                     | `disputed`  | the buyer, within `DISPUTE_DAYS` (7) of the store's latest answer (`dispute_by`)       |
| `resolved`                     | `closed`    | the system, once `dispute_by` passed: the store's answer stands                        |
| `open`, `resolved`, `disputed` | `closed`    | staff deciding, with a reason; the decision is final                                   |

- Every step locks the claim, takes its `version` (409 `common.version_conflict`), refuses a step
  its status does not allow (409 `claims.claim_not_open { status }`; a dispute too early or too
  late answers 409 `claims.answer_window_open { days }` or `claims.dispute_window_closed { days }`),
  writes a `claims.status_changes` row (append-only) and publishes
  `claims.ClaimOpened|ClaimResolved|ClaimDisputed|ClaimWithdrawn|ClaimClosed` (aggregate `claim`,
  sequence = version: ids, numbers, the store's name, kind, packs, the answer and its note, the
  dispute's reason; never the description) and then `claims.AuditRecorded`
  (`claim.resolved|disputed|decided|withdrawn|closed`).
- A refund is a whole number of piastres above zero (422 `claims.invalid_amount`) and at most the
  packs times the price paid (422 `claims.refund_too_large { maximum }`). Replacements and refunds
  happen between the store and the buyer outside the platform: no order, stock or payment moves.
- `claims.ClaimClosed` is the end of every claim that was answered, with the resolution, the refund,
  who decided (`seller` when the answer stood, `staff`), the frozen commission percent and whether
  the store is the platform's own; Commission turns a refund into an adjustment of the store's next
  statement from it.
- The worker job `claims.close` (every 15 minutes, `infrastructure/claim-jobs.ts`) closes answers
  that stood (`ClaimClosing`, as the system); reads already show such a claim `closed`.
- Reads (`ClaimReads`): the buyer's organization at `/v1/organizations/{id}/claims`, the store's
  team at `/v1/sellers/{id}/claims`, ops at `/v1/admin/claims` (`status`, `sellerId`,
  `organizationId`, `unanswered=true` for open claims past `answer_by`); each claim lists the
  reader's `actions`, its photos (read through `.../photos/{photoId}/file-url`, signed for 5
  minutes) and its history. Product names come from the order's frozen names by `Languages.order`.

## Analytics: the archive, the facts and the reports

Owner and store reports read an `analytics` schema that Analytics builds from the other modules'
events, never from their tables (architecture doc, "Analytics").

- The inbox (`infrastructure/on-any-event.ts`, `@Subscribes({ consumer: 'analytics', events: '*' })`)
  stores every event but the transient ones in `analytics.domain_events` by its id, in the
  consumer's transaction, and does nothing more: a projection that fails never holds the queue up,
  and checkout never waits for Analytics. `search.SearchPerformed` is counted instead (below). The
  words people type (reasons, notes, descriptions, messages: `FREE_TEXT_KEYS` in `domain/archive.ts`)
  never reach the archive: no projection reads them and they may hold a name or a phone number.
- The projector (`application/projector.ts`, the worker job `analytics.project` every minute, one
  run at a time) projects the stored events oldest first, each in its own transaction under a row
  lock (`FOR UPDATE SKIP LOCKED`), and sets `projected_at`. A failure rolls the projection back and
  is counted on the row: `attempts`, `last_error` (the error's name and message, never a value from
  the payload) and `next_attempt_at` (5 s, doubling, at most 30 min). After 10 tries the event waits
  and Sentry hears of it once. A step of an order, claim or statement Analytics has not seen start,
  and a statement billing order lines it has not projected yet, throws `ProjectionNotReadyError`
  and simply waits its turn. Ops read the backlog, the failures and the latest nightly checks at
  `GET /v1/admin/analytics/status`; admins give the failed events a fresh set of tries with
  `POST /v1/admin/analytics/replays` (202 `{ replayed }`), which also starts the projector at once.
- Analytics needs every event from the first order on: it starts with the platform, and nothing
  backfills it. If it ever starts late, or loses events, the steps of orders, claims and statements
  that began before then wait and fail for good after their tries; first load the missing starting
  events (`orders.OrderPlaced`, `claims.ClaimOpened`, `commission.SettlementIssued`) into
  `analytics.domain_events` from their modules, then replay.
- What an event changes is `projectionOf` (`domain/event-facts.ts`), applied by
  `application/projections.ts`. `orders.OrderPlaced` inserts the order's facts and its lines
  (`order_facts`, `order_line_facts`) with the money as the order froze it, never recalculated;
  each later step fills its own time once (`accepted_at` ... `closed_at`, and `cancelled_by` with
  the first cancellation) and moves the status by the sequence rule. Claims (`claim_facts`) and
  statements (`statement_facts`, `statement_adjustment_facts`) work the same way; the
  `orderLineIds` of `commission.SettlementIssued` give the billed lines their statement. Store,
  product and category names are read copies of Sellers' and Catalog's events (`sellers`,
  `products` + `product_names`, `categories` + `category_names`). Applying an event twice changes
  nothing more, so a replay is always safe. The payload schemas ignore what they do not read
  (payloads only ever gain properties); a payload that does not parse fails with the paths only.
- The metrics are SQL views, one definition each, in Cairo days and months, whose columns are only
  ever added; no view reads another. `seller_daily` and `platform_daily`: orders and GMV on the day
  placed (the lines without delivery fees, whatever became of the order), net sales and commission
  on the day closed. `commission_monthly`: closed commission plus the statements' adjustments
  (carried credit only moves money between statements, so it is left out). Then `settlements`,
  `product_sales_daily`, `sales_lines` (one row per order line, so a count across products or
  categories counts each order once), `region_sales_daily`, `order_outcomes_daily` (acceptance time, rejections,
  cancellations by side, failed deliveries), `claims_daily`, and `buyer_months`, `buyer_retention`
  and `reorder_rate_monthly`, counted per organization. Metabase and the store reports read only
  these.
- Store reports (`application/store-reports.ts`): the store's team reads
  `GET /v1/sellers/{id}/reports/sales` (every Cairo day of the period with orders, GMV, closed
  orders, net sales and commission, and the totals with the average order value) and
  `GET /v1/sellers/{id}/reports/products` (`limit` at most 50; a merged duplicate's sales count
  under the product it went into; names by `Languages.order`), through `SellerAccess` (404
  outside the team); ops read any store's under `/v1/admin/sellers/{id}/reports/*`. A period is
  `from` and `to`, Cairo days both included, the 30 days up to today by default and at most 366
  (422 `analytics.invalid_period`).
- The nightly check (`application/nightly-check.ts`, the worker job `analytics.reconcile` at 04:25
  Cairo time) compares the day before, store by store, with Orders (`OrderStatistics`: the orders
  placed and closed, their lines and commission, to the piastre) and the month before, statement
  by statement, with Commission (`IssuedStatements`: lines, commission and adjustments), keeps
  each comparison with its gaps in `analytics.reconciliation_runs` and tells Sentry of any gap.
- Retention (`application/archive-retention.ts`, `analytics.retention` at 04:50 Cairo time):
  projected events older than 25 months are deleted in batches; the facts stay as long as their
  orders. The consumer's `processed_events` rows go after 35 days (no delivery repeats after
  that), flush records after 7 days and server-event rows no longer pending after 30 days.

## Analytics: product views, searches, first touch and PostHog

Two counters keep nothing about a person, so they run before consent (architecture doc,
"Analytics"); PostHog gets only what people who accepted analytics do.

- Product views: `POST /v1/product-views { productId }` (`api/product-views.controller.ts`) is
  public and anonymous: it reads and sets no cookie or token, answers 204 to any well-formed body whether it counted or not, drops
  known bots and requests that name no browser (`isCountedVisit`, isbot) and takes 60 a minute
  from one address. A view is one `HINCRBY` on the Cairo day's hash in Redis
  (`infrastructure/redis-view-counter.ts`, keys under `JOBS_PREFIX`, at most 100,000 products a
  day, kept 3 days); a Redis failure loses the view and logs a warning. Every five minutes the
  worker job `analytics.views_flush` (`ViewFlush`) seals each recent day's hash under a flush id
  (`RENAME`), adds it to `analytics.product_view_counts` with its `view_flushes` row in one
  transaction, and only then deletes it in Redis: a run that stops half way leaves sealed hashes the
  next run finds, and a flush id the database already has is only deleted. Ids the products copy
  does not know are dropped and counted on the flush. The web app's beacon posts to the same path
  on its own host and a Next.js route handler forwards it (see the web app).
- Searches: the consumer counts `search.SearchPerformed` into `analytics.search_term_counts` by
  Cairo day, language and term (`searchCountOf`): the first page only, the term scrubbed again
  (`scrubSearchTerm` from `@vet/analytics-events`, shared with Search and the web app), and the
  searches that found nothing. A redelivery counts nothing more (the consumer's processed row).
- First touch: the web app sends `X-First-Touch` (`v=1&s=&m=&c=&r=`, `serializeFirstTouch`) with
  sign-up, Google, Apple and SMS sign-in once the visitor accepted analytics; Identity re-scrubs it
  (`parseFirstTouch`) into `identity.UserRegistered.firstTouch`. Analytics keeps it in
  `user_first_touch` (all four values null is a direct visit; no row, nothing was sent), copies the
  owner's to `organization_first_touch` on `organizations.OrganizationCreated` (an organization
  projected before its owner's registration waits in `organization_first_touch_waits`, which the
  registration settles), deletes the person's on `identity.UserErased` and takes it out of the
  archived registration, and `revenue_by_channel_monthly` sums the GMV of placed orders
  by the organization's source, medium and campaign (`(direct)`, `referral` with the referring
  domain, `(unknown)` without a first touch).
- PostHog server events (`domain/sink.ts`, `application/sink-relay.ts`): the projections of
  `identity.UserRegistered`, `checkout.CheckoutCompleted` (with an actor) and
  `quotes.QuoteAccepted` queue a row in `analytics.sink_events` keyed by the domain event's id
  (`user_registered`, `checkout_completed`, `quote_accepted`: ids, codes and counts, never an
  amount), and `identity.UserErased` skips the person's pending rows and queues a `delete_person`.
  `user_registrations` notes when a person's registration and erasure were projected, whichever
  came first: a capture of a person already erased is kept as skipped (`erased`), the relay skips
  one erased while it waited, and a registration projected after the erasure keeps nothing, so
  PostHog never makes the person again.
  The worker job `analytics.sink` (every minute) sends them oldest first outside any transaction:
  a person whose consent records do not grant analytics (`Consents.isGranted`, asked each time) is
  skipped, a request PostHog refuses (400, 413, 422) fails for good and Sentry hears of it, and any
  other failure waits (5 s doubling to 30 min) and ends the run; Sentry hears after the tenth try.
  `ANALYTICS_SINK` is `none` (rows skipped as `sink_off`), `console` or `posthog`
  (`infrastructure/posthog-sink.ts`: fetch to `/i/v0/e/` with the event id as PostHog's `uuid` and
  GeoIP off; deletions through the persons bulk-delete API with a `person:write` key). The status
  route shows the pending and failed rows as `serverEvents`.
- Store reports count each product's page views (`views` in the top products, a merged
  duplicate's under the product it went into); `product_views_daily` and `search_terms_daily` are
  the views Metabase reads.

## Analytics: the replica and Metabase

Reports read a copy of the database, so a heavy one never slows checkout (architecture doc,
"Analytics").

- The reporting connection (`shared/database/reporting-database.ts`): `ReportingDatabase<DB>`
  from `DatabaseModule.forReports('<schema>')` reads through a pool of its own
  (`DB_REPORTING_POOL_MAX`, default 5, opened at the first report, application name
  `<api|worker>-reports`) on `DB_REPORTING_HOST`/`DB_REPORTING_PORT`, the read replica in
  production; unset, the primary. It is for reads outside a unit of work: `read(query => ...)`.
  A replica cancels a query whose rows replication must change (SQLSTATE 40001, "conflict with
  recovery"): `read` runs it once more and then answers 503 (`DatabaseUnavailableError`, as do a
  statement timeout and a lost connection). Analytics' `ReportsRepository` (the store reports and
  the status route's sales) reads this way; the nightly check's runs (`CheckRunsRepository`) write
  and read on the primary.
- Metabase reads as the `metabase` role (bootstrap changeset `202612162330_metabase.sql`): it owns
  the `metabase` database for Metabase's own settings and may read only the analytics views in
  `vet` (USAGE on the schema, SELECT on each view, nothing else), in read-only transactions with
  a 30-second statement timeout set for that database. A new view needs
  `GRANT SELECT ON analytics.<view> TO metabase` in its changeset; `test/analytics/metabase.db.test.ts`
  fails otherwise, and runs every question of `apps/metabase/questions` as the role. The views
  `seller_labels`, `product_labels` (`survivor_id`: the product a merged duplicate went into)
  and `category_labels` give the names (Arabic first, then English); governorates stay codes.
- The owner metrics, the dashboard and how to run Metabase are in `apps/metabase/README.md`.

## Files

Files never pass through the API (see "Security", Files, in the architecture doc). A client first
calls `POST /v1/uploads` with the upload kind, content type and size and gets a signed S3 POST
policy, valid 15 minutes, that pins the key and content type and caps the size; the kinds, their
prefixes, accepted types and caps are in `shared/storage/upload-kinds.ts`. The client uploads
straight to the bucket, then sends the key to the route of the module that owns the file, such as
`POST /v1/organizations/:organizationId/documents`. That module declares a port of its own (for
example `DOCUMENT_STORAGE`) bound to `OBJECT_STORAGE` from `shared/storage`, checks with `head()`
that the object exists (422 `organizations.document_upload_missing` otherwise), accepts only keys
under its own prefix (`uploadKeyPattern(kind)` in its request schema), stores the key and never a
URL, and serves private files through `signedDownloadUrl()` (5 minutes). A module that must
process a file's content, such as Catalog's and Offers' CSV imports, reads it back with
`read(key, maxBytes)` rather than accepting it in a request body; what every CSV import shares
(reading the table, the cell checks, the row pointers) is in `shared/csv/cells.ts`, while the
columns a file takes and the error codes stay with the module. Removing a document
deletes the object first, then the row, so a failure leaves a row the client can retry rather than
an orphaned row. The bucket comes from `S3_BUCKET_UPLOADS` and `AWS_REGION`; unset, every upload
answers 503 `uploads.storage_unavailable`.

## Events

A module publishes its events through its outbox and reacts to other modules' events with
handlers; the shared code is in `apps/api/src/shared/events`.

**Publishing.** Import `EventsModule.forModule('<module>')` and inject `ModuleOutbox`. Call
`publish` inside the use case's `UnitOfWork.run()`, after the aggregate's own rows:

```ts
await this.outbox.publish({
  type: 'orders.OrderPlaced', // always <module>.<EventName>, the module's own
  aggregateType: 'order',
  aggregateId: order.id,
  sequenceNumber: order.version, // grows with every change of the aggregate
  payload: { orderId: order.id, sellerId: order.sellerId, total: order.total.toString() },
});
```

The row lands in `<module>.outbox_events` in the same transaction as the change. The worker's
relay moves it to one BullMQ job per consumer (`<eventId>-<consumer>`) and sets `published_at`.
Payloads carry ids, codes, amounts and the names of products, categories and sellers that read
copies need, never people's names, phones, emails, addresses or document images. Events that
change no data, such as `search.SearchPerformed`, go through `TransientPublisher` instead: no
outbox row, and dropped with a warning while Redis is down.

**Consuming.** A handler is a provider of the consuming module decorated with `@Subscribes`:

```ts
@Injectable()
@Subscribes({ consumer: 'payments', events: ['orders.OrderDelivered', 'orders.OrderCancelled'] })
export class OnOrderStep implements EventHandler {
  async handle(event: DomainEvent): Promise<void> { ... }
}
```

The worker runs one queue per consumer. Each delivery runs in one transaction with a row of the
consumer's `processed_events`, so a redelivered event is a no-op and a handler that throws is
retried (10 attempts over about 40 minutes) with nothing half-done. A handler must therefore be
safe to rerun, and must throw `UnrecoverableError` for a failure retrying cannot fix. A module
that keeps a copy of another module's data applies an event only when its `sequenceNumber` is
higher than the one it holds. `events: '*'` subscribes to everything (Analytics' archive).
Inside a handler the request context of the original request is current, so logs and any
events it publishes carry the same `requestId`.

**Audit.** A change staff may need to trace later (a setting, a switch, a verification decision;
later orders and payments) also publishes `<module>.AuditRecorded` in the same transaction, built
with `auditEvent()` from `shared/events/audit.ts`: the action, the entity, the changed fields and
their values before and after, never personal values (the module masks or leaves them out).
Platform's `infrastructure/on-audit-recorded.ts` subscribes to `*.AuditRecorded` from every module
and writes `platform.audit_entries` (append-only; the entry's id is the event's, so a redelivery
changes nothing), which staff read at `GET /v1/admin/audit-log`; names for the actor ids come from
Identity's `GET /v1/admin/users`. `platform/application/settings.ts` and `feature-switches.ts`, and
`organizations/application/verification.ts`, show the shape. The first real handler is
`organizations/infrastructure/on-user-erased.ts`: Identity publishes `identity.UserErased` when
an account is erased, and Organizations forgets the person's memberships and a consumer's
addresses. Erasure itself is `identity/application/account.ts` (`erase`); every column that holds
personal data is listed in the module's `apps/db-migrate/modules/<module>/personal-data.yaml`
with what erasure does to it, and CI fails when one is missing (`bin/personal-data-check.js`).

## Messages

The Notifications module sends every message the platform writes to a person: SMS, WhatsApp and
email now, push later. The split is the same as for events: the code decides _when_ a message goes
and _which values_ it carries, staff decide _the words_.

- A kind of message is a line in `modules/notifications/domain/template.ts` (`MESSAGE_KINDS`: the
  values its text may use and sample values for the preview), a seed row in the module's changeset
  (`notifications.templates` + `template_channels` + one `template_translations` row per language)
  and a trigger in `domain/triggers.ts`, which maps an event type to the template and the audience
  (a seller's team through `SellerDirectory.teamOf`, an organization's owners through
  `OrganizationDirectory.membersOf`, or an order's buyer: the member who placed it, from Orders'
  `OrderDirectory`, while still a member, and the owners). Nothing else in the code names a
  template. An event may send several messages or none (`triggersOf`): a step staff take on an
  order goes to the buyer and, in its own words, to the seller's team; an order's own step never
  goes back to the side that took it; a cash payment confirmed by its delivery sends nothing beyond
  the delivery's message.
- The values a message uses come from the event, and what it does not carry is looked up once: the
  names frozen on the order (`OrderDirectory`), the current names of a store or an organization,
  product names per language, and the InstaPay address an order is paid to (Payments'
  `OrderPayments.instapayAddressFor`). Amounts of money (`amounts` in `MESSAGE_KINDS`) travel as
  decimal strings and are written as prices in each person's language (`withAmounts`, through
  `formatPrice` from `@vet/money`), never as JavaScript numbers.
- The messages about orders and payments: to the seller's team `order_placed`, `order_overdue`,
  `order_cancelled_by_buyer`, `order_changed_by_staff`, `payment_proof_submitted` and
  `payment_refund_due`; to the buyer `order_accepted` (with the InstaPay address and amount, or the
  cash to have ready), `order_rejected`, `order_shipped` (courier and tracking number when given),
  `order_delivered`, `order_delivery_failed`, `order_cancelled`, `payment_confirmed` (InstaPay
  only), `payment_proof_rejected` and `payment_refunded`. A store's team also gets
  `settlement_issued` when its monthly statement is out, with the month and the due date written
  out in each person's language (`dates` in `MESSAGE_KINDS`, through `withDates`), and
  `settlement_overdue`, `settlement_payment_recorded` and `settlement_payment_reversed` as it is
  found unpaid and as staff record or reverse its payments.
- The messages about requests for quote: to the store's team `quote_requested` (with the Cairo day
  to answer by) and `quote_closed` (the buyer turned its quote down, closed the request or took
  another store's quote); to the buyer (the member who asked, `Trigger.buyerUserId`, and the
  owners) `quote_submitted` (also for a new revision), `quote_declined` and `quote_withdrawn`. An
  accepted quote speaks through its order's `order_placed`; an expiry sends nothing.
- The messages about defect claims: to the store's team `claim_opened` (with the Cairo day to
  answer by), `claim_disputed` and `claim_withdrawn`; to the buyer (the member who opened the claim
  and the owners) `claim_resolved` (the store's answer and the day to dispute it by); to both sides
  `claim_decided` when staff decide. An answer that stood sends nothing more.
- Texts are ICU messages (`intl-messageformat`), so counts use `plural` with Arabic's six forms.
  Staff edit them at `PUT /v1/admin/notifications/templates/{key}`; a text that does not compile or
  names a value the kind does not carry is refused, and an enabled template must be complete.
- The consumer (`infrastructure/on-notifiable-event.ts`) runs in the worker inside the event's
  transaction and only inserts `notifications.deliveries` rows (one per person and channel, unique
  per event, so a redelivery adds nothing). Contact details are read from Identity's
  `ContactDirectory` at that moment, never copied anywhere else, and erased with the person.
- Providers are never called inside a transaction: the relay (`DeliveryRelay`) hands queued rows to
  one BullMQ queue per channel and the channel jobs (`DeliverySender`) send through the senders in
  `apps/api/src/shared/messaging` (`MESSAGE_SENDERS`, chosen by `EMAIL_PROVIDER`, `SMS_PROVIDER` and
  `WHATSAPP_PROVIDER`). A real provider sits behind a cockatiel breaker and timeout; when the breaker
  opens the channel's queue pauses for thirty seconds without using the jobs' attempts.
- WhatsApp sends only templates Meta has approved: a translation's WhatsApp template (name, Meta
  language code, review status, the values its placeholders take in order) is set by staff, and a
  pending one makes the channel skip with a reason staff can see.
- Another module never sends a message itself: it publishes its event, and a trigger here sends.
  Identity's own sign-in codes and password reset codes use the same senders directly, because they
  are part of signing in rather than notifications.

## Modules

| Module          | Owns                                                                                                                                                                         | Publishes events                                                                                                                                                                                     |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `identity`      | Users, credentials, social logins, sessions, OTP, staff roles, language preference, consent records, staff suspensions                                                       | UserRegistered, UserErased, UserSuspended, UserReinstated, AuditRecorded                                                                                                                             |
| `organizations` | Buyer organizations (clinics, shops, farms), buyer type, members and invites, addresses, verification documents and history, staff blocks                                    | OrganizationCreated, MemberJoined, MemberRoleChanged, MemberRemoved, BuyerVerificationRequested, BuyerVerified, BuyerVerificationRejected, OrganizationBlocked, OrganizationUnblocked, AuditRecorded |
| `sellers`       | Seller profiles, location, delivery regions and fees, team members, status and its history, tax and VAT registration, settlement standing copy                               | SellerUpdated, SellerApproved, SellerSuspended, SellerReinstated, SellerClosed                                                                                                                       |
| `catalog`       | Products, categories, brands, manufacturers, species, active ingredients, pack units, tax categories, product requests, duplicates and merges, translations and slug history | ProductPublished, ProductUpdated, ProductMerged, ProductRequestSubmitted, ProductRequestWithdrawn, ProductRequestDecided, CatalogTermUpdated, AuditRecorded                                          |
| `offers`        | Seller offers on products: price, tiers, MOQ, expiry; stock levels, reservations and own-stock receipts; offers CSV files; read copies of seller status and delivery regions | OfferChanged, StockLow, AuditRecorded                                                                                                                                                                |
| `search`        | One search document per product and language, built from Catalog and Offers events; stop words and synonyms                                                                  | SearchPerformed (transient)                                                                                                                                                                          |
| `checkout`      | Carts, and checkout that splits into one order per seller                                                                                                                    | CheckoutCompleted                                                                                                                                                                                    |
| `orders`        | Orders, lines (price, tier, VAT, commission and product names frozen at checkout), status history, shipments                                                                 | OrderPlaced, OrderAccepted, OrderRejected, OrderShipped, OrderDelivered, OrderDeliveryFailed, OrderCancelled, OrderClosed, OrderOverdue, AuditRecorded                                               |
| `payments`      | One payment per order (COD, InstaPay now; gateways later), InstaPay proofs and their review, confirmation, refunds, sellers' InstaPay addresses                              | PaymentOpened, PaymentConfirmed, PaymentFailed, PaymentRefundDue, PaymentRefunded, PaymentProofSubmitted, PaymentProofRejected, AuditRecorded                                                        |
| `quotes`        | Requests for quote, seller quotes on their own offers with revisions, expiry, conversion to order                                                                            | QuoteRequested, QuoteSubmitted, QuoteDeclined, QuoteWithdrawn, QuoteAccepted, QuoteRejected, QuoteExpired, QuoteCancelled                                                                            |
| `claims`        | Defect and expiry claims, photos, the store's answer, disputes, staff decisions, status history                                                                              | ClaimOpened, ClaimResolved, ClaimDisputed, ClaimWithdrawn, ClaimClosed, AuditRecorded                                                                                                                |
| `commission`    | Commission agreements and promo periods (append-only), commission calculation, monthly statements, adjustments, seller payments                                              | AuditRecorded, SettlementIssued, SettlementPaymentRecorded, SettlementOverdue                                                                                                                        |
| `notifications` | SMS, WhatsApp, email, later push; templates with one translation row per language; deliveries                                                                                | AuditRecorded                                                                                                                                                                                        |
| `platform`      | Feature switches, typed settings, regions (Egypt's governorates), languages, VAT rates per tax category, audit log                                                           | FeatureToggled, AuditRecorded                                                                                                                                                                        |
| `analytics`     | Event inbox and archive; reporting facts; daily view and search counts; first-touch attribution                                                                              | none                                                                                                                                                                                                 |
