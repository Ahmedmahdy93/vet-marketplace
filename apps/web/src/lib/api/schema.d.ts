// Generated from apps/api/openapi.json by scripts/api-types.js. Do not edit: run `pnpm --filter @vet/web api:types`.
export interface paths {
    "/v1/admin/analytics/replays": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Project the failed events again
         * @description Gives every event that failed all its tries a fresh set and starts the projector at once. Projecting an event twice changes nothing more, so a replay is always safe; fix the cause first, or the events fail again.
         */
        post: operations["adminAnalytics.replay"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/analytics/status": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Analytics' projection and nightly checks
         * @description The events stored and not projected yet, those that failed every try (the newest 20 with their error), the latest run of each nightly check (the orders placed and closed the day before against Orders, store by store, and the statements of the month before against Commission, with every gap found), and the server events waiting for PostHog or refused by it.
         */
        get: operations["adminAnalytics.status"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/audit-log": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Who changed what
         * @description Newest first. Filter by entity or actor; for older entries send the previous answer’s nextCursor as before. Values never include personal data; actor names come from GET /v1/admin/users.
         */
        get: operations["adminAuditLog.list"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/catalog/duplicates": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * List pairs of products that may be one
         * @description Two live products whose names in one language are the same or close, scored by that closeness plus what else they share: brand, pack size, category. Best score first; names in the response language. Pairs staff dismissed are left out. Merge a pair with POST /v1/admin/catalog/products/{id}/merge, sending the other as the duplicate.
         */
        get: operations["adminDuplicates.list"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/catalog/duplicates/dismissals/{productId}/{otherId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /**
         * Dismiss a pair as two different products
         * @description The finder stops listing the pair, in either order, until the dismissal is deleted. Audited.
         */
        put: operations["adminDuplicates.dismiss"];
        post?: never;
        /**
         * List a dismissed pair again
         * @description 404 when the pair was not dismissed. Audited.
         */
        delete: operations["adminDuplicates.restore"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/catalog/exports/products": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Export products as a CSV file
         * @description Every live product the filters match, in the columns the import takes, with a UTF-8 byte order mark so Excel reads Arabic. References are written as a person would type them: a slug or name in the response language, a code for species and pack units. Filter by missingLanguage for the file a translator fills in; template gives the header line alone.
         */
        get: operations["adminCsv.exportProducts"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/catalog/exports/terms/{kind}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Export the terms of a kind as a CSV file
         * @description Every live term of the kind, in the columns the import takes, with a UTF-8 byte order mark. A category names its parent by slug in the response language.
         */
        get: operations["adminCsv.exportTerms"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/catalog/image-fetches": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * List the pictures an import left for the worker to fetch
         * @description Every address a products file named, newest first, with whether the worker fetched it (done, with the image attached to the product), could not (failed, with the reason) or has not yet (queued). Filter by product or status.
         */
        get: operations["adminCsv.listImageFetches"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/catalog/imports/products": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Import products from a CSV file
         * @description The file is a CSV the browser uploaded with POST /v1/uploads (kind catalog_import): UTF-8, a header line, one row per entry, the columns an export writes. A row matches an entry by id, else by barcode or code, else by a slug or an exact name it gives, and is created when nothing matches; a cell left empty keeps what the entry has. Every row runs through the same rules as the editor, in one transaction. Any row with an error rolls the whole run back and 422 catalog.import_invalid lists each error in errors, with a pointer such as /rows/7/name_en (rows as a spreadsheet numbers them, the header being row 1). Mode validate runs the same check and never writes. A products file names its category, brand, manufacturer and ingredients by id, slug or exact name, species and pack units by code or name; lists separate items with a semicolon, ingredients as "name: strength". A status column of published publishes the row once it is complete, draft takes it off the storefront. An id or barcode of a product since merged into another changes that product. The images column lists pictures separated by semicolons: keys of product_image uploads or the links an export wrote are attached (a picture the product has is left as it is), and http(s) addresses on other sites are fetched by the worker after the import (imagesQueued, followed at GET /v1/admin/catalog/image-fetches); a file never removes a picture. A new row whose name is close to a product already there goes through with a catalog.possible_duplicate warning naming that product.
         */
        post: operations["adminCsv.importProducts"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/catalog/imports/terms/{kind}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Import terms of a kind from a CSV file
         * @description The file is a CSV the browser uploaded with POST /v1/uploads (kind catalog_import): UTF-8, a header line, one row per entry, the columns an export writes. A row matches an entry by id, else by barcode or code, else by a slug or an exact name it gives, and is created when nothing matches; a cell left empty keeps what the entry has. Every row runs through the same rules as the editor, in one transaction. Any row with an error rolls the whole run back and 422 catalog.import_invalid lists each error in errors, with a pointer such as /rows/7/name_en (rows as a spreadsheet numbers them, the header being row 1). Mode validate runs the same check and never writes. A terms file has id, then code for species and pack units, parent (a category by id, slug or name) and position for categories, then name_<lang>, description_<lang> (categories) and slug_<lang> (categories and brands).
         */
        post: operations["adminCsv.importTerms"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/catalog/launch-terms": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Load the launch terms
         * @description The spec's nine launch categories, the species and the pack units, in Arabic and English, created like any other term. Safe to call again: what exists is left as staff have it.
         */
        post: operations["adminTerms.loadLaunchTerms"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/catalog/product-requests": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * List product requests
         * @description Every seller's, newest first; filter by status or seller. Page with nextCursor.
         */
        get: operations["adminProductRequests.list"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/catalog/product-requests/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** One product request */
        get: operations["adminProductRequests.get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/catalog/product-requests/{id}/approve": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Approve a product request
         * @description Either name the product the request is about (productId; 422 catalog.unknown_reference for an unknown one) or send the product to create from it as a draft, which takes the request's photos as its images; publish the draft separately once it is complete. Send the version you read. 409 catalog.request_not_open once decided or withdrawn. Publishes catalog.ProductRequestDecided and an audit entry.
         */
        post: operations["adminProductRequests.approve"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/catalog/product-requests/{id}/reject": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Reject a product request
         * @description With a reason the seller reads. Send the version you read. 409 catalog.request_not_open once decided or withdrawn. Publishes catalog.ProductRequestDecided and an audit entry.
         */
        post: operations["adminProductRequests.reject"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/catalog/products": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * List products
         * @description Every product, newest first, with its text in every language, what it still lacks to be published, and its images. Filter by status, category, brand, manufacturer, species, a missing language, or a piece of a name or a barcode. Page with nextCursor.
         */
        get: operations["adminProducts.list"];
        put?: never;
        /**
         * Create a product
         * @description As a draft, with its text in one or more languages (422 catalog.translation_required without any). Each translation gets an address from its name unless one is given; an address another product has or once had answers 409 catalog.slug_taken. The category, brand, manufacturer, pack unit, species, ingredients and tax category must exist (422 catalog.unknown_reference, naming the field). A barcode another live product has answers 409 catalog.barcode_taken. Publishes catalog.ProductUpdated and an audit entry.
         */
        post: operations["adminProducts.create"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/catalog/products/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * One product
         * @description A deleted product is returned with deletedAt set.
         */
        get: operations["adminProducts.get"];
        /**
         * Change a product
         * @description Send the version you read; 409 common.version_conflict when it changed since. Languages in translations are written, the rest keep their text; a translation keeps its address unless a new one is sent, so links stay valid, and every address ever used keeps redirecting. speciesCodes and ingredients replace their lists when given. A published product must keep what publishing needs (422 catalog.publish_incomplete lists the gaps). A change that alters nothing is a no-op.
         */
        put: operations["adminProducts.update"];
        post?: never;
        /**
         * Delete a product
         * @description Marks it deleted and hides it from buyers; its rows, addresses and images stay, since offers and order lines may point at it.
         */
        delete: operations["adminProducts.remove"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/catalog/products/{id}/images": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /**
         * Reorder the images
         * @description Every image id of the product, once each, in the new order; the first is the main image.
         */
        put: operations["adminProducts.reorderImages"];
        /**
         * Attach an image
         * @description Upload the file with POST /v1/uploads (kind product_image) first, then send its key; it becomes the last image (422 catalog.image_upload_missing when nothing was uploaded under the key, 422 catalog.too_many_images past the limit). The product gets a new version.
         */
        post: operations["adminProducts.attachImage"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/catalog/products/{id}/images/{imageId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /**
         * Remove an image
         * @description Removes the image and deletes its file.
         */
        delete: operations["adminProducts.removeImage"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/catalog/products/{id}/merge": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Merge a duplicate into this product
         * @description This product stays and takes from the duplicate only what it lacks: a barcode, a brand, a manufacturer, a pack size, a description, a whole language, species, ingredients and images up to the limit. Every address the duplicate ever had now leads here; its offers move here (a seller with offers on both keeps the one here); search drops it. The duplicate ends deleted with mergedIntoId set. Send both versions as read (409 common.version_conflict). 422 catalog.merge_same_product for one product twice; 409 catalog.merge_target_draft when the duplicate is published and this product is not, since buyers would lose the page. Publishes catalog.ProductMerged, catalog.ProductUpdated and audit entries for both.
         */
        post: operations["adminProducts.merge"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/catalog/products/{id}/publish": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Publish a product
         * @description Makes it visible to buyers once it has a name, address and description in every required language and a pack size; otherwise 422 catalog.publish_incomplete lists each missing field by JSON pointer. Publishes catalog.ProductPublished and an audit entry.
         */
        post: operations["adminProducts.publish"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/catalog/products/{id}/unpublish": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Unpublish a product
         * @description Takes it off the storefront; its addresses keep redirecting once it is back. 409 catalog.not_published while it is a draft.
         */
        post: operations["adminProducts.unpublish"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/catalog/terms/{kind}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * List the terms of a kind
         * @description Every term with its text in every language and the languages it still lacks, for the translation editor and its "missing a language" filter. Categories come by position, then creation.
         */
        get: operations["adminTerms.list"];
        put?: never;
        /**
         * Create a term
         * @description With its text in one or more languages (422 catalog.translation_required without any). A category or brand gets an address per language from its name unless one is given; an address another term has or once had answers 409 catalog.slug_taken. Species and pack units need a code (409 catalog.code_taken when used). Publishes catalog.CatalogTermUpdated and an audit entry.
         */
        post: operations["adminTerms.create"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/catalog/terms/{kind}/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * One term
         * @description A deleted category or brand is returned with deletedAt set.
         */
        get: operations["adminTerms.get"];
        /**
         * Change a term
         * @description Send the version you read; 409 common.version_conflict when it changed since. Languages in translations are written, the rest keep their text; a translation keeps its address unless a new one is sent, so links stay valid, and every address ever used keeps redirecting. A change that alters nothing is a no-op.
         */
        put: operations["adminTerms.update"];
        post?: never;
        /**
         * Delete a term
         * @description Categories and brands are marked deleted and keep their addresses; the other kinds are removed. 409 catalog.term_in_use while products or sub-categories point at it.
         */
        delete: operations["adminTerms.remove"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/claims": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Every claim
         * @description Newest first. Filter by status (disputed: waiting for staff), store, organization, or unanswered=true for open claims past the store's 3 days; page with nextCursor.
         */
        get: operations["adminClaims.list"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/claims/{claimId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** One claim */
        get: operations["adminClaims.get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/claims/{claimId}/decide": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Decide the claim for good
         * @description Staff step in on a claim that is not over, disputed or not: refund (at most the packs claimed at the price paid), replace or reject, always with the reason both sides read. The claim closes; the buyer and the store's team are told, and Commission credits the commission on a refund. 422 common.validation_failed with claims.invalid_amount or claims.refund_too_large on /refundAmount; 409 claims.claim_not_open once the claim is over, common.version_conflict.
         */
        post: operations["adminClaims.decide"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/claims/{claimId}/photos/{photoId}/file-url": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * A link to one of the claim's photos
         * @description A signed link valid for 5 minutes.
         */
        get: operations["adminClaims.photoUrl"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/features": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List the feature switches */
        get: operations["adminFeatures.list"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/features/{key}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /**
         * Turn a feature on or off
         * @description Takes effect at once for every client, without a release. A flip is recorded as a platform.FeatureToggled event with the admin as its actor.
         */
        put: operations["adminFeatures.set"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/notifications/deliveries": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * What was sent
         * @description Newest first; filter by person, status, channel or template. Addresses are masked. For older rows send the previous answer’s nextCursor as before.
         */
        get: operations["adminNotifications.listDeliveries"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/notifications/deliveries/{deliveryId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** One delivery */
        get: operations["adminNotifications.getDelivery"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/notifications/deliveries/{deliveryId}/retry": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Send a failed delivery again
         * @description Queues it again; 409 notifications.delivery_not_failed unless it failed.
         */
        post: operations["adminNotifications.retry"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/notifications/templates": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The message templates
         * @description Every message the platform sends, with its words in each language, its channels and whether it is on. The code decides when a message goes; staff decide the words.
         */
        get: operations["adminNotifications.list"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/notifications/templates/{key}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** One template */
        get: operations["adminNotifications.get"];
        /**
         * Change a template
         * @description Replaces the channels and every translation. A text must format as an ICU message and use only the values the message carries; an enabled template needs a body in every required language, a subject when email is a channel, and an approved WhatsApp template when WhatsApp is (422 notifications.template_incomplete lists each gap). Carries the version read; 409 when stale. Every change is an audit entry.
         */
        put: operations["adminNotifications.update"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/notifications/templates/{key}/preview": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Preview a template
         * @description The saved words of one language as a person would read them, with the message's sample values unless values are given.
         */
        post: operations["adminNotifications.preview"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/notifications/test-messages": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Send a test message to a person
         * @description Queues the test template to the person in their language on each channel (their own channels unless some are named; 422 notifications.no_address_for_channel for a named channel they have no address for). The worker sends it; GET /v1/admin/notifications/deliveries shows what happened.
         */
        post: operations["adminNotifications.sendTest"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/offers": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The offers
         * @description Every seller, newest first; filter by seller, product or status. Page with cursor.
         */
        get: operations["adminOffers.list"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/offers/{offerId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** One offer, whoever sells it */
        get: operations["adminOffers.get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/orders": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Every order
         * @description Newest first, with the totals, the commission and the late flag of each. Filter by status, seller, organization, the Cairo days it was placed, an order or checkout number, or late orders; page with nextCursor.
         */
        get: operations["adminOrders.list"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/orders/{orderId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * One order
         * @description The order as the seller sees it, with who took each step and the steps staff may take now.
         */
        get: operations["adminOrders.get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/orders/{orderId}/invoice": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * An order's invoice
         * @description The order's invoice, the same document for the buyer, the store and staff: the store's legal and trade names, registers and address and the buyer's name, tax number and delivery address as the order copied them, the lines with the product and pack names in every language, the totals and the return rule. It carries the order's number and is dated by the delivery. 409 orders.invoice_not_available until the order is delivered, and for an order that ended without a delivery.
         */
        get: operations["adminOrders.invoice"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/orders/{orderId}/payment": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * An order's payment
         * @description The payment with its proofs and the steps staff may take now.
         */
        get: operations["adminPayments.get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/orders/{orderId}/payment/confirm": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Confirm that the money is in
         * @description An InstaPay transfer the platform received, or the cash the courier collected for an own-stock order. The platform store's payments only: a marketplace seller confirms its own (409 payments.not_own_stock). 409 payments.invalid_status_transition when the payment is not in a status this step starts from, 409 common.version_conflict for a stale version.
         */
        post: operations["adminPayments.confirm"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/orders/{orderId}/payment/proofs/{proofId}/file-url": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * A short-lived link to a proof's file
         * @description Proof files are private: the link works for five minutes.
         */
        get: operations["adminPayments.proofFile"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/orders/{orderId}/payment/proofs/{proofId}/reject": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Reject a proof
         * @description The proof does not show the money: the buyer reads the reason and can send another. The platform store's payments only: a marketplace seller confirms its own (409 payments.not_own_stock). 409 payments.proof_not_open once the proof was reviewed.
         */
        post: operations["adminPayments.rejectProof"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/orders/{orderId}/payment/refund": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Record a refund
         * @description The money owed back went back to the buyer, with the transfer's reference if there is one. The platform store's payments only: a marketplace seller confirms its own (409 payments.not_own_stock). 409 payments.invalid_status_transition when the payment is not in a status this step starts from, 409 common.version_conflict for a stale version.
         */
        post: operations["adminPayments.refund"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/orders/{orderId}/status": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Change an order's status
         * @description Any step the buyer or the seller could take (accept, reject, ship, deliver, not delivered, cancel), on their behalf, with a reason; closing stays the claim window's. The step moves the stock as it would for them, and the history and the audit log keep it with the staff member as its actor. 409 orders.invalid_status_transition when the order is not in the status the step starts from, 409 common.version_conflict for a stale version.
         */
        post: operations["adminOrders.changeStatus"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/organizations": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Buyer organizations
         * @description Newest first, with how many members each has. Filter by part of the name or the whole tax number (q), buyer type, verification status and status (blocked). Their orders are on the orders desk, GET /v1/admin/orders?organizationId=.
         */
        get: operations["adminOrganizations.list"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/organizations/{organizationId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * A buyer organization, for staff
         * @description Its members (display names, roles and whether their account may sign in; never contact data), addresses, verification history and every block. 404 common.not_found.
         */
        get: operations["adminOrganizations.get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/organizations/{organizationId}/block": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Block an organization
         * @description It can no longer check out, ask for quotes or accept one (403 organizations.organization_blocked); its members still sign in, read their orders, pay for them and open claims, and they read the reason. Orders already placed go on; cancel them from the orders desk if needed. 409 common.version_conflict, 409 organizations.invalid_status_transition when it is blocked already.
         */
        post: operations["adminOrganizations.block"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/organizations/{organizationId}/documents": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * A buyer's verification documents
         * @description For the decision.
         */
        get: operations["adminVerifications.listDocuments"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/organizations/{organizationId}/documents/{documentId}/download-url": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** A short-lived link to a verification document */
        get: operations["adminVerifications.downloadUrl"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/organizations/{organizationId}/unblock": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Unblock an organization
         * @description It may buy again. 409 common.version_conflict, 409 organizations.invalid_status_transition when it is not blocked.
         */
        post: operations["adminOrganizations.unblock"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/organizations/{organizationId}/verification": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Approve or reject a buyer
         * @description A rejection needs a reason, which the buyer sees (422 organizations.rejection_needs_reason). 409 organizations.verification_not_pending unless the buyer asked and nobody decided yet. Approval publishes organizations.BuyerVerified.
         */
        post: operations["adminVerifications.decide"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/payments": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Every payment
         * @description Newest first. Filter by status, method, seller, organization, the platform store's own (ownStock=true) or a proof waiting for review; page with nextCursor.
         */
        get: operations["adminPayments.list"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/quote-requests": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Every request for quote
         * @description Newest first, with the items and every quote. Filter by status, organization or a store asked; page with nextCursor.
         */
        get: operations["adminQuotes.list"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/quote-requests/{requestId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** One request for quote */
        get: operations["adminQuotes.get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/search/rebuild": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Rebuild the search index
         * @description Reads every term, product and offer again through their modules and rewrites the documents, in the background. For after a change to the normaliser or a lost event; a request while one is queued joins it.
         */
        post: operations["adminSearch.rebuildIndex"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/search/stop-words/{language}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The stop words of a language
         * @description Words a query ignores, such as "for" or "و", with the stem each becomes.
         */
        get: operations["adminSearch.stopWords"];
        /**
         * Replace the stop words of a language
         * @description The whole list at once; queries use the new list within a minute. An unknown language answers 422 search.unknown_language. Audited.
         */
        put: operations["adminSearch.replaceStopWords"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/search/synonyms": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The synonym groups of a language
         * @description Oldest first. A query with a word of a group also matches the other words.
         */
        get: operations["adminSearch.synonyms"];
        put?: never;
        /**
         * Add a synonym group
         * @description Two or more words of one language. A word already in another group answers 409 search.synonym_conflict; a word with nothing to index (punctuation only, or a stop-word-like particle) answers 422 search.invalid_word. Audited.
         */
        post: operations["adminSearch.createSynonyms"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/search/synonyms/{groupId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /**
         * Remove a synonym group
         * @description Audited.
         */
        delete: operations["adminSearch.deleteSynonyms"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/sellers": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The sellers
         * @description Newest first; filter by status or by part of a name. Page with cursor.
         */
        get: operations["adminSellers.list"];
        put?: never;
        /**
         * Create a seller
         * @description For a business that signed the seller agreement, or the platform's own store (isPlatform; 409 sellers.platform_seller_exists for a second one). The seller starts pending with no team: invite its owner with POST /v1/admin/sellers/{sellerId}/invites, then approve it.
         */
        post: operations["adminSellers.create"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/sellers/{sellerId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * One seller
         * @description With the governorates it delivers to.
         */
        get: operations["adminSellers.get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /**
         * Change a seller's profile
         * @description Send the version you read; 409 common.version_conflict when it changed since. A closed seller cannot be changed.
         */
        patch: operations["adminSellers.update"];
        trace?: never;
    };
    "/v1/admin/sellers/{sellerId}/approve": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Approve a pending seller
         * @description The seller becomes active and may list offers. 409 sellers.invalid_status_change unless it is pending. Publishes sellers.SellerApproved.
         */
        post: operations["adminSellers.approve"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/sellers/{sellerId}/close": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Close a seller for good
         * @description From any status but closed; nothing reopens it. Also how a rejected application ends, with the reason in words. Publishes sellers.SellerClosed.
         */
        post: operations["adminSellers.close"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/sellers/{sellerId}/commission": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * A seller's commission terms
         * @description Every agreement and promo period the seller ever had, latest first, and the percent in effect now for a product with no category agreement. Rows are history: an ended one keeps its end, a withdrawn one ends where it starts.
         */
        get: operations["adminCommission.view"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/sellers/{sellerId}/commission/agreements": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Set a commission percent
         * @description For one category (and the categories under it) or for all categories, from now or a later time. The agreement in effect then ends there, agreements planned after it are withdrawn, and the new one is open-ended. Orders already placed keep their percent. 422 commission.start_in_past for a start behind now, 422 commission.unknown_category for a category that is not live. The seller's percent is audited.
         */
        post: operations["adminCommission.setAgreement"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/sellers/{sellerId}/commission/agreements/{periodId}/end": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * End an agreement
         * @description Ends it now, or withdraws it when it has not begun; the category's parent, the all-categories agreement or the platform default applies from then on. 409 commission.period_closed once it is over.
         */
        post: operations["adminCommission.endAgreement"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/sellers/{sellerId}/commission/promo-periods": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Add a promo period
         * @description A percent (0% unless given) that replaces every agreement of the seller between two times. The promo in effect at its start ends there and promos planned inside it are withdrawn. 422 commission.end_before_start unless the end lies after the start.
         */
        post: operations["adminCommission.addPromoPeriod"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/sellers/{sellerId}/commission/promo-periods/{periodId}/end": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * End a promo period
         * @description Ends it now, or withdraws it when it has not begun; the seller's agreements apply from then on. 409 commission.period_closed once it is over.
         */
        post: operations["adminCommission.endPromoPeriod"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/sellers/{sellerId}/delivery-zones": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /**
         * Set the governorates a seller delivers to
         * @description For a seller whose team is not on the platform yet, such as the first supplier: the whole list at once, as its owner would send it to PUT /v1/sellers/{sellerId}/delivery-zones. Send the version you read; 409 common.version_conflict when it changed since.
         */
        put: operations["adminSellers.replaceDeliveryZones"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/sellers/{sellerId}/invites": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Invite someone to a seller's team
         * @description For a seller staff created: pass the code to the business; whoever signs in and sends it to POST /v1/seller-invites/accept joins with this role, owner by default here. The code works once and for seven days.
         */
        post: operations["adminSellers.invite"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/sellers/{sellerId}/members": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * A seller's team
         * @description Display names only, never contact data.
         */
        get: operations["adminSellers.team"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/sellers/{sellerId}/offers": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The seller's offers
         * @description Newest first; filter by status or product. Page with cursor.
         */
        get: operations["adminSellerOffers.list"];
        put?: never;
        /**
         * List a product
         * @description A new offer on a published product, active at once; one live offer per product and seller (409 offers.offer_already_exists). Only an active seller may list (409 offers.seller_not_active). Tiers must each cost less per unit than the offer price and than every smaller tier.
         */
        post: operations["adminSellerOffers.create"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/sellers/{sellerId}/offers/{offerId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * One offer
         * @description Another seller's offer answers 404.
         */
        get: operations["adminSellerOffers.get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /**
         * Change an offer
         * @description Price, tiers, minimum quantity, lead time, expiry window, note or the low-stock threshold. Send the version you read; 409 common.version_conflict when it changed since. A withdrawn offer cannot be changed (409 offers.offer_withdrawn). The stock count has its own call.
         */
        patch: operations["adminSellerOffers.update"];
        trace?: never;
    };
    "/v1/admin/sellers/{sellerId}/offers/{offerId}/pause": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Pause an offer
         * @description Buyers stop seeing it until it is resumed. Only an active offer (409 offers.invalid_status_change).
         */
        post: operations["adminSellerOffers.pause"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/sellers/{sellerId}/offers/{offerId}/resume": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Resume a paused offer */
        post: operations["adminSellerOffers.resume"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/sellers/{sellerId}/offers/{offerId}/stock": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /**
         * Count the stock
         * @description Sets the packs on hand to what you counted, as long as the count still is what you saw (seen); otherwise 409 offers.stock_changed tells the current count. The count cannot go below what buyers hold (422 offers.stock_below_reserved). Counts never conflict with price edits: no version is checked.
         */
        put: operations["adminSellerOffers.setStock"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/sellers/{sellerId}/offers/{offerId}/withdraw": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Withdraw an offer
         * @description Ends the offer for good; list the product again with a new offer when needed.
         */
        post: operations["adminSellerOffers.withdraw"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/sellers/{sellerId}/offers/export": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Export the seller's offers as a CSV file
         * @description Every offer that is not withdrawn (or those in one status), in the columns the import takes, with a UTF-8 byte order mark so Excel reads Arabic: the offer and product ids, the barcode and the product name in the response language, status, prices and tiers ("10: 110.50; 50: 100.00"), minimum quantity, lead time, expiry window, note, the count on hand written as both on_hand and stock_seen, and the low-stock threshold. Count the shelf into on_hand, leave stock_seen as exported, and import the file back. template gives the header line alone.
         */
        get: operations["adminSellerOffers.exportCsv"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/sellers/{sellerId}/offers/import": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Import offers from a CSV file
         * @description The file is a CSV the browser uploaded with POST /v1/uploads (kind offer_import): UTF-8, a header line, one row per offer, the columns an export writes. A row with offer_id changes that offer; a row without names its product by product_id, barcode or product_name (the exact name in any language) and creates the offer, or changes the live offer the seller already has on that product. A cell left empty keeps what the offer has; a count in on_hand is written only while stock_seen still is the count on the shelf (the export fills both); status moves the offer with pause, resume or withdraw. Every row runs through the same rules as the editor, in one transaction. Any row with an error rolls the whole run back and 422 offers.import_invalid lists each error in errors, with a pointer such as /rows/7/unit_price (rows as a spreadsheet numbers them, the header being row 1). Mode validate runs the same check and never writes.
         */
        post: operations["adminSellerOffers.importCsv"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/sellers/{sellerId}/payment-methods": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * How buyers pay a seller
         * @description Cash on delivery always; InstaPay while the seller has an address. 404 for an unknown seller.
         */
        get: operations["adminPayments.methods"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/sellers/{sellerId}/payment-methods/instapay": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /**
         * Set a seller's InstaPay address
         * @description Admins only; for the platform's own store, this is where buyers of own stock transfer. The InstaPay payment address (name@instapay) or the mobile number registered with InstaPay; null turns InstaPay off. Orders placed before keep the address they were placed with. 422 payments.invalid_instapay_address, 409 common.version_conflict for a stale version.
         */
        put: operations["adminPayments.setInstapay"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/sellers/{sellerId}/reinstate": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Reinstate a suspended seller
         * @description Back to active. 409 sellers.invalid_status_change unless it is suspended. Publishes sellers.SellerReinstated.
         */
        post: operations["adminSellers.reinstate"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/sellers/{sellerId}/reports/products": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * A store's best-selling products
         * @description The products that sold the most in the period by GMV, with the orders and packs; a product merged into another counts under the one it went into. Named in the response language, else the platform's default, else any.
         */
        get: operations["adminReports.products"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/sellers/{sellerId}/reports/sales": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * A store's sales by day
         * @description Per Cairo day of the period (the last 30 days by default, at most 366): the orders placed and their lines (GMV, without delivery fees, whatever became of the orders), and the orders closed (delivered and past the claim window) with their lines (net sales) and the commission stored on them; totals with the average order value. Analytics builds these from the order events within a minute or so; 422 analytics.invalid_period for a period that starts after it ends or is too long.
         */
        get: operations["adminReports.sales"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/sellers/{sellerId}/score": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /**
         * Set a seller's score
         * @description From 0 to 100. Among offers in stock at the same price, the higher score ranks first. New sellers start at 50.
         */
        put: operations["adminSellers.setScore"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/sellers/{sellerId}/status-changes": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** A seller's status history */
        get: operations["adminSellers.statusChanges"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/sellers/{sellerId}/suspend": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Suspend an active seller
         * @description Its offers stop showing until it is reinstated. A reason is required and the seller reads it (422 sellers.suspension_needs_reason). Publishes sellers.SellerSuspended.
         */
        post: operations["adminSellers.suspend"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/settings": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** The platform settings */
        get: operations["adminSettings.current"];
        /**
         * Change platform settings
         * @description Send the version read with GET; a stale one answers 409 common.version_conflict. A missing setting keeps its value. Every change is recorded in the audit log with the admin as its actor.
         */
        put: operations["adminSettings.update"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/statement-adjustments": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Statement adjustments
         * @description Newest first. Filter by seller, kind and whether they wait for a statement; page with nextCursor.
         */
        get: operations["adminAdjustments.list"];
        put?: never;
        /**
         * Set a correction for a store's next statement
         * @description A signed amount in whole piastres (negative credits the store, positive charges it) with the reason the store reads; the store's next statement takes it, and VAT applies to it as to the commission. Audited. A click sent twice with the same key records one correction. 404 for an unknown store, 409 commission.own_store_not_billed for the platform's own store, 422 commission.invalid_amount for zero or part of a piastre.
         */
        post: operations["adminAdjustments.correct"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/statements": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Sellers' monthly statements
         * @description Newest first, without their lines. Filter by seller, month (yyyy-mm), status and whether they are overdue; page with nextCursor.
         */
        get: operations["adminStatements.list"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/statements/{statementId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * A statement with its lines, adjustments and payments
         * @description Every order line it bills with the price charged, the line total, the commission percent and amount, and the promo period or agreement that set the percent; the claim credits, corrections and carried credit it took; the payments and reversals recorded against it.
         */
        get: operations["adminStatements.get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/statements/{statementId}/payments": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Record a payment against a statement
         * @description What the store paid, how and on which Cairo day, with the transfer's or receipt's number when there is one. The statement is settled once the payments cover it; a store suspended for overdue statements is reinstated once none is left. 409 common.version_conflict, 409 commission.statement_settled, 422 commission.invalid_amount (not above zero or not whole piastres), commission.payment_too_large (more than the balance) or commission.invalid_received_on (a day after today).
         */
        post: operations["adminStatements.recordPayment"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/statements/{statementId}/payments/{paymentId}/reverse": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Reverse a payment typed wrong
         * @description Records a negative row that takes the payment back, with the reason; nothing is ever changed or deleted. A statement left owing is open again, and counts as overdue again if it was. 404 for another statement's payment, 409 common.version_conflict, 409 commission.payment_not_reversible for a reversal, 409 commission.payment_already_reversed.
         */
        post: operations["adminStatements.reversePayment"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/statements/runs": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Run a month's statements
         * @description Queues one job per seller with order lines that closed by the end of the month, or claim credits or corrections recorded by then, waiting for a statement. The worker issues each seller's statement for that month unless it has one; the run on the 1st does the same for the month that ended. 422 commission.month_not_over for the running month or a later one.
         */
        post: operations["adminStatements.queue"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/stock-receipts": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The receipts of own stock
         * @description Newest first; filter by offer, seller, product or the days received. Page with cursor.
         */
        get: operations["adminStock.list"];
        put?: never;
        /**
         * Record a delivery of own stock
         * @description Adds the packs to the offer's count on hand and folds their cost into the weighted average cost, which own-stock order lines carry. Only for an offer of the platform's store (409 offers.not_own_stock); a withdrawn offer answers 409 offers.offer_withdrawn. Receipts are never changed or deleted; a mistake is corrected by counting the shelf.
         */
        post: operations["adminStock.receive"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/tax-rates": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * VAT rates per tax category
         * @description Every period of every tax category, and each category's rate today. Catalog gives each product a tax category; checkout copies the percent of the order's day onto every line.
         */
        get: operations["adminTaxRates.list"];
        put?: never;
        /**
         * Add a VAT rate from a date
         * @description Starts a new period for the category; its current period ends the day before. The start must come after the current period began (422 platform.tax_rate_not_later). Recorded in the audit log with the admin as its actor. Orders keep the percent they were placed with.
         */
        post: operations["adminTaxRates.add"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/users": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Display names of users by id
         * @description For staff screens that show who did what, such as the audit log. Names only, never contact data; erased and unknown ids are left out.
         */
        get: operations["adminUsers.names"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/users/{userId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * An account, for staff
         * @description Its display name, status, staff role, when it was last used and every suspension and reinstatement. Never the email or phone number. 404 common.not_found for an unknown id.
         */
        get: operations["adminUsers.get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/users/{userId}/reinstate": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Reinstate a suspended account
         * @description The person may sign in again. 409 common.version_conflict, 409 identity.invalid_status_transition when the account is not suspended.
         */
        post: operations["adminUsers.reinstate"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/users/{userId}/suspend": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Suspend an account
         * @description Blocks the person: every session is signed out, and sign-in, refresh, SMS codes and password reset answer 403 identity.account_suspended; an access token already out lapses within its 15 minutes. Their organizations and stores stay as they are. 409 identity.cannot_suspend_self, 409 common.version_conflict, 409 identity.invalid_status_transition when the account is not active.
         */
        post: operations["adminUsers.suspend"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/verifications": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Buyers awaiting a verification decision
         * @description Oldest request first, with how many documents each attached.
         */
        get: operations["adminVerifications.pending"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/auth/otp/request": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Send a sign-in code by SMS
         * @description Answers 202 whether or not the phone has an account, so nobody can learn who has one. One code a minute and five an hour per phone; a code works for ten minutes and five wrong tries. Only while the sms_otp switch is on.
         */
        post: operations["auth.requestOtp"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/auth/otp/verify": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Sign in with the SMS code
         * @description Opens an account for a new phone, with the phone verified, or signs into the account that has it. Send X-Platform and X-App-Version as for a password sign-in.
         */
        post: operations["auth.verifyOtp"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/auth/password-reset/confirm": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Set a new password with the reset code
         * @description Every session of the account is signed out: sign in again with the new password. A sign-in lockout on the identifier is lifted, and the email or phone counts as verified.
         */
        post: operations["auth.confirmPasswordReset"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/auth/password-reset/request": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Send a password reset code
         * @description By SMS to a phone or by email to an address. Answers 202 whether or not the identifier has an account, so nobody can learn who has one. One code a minute and five an hour per identifier; a code works for ten minutes and five wrong tries.
         */
        post: operations["auth.requestPasswordReset"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/auth/refresh": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Trade a refresh token for new tokens
         * @description Each refresh token works once. Using one twice signs the whole session out.
         */
        post: operations["auth.refreshTokens"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/auth/sign-in": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Sign in with an email or phone and a password
         * @description Five wrong tries in 15 minutes lock the identifier for 15 minutes (429 with Retry-After). Send X-Platform (web, ios, android) and X-App-Version so the session knows its device.
         */
        post: operations["auth.signInWithPassword"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/auth/sign-in/apple": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Sign in with Apple
         * @description Send the identity token from Sign in with Apple and the nonce the client generated (raw, not hashed). Apple shares the name with the client on the first sign-in only, so send it then; it is kept for a new account only. The first sign-in joins the account that already has the Apple email (a private relay address counts), or opens a new one. Only while the social_login switch is on.
         */
        post: operations["auth.signInWithApple"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/auth/sign-in/google": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Sign in with Google
         * @description Send the ID token that Google Identity Services (web) or the Google Sign-In SDK (iOS, Android) returned for one of our client ids. The first sign-in joins the account that already has the verified Google email, or opens a new one. If the client gave Google a nonce, send the same nonce. Only while the social_login switch is on.
         */
        post: operations["auth.signInWithGoogle"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/auth/sign-out": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Sign out of this session */
        post: operations["auth.signOut"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/auth/sign-out-all": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Sign out of every device */
        post: operations["auth.signOutEverywhere"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/auth/sign-up": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Create an account
         * @description Answers 202 whether or not the email or phone is already taken, so nobody can learn who has an account. Then sign in. When the account exists, its owner is messaged instead.
         */
        post: operations["auth.create"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/catalog/brands": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The brands
         * @description Sorted by name in the response language.
         */
        get: operations["catalog.brands"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/catalog/brands/{slug}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * One brand by its address
         * @description The slug in the response language, current or old: `slug` in the answer is the current address, so a page fetched by an old one redirects there. `slugs` lists the current address of every language the brand has text in.
         */
        get: operations["catalog.brand"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/catalog/categories": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The category tree
         * @description Top-level categories with their sub-categories, by position, in the response language. A category without text in that language falls back to the default language and says so in `language`.
         */
        get: operations["catalog.categories"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/catalog/categories/{slug}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * One category by its address
         * @description The slug in the response language, current or old: `slug` in the answer is the current address, so a page fetched by an old one redirects there. `slugs` lists the current address of every language the category has text in. A top-level category lists its sub-categories; a sub-category names its parent.
         */
        get: operations["catalog.category"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/catalog/products": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Published products
         * @description Newest first, in the response language, with the main image and the names of the category, brand and pack unit. Filter by category (a top-level one includes its sub-categories), brand or species, or ask for particular products by ids; page with nextCursor. Offers, prices and search come with the storefront.
         */
        get: operations["catalog.listProducts"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/catalog/products/{slug}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * One published product by its address
         * @description The slug in the response language, current or old: `slug` in the answer is the current address, so a page fetched by an old one redirects there. `slugs` lists the current address of every language the product has text in. A product without text in the requested language falls back to the default language and says so in `language`.
         */
        get: operations["catalog.product"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/catalog/species": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The species
         * @description For filters and product pages.
         */
        get: operations["catalog.species"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/consents": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Record the banner choice of a visitor
         * @description The web app records the choice under the id it made for the device. The same id, sent as X-Visitor-Id at sign-up or sign-in, makes the choice the user’s. A changed mind is a new record.
         */
        post: operations["consents.recordForVisitor"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/features": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Which optional features are on
         * @description Clients show sign-in with Google and Apple, the SMS code option, quotes and the buyer verification step only while the switch is on. Staff flip switches under /v1/admin/features.
         */
        get: operations["features.list"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/health": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["health.check"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/invites/accept": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Join an organization with an invite code
         * @description You become a member with the role the invite carries. 422 organizations.invite_invalid for a wrong, used, withdrawn or expired code; 409 organizations.already_member when you already belong.
         */
        post: operations["join.accept"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/languages": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The platform's languages
         * @description The active languages in display order, with the default and which ones a product must be translated into before publishing. Admin screens that edit translations show one column per language.
         */
        get: operations["languages.list"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/me": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** The signed-in user */
        get: operations["me.profile"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /**
         * Change the name or the preferred language
         * @description The preferred language sets the language of messages and of the apps after sign-in.
         */
        patch: operations["me.update"];
        trace?: never;
    };
    "/v1/me/consents": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The signed-in user’s current consents
         * @description The latest choice per purpose from any device. A purpose without a record was never answered.
         */
        get: operations["consents.current"];
        put?: never;
        /**
         * Record a choice of the signed-in user
         * @description From the banner or the account settings. A changed mind is a new record.
         */
        post: operations["consents.recordForUser"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/me/erasure": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Erase the account
         * @description Cannot be undone. The email, phone, name and password go, every device is signed out and Google and Apple are unlinked; orders keep their delivery copies as long as tax law requires. An account with a password must send it.
         */
        post: operations["me.erase"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/me/password": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /**
         * Change the password
         * @description Needs the current password. Every other session is signed out.
         */
        put: operations["me.changePassword"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/offers": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The offers on a product
         * @description Ranked for the buyer: in stock first, then the lowest unit price, then the seller's rating. With regionCode, only sellers that deliver to that governorate, each with its delivery mode and fee; an unknown governorate answers 422 offers.unknown_region. Offers of paused, suspended or closed sellers never appear.
         */
        get: operations["offers.list"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/offers/best": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The best offer per product
         * @description For product lists and cards: the top-ranked offer and how many offers pass for each product, in the order asked. Same rules as the offers of one product.
         */
        get: operations["offers.best"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/organizations": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** The organizations you belong to */
        get: operations["organizations.list"];
        put?: never;
        /**
         * Create an organization
         * @description A clinic, pet shop, farm or consumer account that orders. You become its owner. Verification is a staff decision later, behind the buyer_verification switch.
         */
        post: operations["organizations.create"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/organizations/{organizationId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * One of your organizations
         * @description An organization you do not belong to answers 404.
         */
        get: operations["organizations.get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /**
         * Change the name or tax number
         * @description Owners only. Send the version you read; 409 common.version_conflict when it changed since.
         */
        patch: operations["organizations.update"];
        trace?: never;
    };
    "/v1/organizations/{organizationId}/addresses": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The delivery addresses
         * @description The default first.
         */
        get: operations["addresses.list"];
        put?: never;
        /**
         * Add a delivery address
         * @description The governorate must be one of GET /v1/regions. The first address becomes the default; isDefault moves the default here.
         */
        post: operations["addresses.add"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/organizations/{organizationId}/addresses/{addressId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** Remove a delivery address */
        delete: operations["addresses.remove"];
        options?: never;
        head?: never;
        /** Change a delivery address */
        patch: operations["addresses.update"];
        trace?: never;
    };
    "/v1/organizations/{organizationId}/cart": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The cart
         * @description The caller's open cart in the organization: lines grouped by seller (each group becomes one order), today's prices after tiers, delivery fees for the address, totals and issues: everything that would stop a checkout, with lineId or sellerId. Reading holds no stock. An empty cart when there is none yet.
         */
        get: operations["cart.get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/organizations/{organizationId}/cart/address": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /**
         * Pick the delivery address
         * @description One of the organization's addresses; delivery fees and what each seller delivers depend on its governorate. Without one, the cart uses the organization's default address. 422 checkout.unknown_address.
         */
        put: operations["cart.setAddress"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/organizations/{organizationId}/cart/confirm-prices": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Agree to changed prices
         * @description For lines whose price changed (issue checkout.price_changed), send the price the buyer saw. A line takes it only while it still is the price, so a price that changed again stays an issue. Unknown lines are ignored.
         */
        post: operations["cart.confirmPrices"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/organizations/{organizationId}/cart/items": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Add an offer to the cart
         * @description Adds the packs to the offer's line, or makes one. The line takes the offer's current price for its new quantity, after tiers, as the price the buyer agreed to. 409 offers.offer_unavailable when the offer or its seller cannot sell, 409 checkout.product_unavailable when the product is off the catalog, 422 offers.below_min_quantity under the offer's minimum, 422 checkout.cart_full past 100 lines. Stock and delivery are not refused here: they show as issues.
         */
        post: operations["cart.addItem"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/organizations/{organizationId}/cart/items/{lineId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /**
         * Change the quantity of a line
         * @description The line takes the offer's current price for the new quantity. 404 for a line that is not in the caller's open cart; the same refusals as adding.
         */
        put: operations["cart.setQuantity"];
        post?: never;
        /**
         * Remove a line
         * @description 404 for a line that is not in the caller's open cart.
         */
        delete: operations["cart.removeItem"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/organizations/{organizationId}/cart/reorder": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Put a past order back in the cart
         * @description Quick reorder: each line of a past order of the organization comes back at today's price, from the same offer while it still sells to the cart's address, else from the product's best offer now. A quantity below the offer's minimum is raised to it; a line already in the cart grows. Lines that cannot come back are listed in skipped. 404 for another organization's order.
         */
        post: operations["cart.reorder"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/organizations/{organizationId}/checkout": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Check out the cart
         * @description Places one order per seller in the cart, in one transaction: every line is checked again for the address (price, tier, seller, delivery, minimum quantity, stock), each seller's part must reach its minimum order value, the stock is held and the cart closes. Any line that fails rolls it all back with 409 checkout.cart_out_of_date, listing every affected line by lineId (or seller by sellerId) as the cart's issues do: read the cart, fix them and send the same key again. 409 checkout.cart_empty for an empty cart (also after a checkout with another key), 403 checkout.buyer_not_verified while buyer verification is on and the organization is a business not verified yet (consumers never wait), 422 checkout.unknown_address, 422 common.validation_failed with checkout.payment_method_missing or checkout.seller_not_in_cart for the payments.
         */
        post: operations["checkout.checkout"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/organizations/{organizationId}/claims": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The organization's claims
         * @description Newest first; filter by status or order, page with nextCursor.
         */
        get: operations["buyerClaims.list"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/organizations/{organizationId}/claims/{claimId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * One claim
         * @description The claim with its photos, every step and what the reader may do now. 404 for another organization's claim.
         */
        get: operations["buyerClaims.get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/organizations/{organizationId}/claims/{claimId}/dispute": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Ask staff to step in
         * @description Disputes the store's answer within 7 days of it, or takes a claim the store did not answer in its 3 days to staff; the store's team is told, and staff decide for good. 409 claims.answer_window_open while the store may still answer, claims.dispute_window_closed once the answer's 7 days passed (it stands), claims.claim_not_open once the claim is over, common.version_conflict.
         */
        post: operations["buyerClaims.dispute"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/organizations/{organizationId}/claims/{claimId}/photos/{photoId}/file-url": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * A link to one of the claim's photos
         * @description A signed link valid for 5 minutes.
         */
        get: operations["buyerClaims.photoUrl"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/organizations/{organizationId}/claims/{claimId}/withdraw": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Withdraw the claim
         * @description While the store has not answered. 409 claims.claim_not_open once it did, 409 common.version_conflict for a stale version.
         */
        post: operations["buyerClaims.withdraw"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/organizations/{organizationId}/documents": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** The verification documents */
        get: operations["documents.list"];
        put?: never;
        /**
         * Attach an uploaded document
         * @description Owners only. First POST /v1/uploads with kind verification_document and upload the file; then send its key here. 422 organizations.document_upload_missing when the upload did not finish.
         */
        post: operations["documents.attach"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/organizations/{organizationId}/documents/{documentId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /**
         * Remove a document
         * @description Owners only. Deletes the file too.
         */
        delete: operations["documents.remove"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/organizations/{organizationId}/documents/{documentId}/download-url": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * A short-lived link to the file
         * @description Documents are private: the link works for five minutes.
         */
        get: operations["documents.downloadUrl"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/organizations/{organizationId}/invites": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The open invites
         * @description Owners only. Codes are shown only when an invite is created.
         */
        get: operations["invites.list"];
        put?: never;
        /**
         * Invite someone
         * @description Owners only. Pass the code on (WhatsApp, in person); whoever signs in and sends it to POST /v1/invites/accept joins with this role. The code works once and for seven days. 422 organizations.too_many_invites past 20 open invites.
         */
        post: operations["invites.create"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/organizations/{organizationId}/invites/{inviteId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /**
         * Withdraw an invite
         * @description Owners only. The code stops working.
         */
        delete: operations["invites.revoke"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/organizations/{organizationId}/members": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The members
         * @description Members see each other by display name only, never by email or phone.
         */
        get: operations["members.list"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/organizations/{organizationId}/members/{userId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /**
         * Remove a member, or leave
         * @description Owners remove anyone; a member may remove only themselves. The only owner cannot go: 422 organizations.last_owner.
         */
        delete: operations["members.remove"];
        options?: never;
        head?: never;
        /**
         * Change a member's role
         * @description Owners only. The only owner cannot become a member: 422 organizations.last_owner. Make someone else an owner first.
         */
        patch: operations["members.changeRole"];
        trace?: never;
    };
    "/v1/organizations/{organizationId}/orders": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The organization's orders
         * @description Newest first, one order per seller of each checkout, with the totals. Filter by status; page with nextCursor.
         */
        get: operations["buyerOrders.list"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/organizations/{organizationId}/orders/{orderId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * One order
         * @description The order with its lines (product names in the response language, as they were when it was placed), the delivery address, the store's tax number and the status history. 404 for another organization's order.
         */
        get: operations["buyerOrders.get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/organizations/{organizationId}/orders/{orderId}/cancel": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Cancel an order
         * @description While the seller has not shipped it: the held stock is freed and the seller is told, with the reason if one is given. 409 orders.invalid_status_transition once it shipped or ended, 409 common.version_conflict for a stale version.
         */
        post: operations["buyerOrders.cancel"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/organizations/{organizationId}/orders/{orderId}/claims": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Claim defective or expired packs
         * @description Opens a claim on a line of a delivered order, within the claim window from the delivery (Platform's claimWindowDays), with one to five claim_photo uploads; the store's team is told and has 3 days to answer. 404 for another organization's order; 409 claims.order_not_delivered, claims.claim_window_closed, claims.claim_in_progress (another claim on the line is not over), claims.photo_already_attached; 422 common.validation_failed with claims.unknown_line, claims.quantity_too_large (more packs than delivered and not claimed already) or claims.photo_upload_missing by pointer.
         */
        post: operations["buyerClaims.open"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/organizations/{organizationId}/orders/{orderId}/invoice": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * An order's invoice
         * @description The order's invoice, the same document for the buyer, the store and staff: the store's legal and trade names, registers and address and the buyer's name, tax number and delivery address as the order copied them, the lines with the product and pack names in every language, the totals and the return rule. It carries the order's number and is dated by the delivery. 409 orders.invoice_not_available until the order is delivered, and for an order that ended without a delivery. 404 for another organization's order.
         */
        get: operations["buyerOrders.invoice"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/organizations/{organizationId}/orders/{orderId}/payment": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * An order's payment
         * @description The amount, the method and its status; for InstaPay, the seller's address to transfer to and the proofs sent. 404 for another organization's order.
         */
        get: operations["buyerPayments.get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/organizations/{organizationId}/orders/{orderId}/payment/proofs": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Send the proof of an InstaPay transfer
         * @description The transfer's reference, a screenshot or PDF of it (a payment_proof upload), or both; the seller (or staff, for the platform's own store) checks it and confirms the payment. Up to 5 proofs per payment, also after the order ended, so a transfer made anyway is owed back. 409 payments.proof_not_expected for cash on delivery or a payment confirmed already, 422 payments.proof_empty, payments.proof_upload_missing or payments.too_many_proofs, 409 payments.proof_already_attached.
         */
        post: operations["buyerPayments.submitProof"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/organizations/{organizationId}/orders/{orderId}/payment/proofs/{proofId}/file-url": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * A short-lived link to a proof's file
         * @description Proof files are private: the link works for five minutes.
         */
        get: operations["buyerPayments.proofFile"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/organizations/{organizationId}/payments": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The organization's payments
         * @description One per order, newest first; filter by status or method, page with nextCursor.
         */
        get: operations["buyerPayments.list"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/organizations/{organizationId}/quote-requests": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The organization's requests for quote
         * @description Newest first, each with its items and every store's quote. Filter by status; page with nextCursor.
         */
        get: operations["buyerQuotes.list"];
        put?: never;
        /**
         * Ask stores for a price
         * @description Asks up to 5 stores for a price on up to 20 products for one of the organization's addresses; each store gets a quote to answer within 7 days and is told. 403 platform.feature_disabled while quotes are switched off, 403 quotes.buyer_not_verified while buyer verification is on and the organization is a business not verified yet (consumers never wait), 422 common.validation_failed listing every problem by pointer: quotes.duplicate_item, quotes.duplicate_seller, quotes.unknown_address, quotes.unknown_product (not a published product), quotes.seller_not_available (no offer on the products delivering to the address).
         */
        post: operations["buyerQuotes.create"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/organizations/{organizationId}/quote-requests/{requestId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * One request for quote
         * @description The request with its items (product names in the response language) and every store's quote with its lines and totals; each quote lists the reader's nextActions. 404 for another organization's request.
         */
        get: operations["buyerQuotes.get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/organizations/{organizationId}/quote-requests/{requestId}/cancel": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Close a request
         * @description Cancels every quote still waiting (each store is told) and closes the request. 409 quotes.request_not_open once it is closed, 409 common.version_conflict for a stale version.
         */
        post: operations["buyerQuotes.cancel"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/organizations/{organizationId}/quotes/{quoteId}/accept": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Accept a quote
         * @description Turns a submitted quote into an order in one transaction, as checkout does: each line's offer is checked again for the request's governorate, the order is placed at the quoted prices (or the offer's own price for that many packs when it has dropped below the quote) with the quoted delivery fee, the stock is held and the payment opened. The request's other quotes still waiting are cancelled unless closeOtherQuotes is false. 409 quotes.quote_out_of_date lists every line that changed by itemId (offers.offer_unavailable, offers.not_delivered_here, offers.only_available, quotes.product_unavailable); 409 quotes.quote_expired, quotes.quote_not_open, quotes.address_changed (the address was removed or moved to another governorate), common.version_conflict; 422 quotes.payment_method_unavailable; 403 as for asking.
         */
        post: operations["buyerQuotes.accept"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/organizations/{organizationId}/quotes/{quoteId}/reject": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Turn a quote down
         * @description The store is told, with the reason if one is given; the request closes once no quote waits. 409 quotes.quote_not_open unless the quote is submitted, 409 common.version_conflict for a stale version.
         */
        post: operations["buyerQuotes.reject"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/organizations/{organizationId}/verification": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Where verification stands
         * @description The status and every step so far, with the reason for a rejection.
         */
        get: operations["verification.get"];
        put?: never;
        /**
         * Ask for verification
         * @description Owners only, while the buyer_verification switch is on (403 platform.feature_disabled otherwise). Attach at least one document first (422 organizations.verification_needs_documents). Consumers are not verified (422 organizations.consumer_not_verifiable). 409 organizations.verification_not_submittable while a request is pending or once verified; a rejected buyer may ask again.
         */
        post: operations["verification.submit"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/product-views": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Count a view of a product page
         * @description Send once per product page shown, without a token or cookies. Counts one view of the product on the Cairo day; nothing about the visitor is kept, so it needs no consent. Known bots are dropped with the same answer. Views reach the reports within five minutes.
         */
        post: operations["productViews.record"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/regions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Egypt's governorates
         * @description The active governorates with their name in the response language, sorted by name. Addresses and seller delivery areas use the codes.
         */
        get: operations["regions.list"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/search": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Search and browse products
         * @description Published products that match the words, in Arabic or English, with spelling variants, stop words and synonyms handled, or a whole barcode; narrowed by category (with its sub-categories), brand, manufacturer, species, availability and price. Each product carries the number of offers that pass for the governorate, the lowest price among them and whether any has stock, plus the counts behind the filters. Text comes in the response language with the usual fallback. An unknown governorate answers 422 search.unknown_region.
         */
        get: operations["search.find"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/seller-invites/accept": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Join a seller's team with an invite code
         * @description You join with the role the invite carries. 422 sellers.invite_invalid for a wrong, used, withdrawn or expired code; 409 sellers.already_member when you already belong.
         */
        post: operations["sellerJoin.accept"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/sellers": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** The sellers you are on the team of */
        get: operations["sellers.list"];
        put?: never;
        /**
         * Apply to sell
         * @description Registers your business as a seller, pending staff approval; you become the owner of its team. Add the governorates you deliver to meanwhile. Offers can be listed once staff approve the seller.
         */
        post: operations["sellers.create"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/sellers/{sellerId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * One of your sellers
         * @description A seller you are not on the team of answers 404.
         */
        get: operations["sellers.get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /**
         * Change the profile
         * @description Owners only. Send the version you read; 409 common.version_conflict when it changed since. A closed seller cannot be changed (409 sellers.seller_closed).
         */
        patch: operations["sellers.update"];
        trace?: never;
    };
    "/v1/sellers/{sellerId}/claims": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The store's claims
         * @description Newest first; filter by status, page with nextCursor.
         */
        get: operations["sellerClaims.list"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/sellers/{sellerId}/claims/{claimId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * One claim
         * @description The claim with its photos, every step and what the reader may do now. 404 for another store's claim.
         */
        get: operations["sellerClaims.get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/sellers/{sellerId}/claims/{claimId}/photos/{photoId}/file-url": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * A link to one of the claim's photos
         * @description A signed link valid for 5 minutes.
         */
        get: operations["sellerClaims.photoUrl"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/sellers/{sellerId}/claims/{claimId}/resolve": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Answer the claim
         * @description Refund (pounds, at most the packs claimed at the price paid), replace, or reject with the reason; the buyer is told and has 7 days to dispute the answer, after which it stands. The store may answer again while the claim is not over, also after a dispute. 422 common.validation_failed with claims.invalid_amount or claims.refund_too_large on /refundAmount; 409 claims.claim_not_open once the claim is over, common.version_conflict.
         */
        post: operations["sellerClaims.resolve"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/sellers/{sellerId}/commission": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Your store's commission terms
         * @description The agreements and promo periods of a store you are on the team of, latest first, and the percent in effect now for a product with no category agreement. Staff set them; ask them about a change.
         */
        get: operations["sellerCommission.view"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/sellers/{sellerId}/delivery-zones": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /**
         * Set the governorates you deliver to
         * @description Owners only. The whole list at once, with how you ship to each and the fee the buyer pays; buyers in a governorate you leave out do not see your offers. 422 sellers.duplicate_delivery_zone for a governorate listed twice, sellers.unknown_region for an unknown code.
         */
        put: operations["sellers.replaceDeliveryZones"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/sellers/{sellerId}/invites": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The open invites
         * @description Owners only. Codes are shown only when an invite is created.
         */
        get: operations["sellerInvites.list"];
        put?: never;
        /**
         * Invite someone to the team
         * @description Owners only. Pass the code on (WhatsApp, in person); whoever signs in and sends it to POST /v1/seller-invites/accept joins with this role. The code works once and for seven days. 422 sellers.too_many_invites past 20 open invites.
         */
        post: operations["sellerInvites.create"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/sellers/{sellerId}/invites/{inviteId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /**
         * Withdraw an invite
         * @description Owners only. The code stops working.
         */
        delete: operations["sellerInvites.revoke"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/sellers/{sellerId}/members": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The team
         * @description Team members see each other by display name only, never by email or phone.
         */
        get: operations["sellerMembers.list"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/sellers/{sellerId}/members/{userId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /**
         * Remove a team member
         * @description Owners remove anyone; a member may remove only themselves (leave). The only owner cannot leave: 422 sellers.last_owner.
         */
        delete: operations["sellerMembers.remove"];
        options?: never;
        head?: never;
        /**
         * Change a team member's role
         * @description Owners only. The only owner cannot become a member: 422 sellers.last_owner. Make someone else an owner first.
         */
        patch: operations["sellerMembers.changeRole"];
        trace?: never;
    };
    "/v1/sellers/{sellerId}/offers": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The seller's offers
         * @description Newest first; filter by status or product. Page with cursor.
         */
        get: operations["sellerOffers.list"];
        put?: never;
        /**
         * List a product
         * @description A new offer on a published product, active at once; one live offer per product and seller (409 offers.offer_already_exists). Only an active seller may list (409 offers.seller_not_active). Tiers must each cost less per unit than the offer price and than every smaller tier.
         */
        post: operations["sellerOffers.create"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/sellers/{sellerId}/offers/{offerId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * One offer
         * @description Another seller's offer answers 404.
         */
        get: operations["sellerOffers.get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /**
         * Change an offer
         * @description Price, tiers, minimum quantity, lead time, expiry window, note or the low-stock threshold. Send the version you read; 409 common.version_conflict when it changed since. A withdrawn offer cannot be changed (409 offers.offer_withdrawn). The stock count has its own call.
         */
        patch: operations["sellerOffers.update"];
        trace?: never;
    };
    "/v1/sellers/{sellerId}/offers/{offerId}/pause": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Pause an offer
         * @description Buyers stop seeing it until it is resumed. Only an active offer (409 offers.invalid_status_change).
         */
        post: operations["sellerOffers.pause"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/sellers/{sellerId}/offers/{offerId}/resume": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Resume a paused offer */
        post: operations["sellerOffers.resume"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/sellers/{sellerId}/offers/{offerId}/stock": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /**
         * Count the stock
         * @description Sets the packs on hand to what you counted, as long as the count still is what you saw (seen); otherwise 409 offers.stock_changed tells the current count. The count cannot go below what buyers hold (422 offers.stock_below_reserved). Counts never conflict with price edits: no version is checked.
         */
        put: operations["sellerOffers.setStock"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/sellers/{sellerId}/offers/{offerId}/withdraw": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Withdraw an offer
         * @description Ends the offer for good; list the product again with a new offer when needed.
         */
        post: operations["sellerOffers.withdraw"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/sellers/{sellerId}/offers/export": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Export the seller's offers as a CSV file
         * @description Every offer that is not withdrawn (or those in one status), in the columns the import takes, with a UTF-8 byte order mark so Excel reads Arabic: the offer and product ids, the barcode and the product name in the response language, status, prices and tiers ("10: 110.50; 50: 100.00"), minimum quantity, lead time, expiry window, note, the count on hand written as both on_hand and stock_seen, and the low-stock threshold. Count the shelf into on_hand, leave stock_seen as exported, and import the file back. template gives the header line alone.
         */
        get: operations["sellerOffers.exportCsv"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/sellers/{sellerId}/offers/import": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Import offers from a CSV file
         * @description The file is a CSV the browser uploaded with POST /v1/uploads (kind offer_import): UTF-8, a header line, one row per offer, the columns an export writes. A row with offer_id changes that offer; a row without names its product by product_id, barcode or product_name (the exact name in any language) and creates the offer, or changes the live offer the seller already has on that product. A cell left empty keeps what the offer has; a count in on_hand is written only while stock_seen still is the count on the shelf (the export fills both); status moves the offer with pause, resume or withdraw. Every row runs through the same rules as the editor, in one transaction. Any row with an error rolls the whole run back and 422 offers.import_invalid lists each error in errors, with a pointer such as /rows/7/unit_price (rows as a spreadsheet numbers them, the header being row 1). Mode validate runs the same check and never writes.
         */
        post: operations["sellerOffers.importCsv"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/sellers/{sellerId}/orders": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The store's orders
         * @description Newest first, with the totals, the commission the platform keeps and the late flag of each. Filter by status or by late orders; page with nextCursor.
         */
        get: operations["sellerOrders.list"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/sellers/{sellerId}/orders/{orderId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * One order
         * @description The order with its lines (product names in the response language, the commission percent, amount and source on each), the delivery address, the buyer's tax number, the status history, the shipment and the steps the team may take now. 404 for another store's order.
         */
        get: operations["sellerOrders.get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/sellers/{sellerId}/orders/{orderId}/accept": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Accept a new order
         * @description The buyer is told; the stock stays held for it. 409 orders.invalid_status_transition when the order is not in the status this step starts from, 409 common.version_conflict for a stale version.
         */
        post: operations["sellerOrders.accept"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/sellers/{sellerId}/orders/{orderId}/cancel": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Cancel an accepted order
         * @description Before it ships, with a reason the buyer reads (a new order is rejected instead); the held stock is freed. 409 orders.invalid_status_transition when the order is not in the status this step starts from, 409 common.version_conflict for a stale version.
         */
        post: operations["sellerOrders.cancel"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/sellers/{sellerId}/orders/{orderId}/deliver": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Mark a shipped order delivered
         * @description The claim window starts; the order closes when it ends. 409 orders.invalid_status_transition when the order is not in the status this step starts from, 409 common.version_conflict for a stale version.
         */
        post: operations["sellerOrders.deliver"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/sellers/{sellerId}/orders/{orderId}/fail-delivery": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Mark a shipped order not delivered
         * @description With a reason; the packs come back into the stock count. 409 orders.invalid_status_transition when the order is not in the status this step starts from, 409 common.version_conflict for a stale version.
         */
        post: operations["sellerOrders.failDelivery"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/sellers/{sellerId}/orders/{orderId}/invoice": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * An order's invoice
         * @description The order's invoice, the same document for the buyer, the store and staff: the store's legal and trade names, registers and address and the buyer's name, tax number and delivery address as the order copied them, the lines with the product and pack names in every language, the totals and the return rule. It carries the order's number and is dated by the delivery. 409 orders.invoice_not_available until the order is delivered, and for an order that ended without a delivery. 404 for another store's order.
         */
        get: operations["sellerOrders.invoice"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/sellers/{sellerId}/orders/{orderId}/payment": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * An order's payment
         * @description The amount, the method, its status, the buyer's proofs and the steps the team may take now. 404 for another store's order.
         */
        get: operations["sellerPayments.get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/sellers/{sellerId}/orders/{orderId}/payment/confirm": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Confirm that the money is in
         * @description For an InstaPay transfer the store received: the proofs waiting are accepted and the order can ship. After the order ended, a transfer that came anyway becomes owed back. Cash on delivery is confirmed by marking the order delivered (409 payments.cod_confirmed_by_delivery). 409 payments.invalid_status_transition when the payment is not in a status this step starts from, 409 common.version_conflict for a stale version.
         */
        post: operations["sellerPayments.confirm"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/sellers/{sellerId}/orders/{orderId}/payment/proofs/{proofId}/file-url": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * A short-lived link to a proof's file
         * @description Proof files are private: the link works for five minutes.
         */
        get: operations["sellerPayments.proofFile"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/sellers/{sellerId}/orders/{orderId}/payment/proofs/{proofId}/reject": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Reject a proof
         * @description The proof does not show the money: the buyer reads the reason and can send another. 409 payments.proof_not_open once the proof was reviewed.
         */
        post: operations["sellerPayments.rejectProof"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/sellers/{sellerId}/orders/{orderId}/payment/refund": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Record a refund
         * @description The money owed back for an order that ended after it was paid went back to the buyer, with the transfer's reference if there is one. 409 payments.invalid_status_transition when the payment is not in a status this step starts from, 409 common.version_conflict for a stale version.
         */
        post: operations["sellerPayments.refund"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/sellers/{sellerId}/orders/{orderId}/reject": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Reject a new order
         * @description With a reason the buyer reads; the held stock is freed. 409 orders.invalid_status_transition when the order is not in the status this step starts from, 409 common.version_conflict for a stale version.
         */
        post: operations["sellerOrders.reject"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/sellers/{sellerId}/orders/{orderId}/ship": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Mark an accepted order shipped
         * @description With the courier and its tracking number when a courier carries it; the held packs leave the stock count. 409 orders.invalid_status_transition when the order is not in the status this step starts from, 409 common.version_conflict for a stale version.
         */
        post: operations["sellerOrders.ship"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/sellers/{sellerId}/payment-methods": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * How buyers pay the store
         * @description Cash on delivery always; InstaPay while the store has an address buyers transfer to.
         */
        get: operations["sellerPayments.methods"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/sellers/{sellerId}/payment-methods/instapay": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /**
         * Set the store's InstaPay address
         * @description Owners only. The InstaPay payment address (name@instapay) or the mobile number registered with InstaPay; null turns InstaPay off, so checkout offers cash on delivery only. Orders placed before keep the address they were placed with. 422 payments.invalid_instapay_address, 409 common.version_conflict for a stale version.
         */
        put: operations["sellerPayments.setInstapay"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/sellers/{sellerId}/payments": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The store's payments
         * @description One per order, newest first; filter by status, method or a proof waiting for review, page with nextCursor.
         */
        get: operations["sellerPayments.list"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/sellers/{sellerId}/product-requests": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * List the seller's product requests
         * @description Newest first; filter by status. Page with nextCursor.
         */
        get: operations["sellerProductRequests.list"];
        put?: never;
        /**
         * Ask for a product the catalog does not have
         * @description Any member of the seller's team (404 for anyone else). Describe the product as printed on the pack; the language of the text is detected and kept. Photos are product_image uploads sent by key (422 catalog.request_image_upload_missing when nothing was uploaded under one). Staff answer by approving the request, naming the product it became, or rejecting it with a reason. Publishes catalog.ProductRequestSubmitted.
         */
        post: operations["sellerProductRequests.submit"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/sellers/{sellerId}/product-requests/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** One product request of the seller */
        get: operations["sellerProductRequests.get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/sellers/{sellerId}/product-requests/{id}/withdraw": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Take an open request back
         * @description Send the version you read (409 common.version_conflict when it changed since). 409 catalog.request_not_open once staff decided.
         */
        post: operations["sellerProductRequests.withdraw"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/sellers/{sellerId}/quotes": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The store's quotes
         * @description Newest first, one per request that asked the store, with the request's items and the buyer's note. Filter by status; page with nextCursor.
         */
        get: operations["sellerQuotes.list"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/sellers/{sellerId}/quotes/{quoteId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * One quote
         * @description The quote with the request's items and, for each, the store's offer that can price it (the most it may quote for those packs, what is available) and the store's delivery fee to the governorate. 404 for another store's quote.
         */
        get: operations["sellerQuotes.get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/sellers/{sellerId}/quotes/{quoteId}/decline": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Decline to quote
         * @description Before the store answered: the buyer is told, with the reason if one is given. 409 quotes.quote_not_open once answered or closed, 409 common.version_conflict for a stale version.
         */
        post: operations["sellerQuotes.decline"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/sellers/{sellerId}/quotes/{quoteId}/submit": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Answer with prices
         * @description Prices the items the store sells on its own offers, with a delivery fee and a time the prices hold; the buyer is told. While the buyer has not decided, submitting again replaces the prices (a new revision). 422 common.validation_failed listing every problem by pointer: quotes.unknown_item, quotes.duplicate_item, quotes.invalid_offer (not the store's live offer on the item's product delivering to the request's governorate), quotes.price_above_list (above the offer's own price for those packs), quotes.invalid_amount, quotes.invalid_validity; 409 quotes.answer_window_closed after the request's answerBy, quotes.quote_expired, quotes.quote_not_open, common.version_conflict; 403 platform.feature_disabled while quotes are switched off.
         */
        post: operations["sellerQuotes.submit"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/sellers/{sellerId}/quotes/{quoteId}/withdraw": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Withdraw a quote
         * @description Takes back prices the buyer has not accepted yet; the buyer is told. 409 quotes.quote_not_open unless the quote is submitted, 409 common.version_conflict for a stale version.
         */
        post: operations["sellerQuotes.withdraw"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/sellers/{sellerId}/reports/products": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Your store's best-selling products
         * @description The products that sold the most in the period by GMV, with the orders and packs; a product merged into another counts under the one it went into. Named in the response language, else the platform's default, else any.
         */
        get: operations["sellerReports.products"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/sellers/{sellerId}/reports/sales": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Your store's sales by day
         * @description Per Cairo day of the period (the last 30 days by default, at most 366): the orders placed and their lines (GMV, without delivery fees, whatever became of the orders), and the orders closed (delivered and past the claim window) with their lines (net sales) and the commission stored on them; totals with the average order value. Analytics builds these from the order events within a minute or so; 422 analytics.invalid_period for a period that starts after it ends or is too long.
         */
        get: operations["sellerReports.sales"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/sellers/{sellerId}/statement-adjustments": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Your store's statement adjustments
         * @description Claim refunds whose commission comes back to you, corrections staff set and credit carried between statements, newest first; waiting=true for those your next statement will take.
         */
        get: operations["sellerStatements.adjustmentList"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/sellers/{sellerId}/statements": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Your store's monthly statements
         * @description Newest first, without their lines. Filter by month (yyyy-mm), status and whether they are overdue; page with nextCursor.
         */
        get: operations["sellerStatements.list"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/sellers/{sellerId}/statements/{statementId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * One of your statements with its lines
         * @description Every order line it bills: the price charged, the line total, the commission percent and amount, and what set the percent; the claim credits, corrections and carried credit it took; the payments recorded. 404 for another store's statement.
         */
        get: operations["sellerStatements.get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/sellers/{sellerId}/status-changes": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The history of your status
         * @description Every approval, suspension, reinstatement and closure, with the reasons staff gave.
         */
        get: operations["sellers.statusChanges"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/uploads": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Start a file upload
         * @description Answers a signed POST policy, valid 15 minutes. Upload the file by POSTing a multipart form to url with every field, then the file as the field named file. Then send key to the route that attaches the file, such as adding a verification document. Storage rejects files over maxBytes or of another type.
         */
        post: operations["uploads.start"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
}
export type webhooks = Record<string, never>;
export interface components {
    schemas: {
        AcceptedQuote: {
            deliveryFee: components["schemas"]["Money"];
            /** @description Where to transfer an InstaPay order; null for cash on delivery. */
            instapayAddress: string | null;
            lineCount: number;
            linesTotal: components["schemas"]["Money"];
            /** Format: uuid */
            orderId: string;
            orderNumber: string;
            /** Format: uuid */
            paymentId: string;
            /** @enum {string} */
            paymentMethod: "cod" | "instapay";
            /** Format: uuid */
            quoteId: string;
            /** Format: uuid */
            requestId: string;
            /** Format: uuid */
            sellerId: string;
            sellerName: string;
            totalDue: components["schemas"]["Money"];
        };
        Address: {
            addressLine: string;
            city: string;
            contactName: string;
            /** Format: date-time */
            createdAt: string;
            /** Format: uuid */
            id: string;
            isDefault: boolean;
            label: string | null;
            /** @description E.164. */
            phone: string;
            regionCode: string;
        };
        AdminOrganization: {
            addresses: components["schemas"]["Address"][];
            blockedReason: string | null;
            /** @enum {string} */
            buyerType: "clinic" | "pet_shop" | "farm" | "consumer";
            /** Format: date-time */
            createdAt: string;
            /** @description Verification documents attached. */
            documentCount: number;
            /** Format: uuid */
            id: string;
            members: {
                /** @description Whether the account may sign in; GET /v1/admin/users/{userId} tells more. */
                accountStatus: ("active" | "suspended") | null;
                /** Format: date-time */
                joinedAt: string;
                name: string | null;
                /** @enum {string} */
                role: "owner" | "member";
                /** Format: uuid */
                userId: string;
            }[];
            name: string;
            /** @enum {string} */
            status: "active" | "blocked";
            /** @description Every block and unblock, oldest first. */
            statusChanges: {
                /** Format: date-time */
                at: string;
                /**
                 * Format: uuid
                 * @description The staff member; names from GET /v1/admin/users.
                 */
                changedBy: string;
                /** @enum {string} */
                fromStatus: "active" | "blocked";
                reason: string | null;
                /** @enum {string} */
                toStatus: "active" | "blocked";
            }[];
            taxNumber: string | null;
            /** @description Oldest first. */
            verificationChanges: {
                /** Format: date-time */
                at: string;
                /** @enum {string} */
                fromStatus: "unverified" | "pending" | "verified" | "rejected";
                /** @description Staff's reason for a rejection. */
                reason: string | null;
                /**
                 * @description The buyer asked, or staff decided.
                 * @enum {string}
                 */
                source: "buyer" | "staff";
                /** @enum {string} */
                toStatus: "unverified" | "pending" | "verified" | "rejected";
            }[];
            /** @enum {string} */
            verificationStatus: "unverified" | "pending" | "verified" | "rejected";
            version: number;
        };
        AdminOrganizationPage: {
            /** @description Pass as cursor for the next page. */
            nextCursor: string | null;
            organizations: components["schemas"]["AdminOrganizationSummary"][];
        };
        AdminOrganizationSummary: {
            /** @enum {string} */
            buyerType: "clinic" | "pet_shop" | "farm" | "consumer";
            /** Format: date-time */
            createdAt: string;
            /** Format: uuid */
            id: string;
            memberCount: number;
            name: string;
            /** @enum {string} */
            status: "active" | "blocked";
            taxNumber: string | null;
            /** @enum {string} */
            verificationStatus: "unverified" | "pending" | "verified" | "rejected";
        };
        /** @description An account as staff see it: never its email or phone number. */
        AdminUser: {
            /** Format: uuid */
            id: string;
            /** @description When any of their sessions was last used. */
            lastSeenAt: string | null;
            /** @description The display name; null when they set none or were erased. */
            name: string | null;
            staffRole: ("ops" | "admin") | null;
            /**
             * @description A suspended account cannot sign in or refresh its sessions; erased is the person's own step.
             * @enum {string}
             */
            status: "active" | "suspended" | "erased";
            /** @description Every suspension and reinstatement, oldest first. */
            statusChanges: {
                /** Format: date-time */
                at: string;
                /**
                 * Format: uuid
                 * @description The staff member; names from GET /v1/admin/users.
                 */
                changedBy: string;
                /** @enum {string} */
                fromStatus: "active" | "suspended";
                reason: string | null;
                /** @enum {string} */
                toStatus: "active" | "suspended";
            }[];
            version: number;
        };
        AnalyticsReplay: {
            /** @description Failed events given a fresh set of tries. */
            replayed: number;
        };
        AnalyticsStatus: {
            /** @description The latest run of each nightly check. */
            checks: {
                checked: number;
                /** @enum {string} */
                checkKind: "placed_orders" | "closed_orders" | "statements";
                gaps: {
                    /** @description What Orders or Commission says. */
                    expected: string;
                    field: string;
                    /** @description What Analytics' facts say. */
                    found: string;
                    /** Format: uuid */
                    sellerId: string;
                    /** Format: uuid */
                    statementId?: string;
                }[];
                period: string;
                /** Format: date-time */
                ranAt: string;
            }[];
            /** @description Events that failed every try and wait for a replay. */
            failed: number;
            failures: {
                attempts: number;
                /** Format: uuid */
                eventId: string;
                eventType: string;
                lastError: string | null;
                /** Format: date-time */
                occurredAt: string;
            }[];
            oldestWaitingAt: string | null;
            /** @description PostHog's server events (user_registered, checkout_completed, …). */
            serverEvents: {
                /** @description False while no sink is configured. */
                enabled: boolean;
                /** @description Server events PostHog refused in the last 30 days. */
                failed: number;
                oldestPendingAt: string | null;
                /** @description Server events waiting to be sent. */
                pending: number;
            };
            /** @description Events stored and not projected yet. */
            waiting: number;
        };
        AuditEntry: {
            /** @description <entity>.<verb>, such as settings.updated. */
            action: string;
            /** @description Who made the change; null when the system did. Names come from GET /v1/admin/users. */
            actorId: string | null;
            after: {
                [key: string]: unknown;
            } | null;
            /** @description The changed fields before the change; never personal values. */
            before: {
                [key: string]: unknown;
            } | null;
            changedFields: string[];
            entityId: string;
            /** @description <module>.<entity>, such as platform.settings. */
            entityType: string;
            /** Format: uuid */
            id: string;
            /** Format: date-time */
            occurredAt: string;
            requestId: string | null;
        };
        BestOffer: {
            /** @description The top-ranked offer, or null when none passes. */
            best: {
                inStock: boolean;
                /** Format: uuid */
                offerId: string;
                /** Format: uuid */
                sellerId: string;
                sellerName: string;
                unitPrice: components["schemas"]["Money"];
            } | null;
            /** @description How many offers pass for the product. */
            offerCount: number;
            /** Format: uuid */
            productId: string;
        };
        Brand: {
            /** Format: uuid */
            id: string;
            /** @description The language of the text: the one asked for unless it fell back. */
            language: string;
            name: string;
            slug: string;
        };
        BrandDetails: {
            description: string | null;
            /** Format: uuid */
            id: string;
            /** @description The language of the text: the one asked for unless it fell back. */
            language: string;
            name: string;
            slug: string;
            /** @description The current address in every language the brand has text in, for hreflang alternates. */
            slugs: {
                [key: string]: string;
            };
        };
        Cart: {
            /** @description Where the cart delivers: the address picked for it, else the organization's default address. */
            addressId: string | null;
            /** @description Lines and no issues. */
            canCheckOut: boolean;
            deliveryTotal: components["schemas"]["Money"] | null;
            /** @description One per seller, each becoming one order at checkout. */
            groups: components["schemas"]["CartGroup"][];
            /** @description Null until the cart is first used. */
            id: string | null;
            /** @description Everything that would stop a checkout, in the shape of the errors of 409 checkout.cart_out_of_date: lineId or sellerId name what each is about. */
            issues: components["schemas"]["ProblemError"][];
            itemsTotal: components["schemas"]["Money"];
            lineCount: number;
            /** @description The address's governorate. */
            regionCode: string | null;
            total: components["schemas"]["Money"] | null;
            updatedAt: string | null;
        };
        CartDelivery: {
            /** @description Zero for free delivery. */
            fee: components["schemas"]["Money"];
            /**
             * @description By courier, or by the seller itself.
             * @enum {string}
             */
            mode: "courier" | "self";
        };
        CartGroup: {
            /** @description How the seller delivers to the cart's address; null without an address or when it does not deliver there. */
            delivery: components["schemas"]["CartDelivery"] | null;
            lines: components["schemas"]["CartLine"][];
            /** @description The methods the seller takes: cash on delivery always, InstaPay once the seller has an InstaPay address. */
            paymentMethods: ("cod" | "instapay")[];
            seller: components["schemas"]["CartSeller"];
            /** @description The orderable lines. */
            subtotal: components["schemas"]["Money"];
            /** @description subtotal + the delivery fee; null while the delivery is unknown. */
            total: components["schemas"]["Money"] | null;
        };
        CartLine: {
            /** @description Packs the seller has that nobody holds. */
            available: number;
            /** @description The price of one pack the buyer last saw and agreed to. When it differs from unitPrice, issues hold checkout.price_changed for the line. */
            confirmedUnitPrice: components["schemas"]["Money"];
            /** Format: uuid */
            id: string;
            lineTotal: components["schemas"]["Money"];
            /** @description The offer's own price before tiers; null when the offer is no longer sold. */
            listUnitPrice: components["schemas"]["Money"] | null;
            minOrderQuantity: number | null;
            /** Format: uuid */
            offerId: string;
            /** @description False when the offer or the product is no longer sold: the line counts in no total and must be removed. */
            orderable: boolean;
            /** @description Null only when the catalog no longer knows the product. */
            product: components["schemas"]["CartProduct"] | null;
            /** Format: uuid */
            productId: string;
            quantity: number;
            /** @description The price tier that sets unitPrice; null for the offer's own price. */
            tierMinQuantity: number | null;
            /** @description What one pack costs now for this quantity, after price tiers: what checkout charges once the price is confirmed. The confirmed price when the offer is no longer sold. */
            unitPrice: components["schemas"]["Money"];
        };
        CartProduct: {
            /** Format: uuid */
            id: string;
            /** @description The main picture. */
            imageUrl: string | null;
            /** @description The language name and slug are in. */
            language: string;
            /** @description In the response language or the nearest one. */
            name: string;
            packQuantity: number | null;
            /** @description A pack unit code, such as ml. */
            packUnit: string | null;
            slug: string;
        };
        CartReorder: {
            added: components["schemas"]["CartReorderLine"][];
            cart: components["schemas"]["Cart"];
            /** @description Lines of the past order that did not come back, with productId and offerId: checkout.product_unavailable or checkout.cart_full. */
            skipped: components["schemas"]["ProblemError"][];
        };
        CartReorderLine: {
            /** Format: uuid */
            lineId: string;
            /** Format: uuid */
            offerId: string;
            /** Format: uuid */
            productId: string;
            quantity: number;
            /** @description The past order's offer, when the line now comes from the product's best offer. */
            replacedOfferId: string | null;
        };
        CartSeller: {
            /** Format: uuid */
            id: string;
            /** @description Zero when the seller has no minimum. */
            minOrderValue: components["schemas"]["Money"];
            name: string | null;
        };
        /** @description What the import did, or with mode validate, what it would do. */
        CatalogImportResult: {
            created: number;
            /** @description Pictures named by address in the images column, left for the worker to fetch; see GET /v1/admin/catalog/image-fetches. */
            imagesQueued: number;
            /** @enum {string} */
            mode: "apply" | "validate";
            published: number;
            /** @description Rows in the file, blank ones left out. */
            rows: number;
            /** @description Rows that matched an entry and changed nothing. */
            unchanged: number;
            unpublished: number;
            updated: number;
            /** @description Rows that went through but deserve a look, such as a new product whose name is close to an existing one (catalog.possible_duplicate, naming it). */
            warnings: components["schemas"]["ProblemError"][];
        };
        CatalogProduct: {
            barcode: string | null;
            brandId: string | null;
            /** Format: uuid */
            categoryId: string;
            /** Format: date-time */
            createdAt: string;
            deletedAt: string | null;
            /** @enum {string} */
            dispensingClass: "otc" | "prescription" | "controlled";
            /** Format: uuid */
            id: string;
            /** @description By position; the first is the main image. */
            images: components["schemas"]["ProductImage"][];
            /** @description In pack order. */
            ingredients: components["schemas"]["ProductIngredient"][];
            manufacturerId: string | null;
            /** @description For a deleted product: the product it was merged into, which now answers at its addresses. */
            mergedIntoId: string | null;
            /** @description The languages required for publishing that the product has no text in. */
            missingLanguages: string[];
            packQuantity: number | null;
            packUnitCode: string | null;
            publishedAt: string | null;
            /** @description JSON pointers of what publishing still needs, such as /translations/en/description; empty when it can go live. */
            publishGaps: string[];
            speciesCodes: string[];
            /** @enum {string} */
            status: "draft" | "published";
            /** @enum {string} */
            storageClass: "ambient" | "chilled" | "frozen";
            taxCategory: string;
            translations: {
                [key: string]: components["schemas"]["ProductTranslation"];
            };
            /** Format: date-time */
            updatedAt: string;
            /** @description The staff user who last changed it. */
            updatedBy: string | null;
            version: number;
        };
        CatalogTerm: {
            code: string | null;
            /** Format: date-time */
            createdAt: string;
            deletedAt: string | null;
            /** Format: uuid */
            id: string;
            /** @enum {string} */
            kind: "categories" | "brands" | "manufacturers" | "species" | "active-ingredients" | "pack-units";
            level: number | null;
            /** @description The languages required for publishing that the term has no text in. */
            missingLanguages: string[];
            parentId: string | null;
            position: number | null;
            translations: {
                [key: string]: components["schemas"]["CatalogTermTranslation"];
            };
            /** Format: date-time */
            updatedAt: string;
            /** @description The staff user who last changed it. */
            updatedBy: string | null;
            version: number;
        };
        CatalogTermTranslation: {
            description: string | null;
            name: string;
            /** @description The current address in this language. */
            slug: string | null;
        };
        CatalogTermTranslationInput: {
            /** @description Categories only. Null clears it. */
            description?: string | null;
            name: string;
            /** @description The address in this language: lowercase words joined by hyphens, Arabic words for Arabic. Made from the name when left out of a new translation; kept when left out of an existing one. */
            slug?: string;
        };
        Category: {
            /** @description By position. */
            children: components["schemas"]["CategoryChild"][];
            description: string | null;
            /** Format: uuid */
            id: string;
            /** @description The language of the text: the one asked for unless it fell back. */
            language: string;
            name: string;
            position: number;
            /** @description The address in `language`. */
            slug: string;
        };
        CategoryChild: {
            description: string | null;
            /** Format: uuid */
            id: string;
            /** @description The language of the text: the one asked for unless it fell back. */
            language: string;
            name: string;
            position: number;
            /** @description The address in `language`. */
            slug: string;
        };
        CategoryDetails: {
            /** @description By position; none for a sub-category. */
            children: components["schemas"]["CategoryChild"][];
            description: string | null;
            /** Format: uuid */
            id: string;
            /** @description The language of the text: the one asked for unless it fell back. */
            language: string;
            name: string;
            /** @description The top-level category of a sub-category. */
            parent: {
                /** Format: uuid */
                id: string;
                name: string;
                slug: string;
            } | null;
            position: number;
            /** @description The address in `language`. */
            slug: string;
            /** @description The current address in every language the category has text in, for hreflang alternates. */
            slugs: {
                [key: string]: string;
            };
        };
        Checkout: {
            /** Format: uuid */
            id: string;
            /** @description The checkout number every order number starts with. */
            number: string;
            /** @description One per seller. */
            orders: components["schemas"]["CheckoutOrder"][];
            totalDue: components["schemas"]["Money"];
        };
        CheckoutOrder: {
            deliveryFee: components["schemas"]["Money"];
            /** Format: uuid */
            id: string;
            /** @description Where to transfer an InstaPay order (the seller's InstaPay address, or the platform's for its own store); null for cash on delivery. */
            instapayAddress: string | null;
            lineCount: number;
            linesTotal: components["schemas"]["Money"];
            /** @description The checkout number and the position, such as 1042-1. */
            number: string;
            /**
             * Format: uuid
             * @description The order's payment, pending until confirmed.
             */
            paymentId: string;
            /** @enum {string} */
            paymentMethod: "cod" | "instapay";
            /** Format: uuid */
            sellerId: string;
            sellerName: string;
            totalDue: components["schemas"]["Money"];
        };
        Claim: {
            /**
             * Format: date-time
             * @description When the store's time to answer ends; the buyer may ask staff after it.
             */
            answerBy: string;
            closedAt: string | null;
            /** Format: date-time */
            createdAt: string;
            description: string;
            /** @description The language the text was written in. */
            descriptionLanguage: string;
            /** @description When the buyer's time to dispute the latest answer ends. */
            disputeBy: string | null;
            disputedAt: string | null;
            disputeReason: string | null;
            disputeReasonLanguage: string | null;
            /** Format: uuid */
            id: string;
            /** @enum {string} */
            kind: "defective" | "expired";
            line: components["schemas"]["ClaimLine"] | null;
            /** @description What people quote on the phone, from 1001. */
            number: string;
            /** Format: uuid */
            orderId: string;
            /** Format: uuid */
            orderLineId: string;
            orderNumber: string;
            /** Format: uuid */
            organizationId: string;
            organizationName: string;
            /** Format: uuid */
            productId: string;
            quantity: number;
            refundAmount: components["schemas"]["Money"] | null;
            /** @description The latest answer. */
            resolution: ("refund" | "replace" | "rejected") | null;
            /** @description The words with the answer: the reason of a rejection, else a note. */
            resolutionNote: string | null;
            resolutionNoteLanguage: string | null;
            resolvedAt: string | null;
            /** @description seller: the store's answer; staff: the platform decided. */
            resolvedBy: ("seller" | "staff") | null;
            /** Format: uuid */
            sellerId: string;
            sellerName: string;
            /** @enum {string} */
            status: "open" | "resolved" | "disputed" | "closed" | "withdrawn";
            /** @description The price paid per pack. */
            unitPrice: components["schemas"]["Money"];
            /** Format: date-time */
            updatedAt: string;
            version: number;
        };
        ClaimAnswer: {
            note?: string | null;
            /** @description Pounds the store gives back: at most the packs claimed at the price paid. */
            refundAmount: components["schemas"]["Money"];
            /** @enum {string} */
            resolution: "refund";
            /** @description The version the caller read; a stale one answers 409 common.version_conflict. */
            version: number;
        } | {
            note?: string | null;
            /** @enum {string} */
            resolution: "replace";
            /** @description The version the caller read; a stale one answers 409 common.version_conflict. */
            version: number;
        } | {
            /** @description Why the claim is rejected, for the buyer to read. */
            note: string;
            /** @enum {string} */
            resolution: "rejected";
            /** @description The version the caller read; a stale one answers 409 common.version_conflict. */
            version: number;
        };
        ClaimDecision: {
            note: string;
            /** @description Pounds the store gives back: at most the packs claimed at the price paid. */
            refundAmount: components["schemas"]["Money"];
            /** @enum {string} */
            resolution: "refund";
            /** @description The version the caller read; a stale one answers 409 common.version_conflict. */
            version: number;
        } | {
            note: string;
            /** @enum {string} */
            resolution: "replace";
            /** @description The version the caller read; a stale one answers 409 common.version_conflict. */
            version: number;
        } | {
            note: string;
            /** @enum {string} */
            resolution: "rejected";
            /** @description The version the caller read; a stale one answers 409 common.version_conflict. */
            version: number;
        };
        ClaimDetail: {
            /** @description What the reader may do now: withdraw and dispute (the buyer), resolve (the store), decide (staff). */
            actions: ("withdraw" | "dispute" | "resolve" | "decide")[];
            claim: components["schemas"]["Claim"];
            /** @description Every step, oldest first. */
            history: components["schemas"]["ClaimStep"][];
            photos: components["schemas"]["ClaimPhoto"][];
            /** @description The most a refund may be: the packs claimed at the price paid. */
            refundCeiling: components["schemas"]["Money"];
        };
        ClaimLine: {
            itemCode: string | null;
            packQuantity: number | null;
            packUnit: string | null;
            /** @description In the response's language when the order has it, else another language it has. */
            productName: string | null;
            /** @description Packs delivered on the line. */
            quantity: number;
        };
        ClaimPage: {
            items: components["schemas"]["Claim"][];
            nextCursor: string | null;
        };
        /** @description Read the file through its file-url route. */
        ClaimPhoto: {
            contentType: string;
            /** Format: date-time */
            createdAt: string;
            /** Format: uuid */
            id: string;
            sizeBytes: number;
        };
        ClaimPhotoUrl: {
            /** Format: date-time */
            expiresAt: string;
            /** @description Valid until expiresAt; fetch it, do not store it. */
            url: string;
        };
        ClaimStep: {
            /**
             * @description buyer, seller (the store's team), staff, or system (an answer that stood).
             * @enum {string}
             */
            actorKind: "buyer" | "seller" | "staff" | "system";
            /** Format: date-time */
            createdAt: string;
            fromStatus: ("open" | "resolved" | "disputed" | "closed" | "withdrawn") | null;
            note: string | null;
            noteLanguage: string | null;
            refundAmount: components["schemas"]["Money"] | null;
            /** @description The answer this step gave. */
            resolution: ("refund" | "replace" | "rejected") | null;
            /** @enum {string} */
            toStatus: "open" | "resolved" | "disputed" | "closed" | "withdrawn";
        };
        CommissionAgreement: {
            /** @description The category it covers, with the categories under it; null for all categories. */
            categoryId: string | null;
            commissionPercent: components["schemas"]["Percent"];
            /** Format: date-time */
            createdAt: string;
            /** @description The admin who added it; null when approving the seller added it. */
            createdBy: string | null;
            /** @description The admin who ended it before its time. */
            endedBy: string | null;
            /** @description null while open-ended. Equal to startsAt when the agreement was withdrawn before it applied. */
            endsAt: string | null;
            /** Format: uuid */
            id: string;
            reason: string | null;
            /** Format: uuid */
            sellerId: string;
            /** Format: date-time */
            startsAt: string;
        };
        CommissionPromoPeriod: {
            commissionPercent: components["schemas"]["Percent"];
            /** Format: date-time */
            createdAt: string;
            /** @description The admin who added it; null when approving the seller added it. */
            createdBy: string | null;
            /** @description The admin who ended it before its time. */
            endedBy: string | null;
            /**
             * Format: date-time
             * @description Equal to startsAt when the promo was withdrawn before it applied.
             */
            endsAt: string;
            /** Format: uuid */
            id: string;
            reason: string | null;
            /** Format: uuid */
            sellerId: string;
            /** Format: date-time */
            startsAt: string;
        };
        CommissionRate: {
            commissionPercent: components["schemas"]["Percent"];
            source: components["schemas"]["CommissionSource"];
        };
        CommissionSource: {
            /** @description The period that set the percent; null for the default. */
            id: string | null;
            /**
             * @description promo: a promo period; agreement: an agreement for the category, a category above it or all categories; default: the platform default, when the seller has no agreement in effect.
             * @enum {string}
             */
            kind: "promo" | "agreement" | "default";
        };
        CommissionTerms: {
            /** @description Latest start first. */
            agreements: components["schemas"]["CommissionAgreement"][];
            /** @description The percent now for a product with no category agreement. */
            inEffect: components["schemas"]["CommissionRate"];
            /** @description Latest start first. */
            promoPeriods: components["schemas"]["CommissionPromoPeriod"][];
        };
        Consents: {
            consents: {
                granted: boolean;
                policyVersion: string;
                /** @enum {string} */
                purpose: "analytics";
                /** Format: date-time */
                recordedAt: string;
            }[];
        };
        Delivery: {
            attempts: number;
            /** @description The text sent. WhatsApp: the template name, language and values, as JSON. */
            body: string | null;
            /**
             * @description How a message goes out: sms, whatsapp or email.
             * @enum {string}
             */
            channel: "sms" | "whatsapp" | "email";
            /** Format: date-time */
            createdAt: string;
            enqueuedAt: string | null;
            error: string | null;
            /** Format: uuid */
            eventId: string;
            eventType: string;
            failedAt: string | null;
            /** Format: uuid */
            id: string;
            languageCode: string;
            providerMessageId: string | null;
            /** @description The address, masked; null once the person is erased. */
            recipient: string | null;
            sentAt: string | null;
            skipReason: ("no_address" | "whatsapp_not_approved" | "no_translation") | null;
            /** @enum {string} */
            status: "queued" | "sending" | "sent" | "failed" | "skipped";
            subject: string | null;
            templateKey: string;
            /** Format: uuid */
            userId: string;
        };
        DeliveryZone: {
            fee: components["schemas"]["Money"];
            /** @enum {string} */
            mode: "courier" | "self";
            regionCode: string;
        };
        DownloadUrl: {
            /** Format: date-time */
            expiresAt: string;
            /** @description Valid until expiresAt; fetch it, do not store it. */
            url: string;
        };
        DuplicatePair: {
            other: components["schemas"]["DuplicateProduct"];
            product: components["schemas"]["DuplicateProduct"];
            /** @description What the two share. */
            reasons: ("same_name" | "similar_name" | "same_brand" | "same_pack" | "same_category")[];
            /** @description 0 to 1: how alike the two look. 1 for the same name. */
            score: number;
        };
        DuplicateProduct: {
            barcode: string | null;
            brandId: string | null;
            /** Format: uuid */
            categoryId: string;
            /** Format: date-time */
            createdAt: string;
            /** Format: uuid */
            id: string;
            /** @description The main image, if any. */
            image: string | null;
            /** @description The language of the name: the one asked for unless it fell back. */
            language: string;
            name: string;
            packQuantity: number | null;
            packUnitCode: string | null;
            /** @enum {string} */
            status: "draft" | "published";
            /** @description What a merge sends for this product. */
            version: number;
        };
        /** @description Each optional feature and whether it is on. Clients hide what is off. */
        Features: {
            buyer_verification: boolean;
            quotes: boolean;
            sms_otp: boolean;
            social_login: boolean;
        };
        FeatureSwitch: {
            description: string;
            enabled: boolean;
            /** @enum {string} */
            key: "buyer_verification" | "sms_otp" | "quotes" | "social_login";
            /** Format: date-time */
            updatedAt: string;
            /** @description The staff user who last flipped it. */
            updatedBy: string | null;
        };
        ImageFetch: {
            /** Format: date-time */
            createdAt: string;
            /** @description Why it failed, such as http_error, unsupported_type, private_address. */
            failure: string | null;
            finishedAt: string | null;
            /** Format: uuid */
            id: string;
            /** @description Its place in the row's images cell. */
            position: number;
            /** Format: uuid */
            productId: string;
            requestedBy: string | null;
            sourceUrl: string;
            /** @enum {string} */
            status: "queued" | "done" | "failed";
            storageKey: string | null;
            /** @description Where the fetched image can be seen, once done. */
            url: string | null;
        };
        InstapayAccount: {
            /** @description Null while InstaPay is off. */
            address: string | null;
            updatedAt: string | null;
            /** @description 0 when the seller never had an InstaPay account. */
            version: number;
        };
        Invite: {
            /** Format: date-time */
            createdAt: string;
            /** Format: date-time */
            expiresAt: string;
            /** Format: uuid */
            id: string;
            /** @enum {string} */
            role: "owner" | "member";
        };
        InviteCreated: {
            /** @description Shown once. Pass it to the person; after signing in they send it to POST /v1/invites/accept. */
            code: string;
            /** Format: date-time */
            createdAt: string;
            /** Format: date-time */
            expiresAt: string;
            /** Format: uuid */
            id: string;
            /** @enum {string} */
            role: "owner" | "member";
        };
        InvoiceAddress: {
            addressLine: string;
            city: string;
            regionCode: string;
            /** @description The governorate's name in each language. */
            regionNames: {
                [key: string]: string;
            };
        };
        Language: {
            /** @description The two-letter code, such as ar. */
            code: string;
            /** @enum {string} */
            direction: "rtl" | "ltr";
            isDefault: boolean;
            /** @description The name of the language in itself. */
            nativeName: string;
            /** @description A product needs a translation in this language before it is published. */
            requiredForPublish: boolean;
        };
        LaunchTermsResult: {
            created: number;
            /** @description Already there, left as they are. */
            existing: number;
        };
        Member: {
            isYou: boolean;
            /** Format: date-time */
            joinedAt: string;
            /** @description The display name from their profile; null when they set none. */
            name: string | null;
            /** @enum {string} */
            role: "owner" | "member";
            /** Format: uuid */
            userId: string;
        };
        MessagePreview: {
            body: string;
            languageCode: string;
            subject: string | null;
            whatsapp: {
                languageCode: string;
                parameters: string[];
                templateName: string;
            } | null;
        };
        /**
         * @description Egyptian pounds as a decimal string with up to 5 decimals, never a JSON number.
         * @example 150.75
         * @example 14.0462
         * @example -20
         */
        Money: string;
        NotificationTemplate: {
            channels: ("sms" | "whatsapp" | "email")[];
            description: string;
            enabled: boolean;
            /** @enum {string} */
            key: "seller_approved" | "seller_suspended" | "seller_reinstated" | "seller_closed" | "buyer_verified" | "buyer_verification_rejected" | "stock_low" | "test_message" | "order_placed" | "order_overdue" | "order_cancelled_by_buyer" | "order_changed_by_staff" | "payment_proof_submitted" | "payment_refund_due" | "order_accepted" | "order_rejected" | "order_shipped" | "order_delivered" | "order_delivery_failed" | "order_cancelled" | "payment_confirmed" | "payment_proof_rejected" | "payment_refunded" | "settlement_issued" | "settlement_overdue" | "settlement_payment_recorded" | "settlement_payment_reversed" | "quote_requested" | "quote_closed" | "quote_submitted" | "quote_declined" | "quote_withdrawn" | "claim_opened" | "claim_resolved" | "claim_disputed" | "claim_decided" | "claim_withdrawn";
            /** @description The values the message carries, which its texts may use as {name}. */
            params: string[];
            /** @description Keyed by language code. */
            translations: {
                [key: string]: components["schemas"]["NotificationTemplateTranslation"];
            };
            /** Format: date-time */
            updatedAt: string;
            version: number;
        };
        NotificationTemplateTranslation: {
            body: string;
            subject: string | null;
            whatsapp: components["schemas"]["WhatsAppTemplate"] | null;
        };
        NotificationTemplateTranslationInput: {
            /** @description An ICU message: the text of the SMS and the email. */
            body: string;
            /** @description The email subject; required for the email channel of an enabled template. */
            subject?: string | null;
            whatsapp?: components["schemas"]["WhatsAppTemplateInput"] | null;
        };
        /** @description An offer as buyers see it: only offers of active sellers that deliver to the requested governorate, ranked in stock first, then lowest price, then seller rating. */
        Offer: {
            /** @description How the seller delivers to the requested governorate; null when none was requested. */
            delivery: {
                fee: components["schemas"]["Money"];
                /** @enum {string} */
                mode: "courier" | "self";
            } | null;
            expiryFrom: string | null;
            expiryTo: string | null;
            /** Format: uuid */
            id: string;
            inStock: boolean;
            leadTimeDays: number;
            minOrderQuantity: number;
            note: string | null;
            noteLanguage: ("ar" | "en") | null;
            priceTiers: components["schemas"]["PriceTier"][];
            /** Format: uuid */
            productId: string;
            seller: {
                /** Format: uuid */
                id: string;
                isPlatform: boolean;
                /** @description The seller's minimum order value; an order with this seller must reach it. */
                minOrderValue: components["schemas"]["Money"];
                /** @description The store name. */
                name: string;
            };
            unitPrice: components["schemas"]["Money"];
        };
        /** @description What the import did, or with mode validate, what it would do. */
        OfferImportResult: {
            created: number;
            /** @enum {string} */
            mode: "apply" | "validate";
            /** @description Rows in the file, blank ones left out. */
            rows: number;
            /** @description Rows that matched an offer and changed nothing. */
            unchanged: number;
            updated: number;
        };
        Order: {
            /** @description True while an InstaPay order waits for its payment's confirmation (the order's payment route has it); it cannot ship until then. */
            awaitingPayment: boolean;
            buyerTaxNumber: string | null;
            /** Format: uuid */
            checkoutId: string;
            /** Format: uuid */
            id: string;
            lines: components["schemas"]["OrderLine"][];
            /** @description The steps the reader may take now, which the order screens offer as buttons. */
            nextStatuses: ("accepted" | "rejected" | "shipped" | "delivered" | "delivery_failed" | "cancelled" | "closed")[];
            /** @description The checkout number and the order's position in it, such as 1042-1. */
            number: string;
            /** Format: uuid */
            organizationId: string;
            organizationName: string;
            /** @description Present for the seller's team and staff: the late flag of the status the order is in, or null. */
            overdue?: components["schemas"]["OrderOverdue"] | null;
            /** @enum {string} */
            paymentMethod: "cod" | "instapay";
            /** Format: date-time */
            placedAt: string;
            /** Format: uuid */
            sellerId: string;
            sellerIsPlatform: boolean;
            sellerName: string;
            sellerTaxNumber: string | null;
            /** @description The courier and tracking number, once the order shipped. */
            shipment: components["schemas"]["OrderShipment"] | null;
            shipTo: components["schemas"]["OrderShipTo"];
            /** @enum {string} */
            status: "placed" | "accepted" | "rejected" | "shipped" | "delivered" | "delivery_failed" | "cancelled" | "closed";
            statusChanges: components["schemas"]["OrderStatusChange"][];
            totals: components["schemas"]["OrderTotals"];
            version: number;
        };
        OrderInvoice: {
            buyer: {
                /** @description The buyer's name as it was when the order was placed. */
                name: string;
                /** Format: uuid */
                organizationId: string;
                taxNumber: string | null;
            };
            /** @description How many days after the delivery a defective or expired pack may be claimed: the return rule the invoice states. */
            claimWindowDays: number;
            /**
             * Format: date-time
             * @description When the order was delivered: the date of the invoice.
             */
            deliveredAt: string;
            /** @description The languages the names are given in, the default (Arabic) first; the invoice prints its labels in all of them. */
            languages: string[];
            lines: components["schemas"]["OrderInvoiceLine"][];
            /** @description The order's number, which numbers its invoice too, such as 1042-1. */
            number: string;
            /** Format: uuid */
            orderId: string;
            /** @enum {string} */
            paymentMethod: "cod" | "instapay";
            /**
             * Format: date-time
             * @description When the order was placed: the date of the sale.
             */
            placedAt: string;
            seller: {
                /** @description The store's registered address, as it was when the order was placed. */
                address: components["schemas"]["InvoiceAddress"] | null;
                commercialRegisterNumber: string | null;
                /** Format: uuid */
                id: string;
                isPlatform: boolean;
                /** @description The registered business name, as it was when the order was placed; null on orders placed before stores were copied onto orders in full. */
                legalName: string | null;
                /** @description The trade name the buyer saw. */
                storeName: string;
                taxNumber: string | null;
            };
            shipTo: {
                addressLine: string;
                city: string;
                contactName: string;
                phone: string;
                regionCode: string;
                /** @description The governorate's name in each language. */
                regionNames: {
                    [key: string]: string;
                };
            };
            /** @enum {string} */
            status: "delivered" | "closed";
            totals: {
                deliveryFee: components["schemas"]["Money"];
                linesTotal: components["schemas"]["Money"];
                roundingAmount: components["schemas"]["Money"];
                /** @description lines + delivery fee + rounding. */
                totalDue: components["schemas"]["Money"];
                /** @description Zero until VAT is itemized. */
                vatTotal: components["schemas"]["Money"];
            };
        };
        OrderInvoiceLine: {
            /** @description The barcode, when the product had one. */
            itemCode: string | null;
            lineTotal: components["schemas"]["Money"];
            packQuantity: number | null;
            /** @description The pack's unit, such as ml, with its name in each language. */
            packUnit: {
                code: string;
                /** @description Keyed by language code: the name in each language of the invoice that has one, the default (Arabic) first. */
                names: {
                    [key: string]: string;
                };
            } | null;
            position: number;
            /** Format: uuid */
            productId: string;
            /** @description The name in each language, as it was when the order was placed. */
            productNames: {
                [key: string]: string;
            };
            quantity: number;
            /** @description The price charged per pack, after the tier. */
            unitPrice: components["schemas"]["Money"];
            /** @description Empty until VAT is itemized. */
            vatAmount: components["schemas"]["Money"] | null;
            vatPercent: components["schemas"]["Percent"] | null;
        };
        OrderLine: {
            commissionAmount?: components["schemas"]["Money"];
            /** @description Present for the seller's team and staff. */
            commissionPercent?: components["schemas"]["Percent"];
            commissionSourceId?: string | null;
            /** @enum {string} */
            commissionSourceKind?: "promo" | "agreement" | "default";
            /** Format: uuid */
            id: string;
            /** @description The barcode, when the product had one. */
            itemCode: string | null;
            /** @description The language productName is in. */
            language: string;
            lineTotal: components["schemas"]["Money"];
            /** @description The offer's unit price when the order was placed. */
            listUnitPrice: components["schemas"]["Money"];
            /** Format: uuid */
            offerId: string;
            packQuantity: number | null;
            packUnit: string | null;
            position: number;
            /** Format: uuid */
            productId: string;
            /** @description The name as it was when the order was placed, in the response language or the nearest one. */
            productName: string;
            quantity: number;
            taxCategory: string;
            tierMinQuantity: number | null;
            /** @description The price charged per pack, after the tier. */
            unitPrice: components["schemas"]["Money"];
            /** @description Empty until VAT is itemized. */
            vatAmount: components["schemas"]["Money"] | null;
            vatPercent: components["schemas"]["Percent"] | null;
        };
        OrderOverdue: {
            /**
             * Format: date-time
             * @description When the step was due.
             */
            dueAt: string;
            /**
             * @description not_accepted: the seller has not answered within the hours the settings allow; not_shipped: accepted and the lead time has passed.
             * @enum {string}
             */
            kind: "not_accepted" | "not_shipped";
            /** Format: date-time */
            raisedAt: string;
        };
        OrderShipment: {
            courierName: string | null;
            /** Format: date-time */
            shippedAt: string;
            trackingNumber: string | null;
        };
        OrderShipTo: {
            addressLine: string;
            city: string;
            contactName: string;
            phone: string;
            regionCode: string;
        };
        OrderStatusChange: {
            /** @enum {string} */
            actorKind: "buyer" | "seller" | "staff" | "system";
            /** @description Staff only: the person who took the step (names from GET /v1/admin/users); null for the system. */
            changedBy?: string | null;
            /** Format: date-time */
            createdAt: string;
            fromStatus: ("placed" | "accepted" | "rejected" | "shipped" | "delivered" | "delivery_failed" | "cancelled" | "closed") | null;
            /** Format: uuid */
            id: string;
            reason: string | null;
            /** @enum {string} */
            toStatus: "placed" | "accepted" | "rejected" | "shipped" | "delivered" | "delivery_failed" | "cancelled" | "closed";
        };
        OrderSummary: {
            /** Format: uuid */
            id: string;
            /** @description The checkout number and the order's position in it, such as 1042-1. */
            number: string;
            /** Format: uuid */
            organizationId: string;
            organizationName: string;
            /** @description Present for the seller's team and staff: the late flag of the status the order is in, or null. */
            overdue?: components["schemas"]["OrderOverdue"] | null;
            /** @enum {string} */
            paymentMethod: "cod" | "instapay";
            /** Format: date-time */
            placedAt: string;
            /** Format: uuid */
            sellerId: string;
            sellerIsPlatform: boolean;
            sellerName: string;
            /** @enum {string} */
            status: "placed" | "accepted" | "rejected" | "shipped" | "delivered" | "delivery_failed" | "cancelled" | "closed";
            totals: components["schemas"]["OrderTotals"];
            version: number;
        };
        OrderSummaryPage: {
            items: components["schemas"]["OrderSummary"][];
            nextCursor: string | null;
        };
        OrderTotals: {
            /** @description What the platform keeps of the order. Present for the seller's team and staff. */
            commissionTotal?: components["schemas"]["Money"];
            deliveryFee: components["schemas"]["Money"];
            lineCount: number;
            linesTotal: components["schemas"]["Money"];
            /** @description The signed difference that makes totalDue whole piastres. */
            roundingAmount: components["schemas"]["Money"];
            /** @description lines + delivery fee + rounding: what the buyer pays. */
            totalDue: components["schemas"]["Money"];
            /** @description The VAT itemized so far; zero until VAT is itemized. */
            vatTotal: components["schemas"]["Money"];
        };
        Organization: {
            /** @description Staff's reason for the block in force; null while active. */
            blockedReason: string | null;
            /** @enum {string} */
            buyerType: "clinic" | "pet_shop" | "farm" | "consumer";
            /** Format: date-time */
            createdAt: string;
            /** Format: uuid */
            id: string;
            name: string;
            /**
             * @description Your role in it.
             * @enum {string}
             */
            role: "owner" | "member";
            /**
             * @description blocked: staff stopped it from checking out and asking for quotes; orders, payments and claims stay open.
             * @enum {string}
             */
            status: "active" | "blocked";
            taxNumber: string | null;
            /** @enum {string} */
            verificationStatus: "unverified" | "pending" | "verified" | "rejected";
            version: number;
        };
        OtpRequested: {
            expiresInSeconds: number;
            /** @description Wait this long before asking for another code. */
            resendAfterSeconds: number;
        };
        Payment: {
            /** @description The order's total due. */
            amount: components["schemas"]["Money"];
            /** Format: uuid */
            checkoutId: string;
            closedReason: ("order_rejected" | "order_cancelled" | "delivery_failed") | null;
            confirmedAt: string | null;
            /** @description seller or staff when a person confirmed; delivery when the order's delivery did (cash on delivery). */
            confirmedByKind: ("seller" | "staff" | "delivery") | null;
            /** Format: date-time */
            createdAt: string;
            /** Format: uuid */
            id: string;
            /** @description Where to transfer an InstaPay order: the seller's address when it was placed. */
            instapayAddress: string | null;
            /** @enum {string} */
            method: "cod" | "instapay";
            /** @description What the reader may do now. */
            nextActions: ("submit_proof" | "confirm" | "reject_proof" | "refund")[];
            /** Format: uuid */
            orderId: string;
            orderNumber: string;
            /** Format: uuid */
            organizationId: string;
            /** @description Oldest first. */
            proofs: components["schemas"]["PaymentProof"][];
            refundedAt: string | null;
            refundReference: string | null;
            /** Format: uuid */
            sellerId: string;
            /** @description True for the platform's own store, whose payments staff confirm. */
            sellerIsPlatform: boolean;
            /**
             * @description pending until the money is in; confirmed; failed when the order ended before any money came in; refund_due when it ended after; refunded.
             * @enum {string}
             */
            status: "pending" | "confirmed" | "failed" | "refund_due" | "refunded";
            /** Format: date-time */
            updatedAt: string;
            version: number;
        };
        PaymentMethods: {
            /** @description Every seller takes cash on delivery. */
            cod: boolean;
            instapay: components["schemas"]["InstapayAccount"];
        };
        PaymentPage: {
            items: components["schemas"]["Payment"][];
            nextCursor: string | null;
        };
        PaymentProof: {
            /** Format: date-time */
            createdAt: string;
            /** @description The uploaded file; read it through its file-url route. */
            file: {
                contentType: string;
                sizeBytes: number;
            } | null;
            /** Format: uuid */
            id: string;
            reference: string | null;
            rejectionReason: string | null;
            reviewedAt: string | null;
            /** @enum {string} */
            status: "submitted" | "accepted" | "rejected";
        };
        PaymentProofFileUrl: {
            /** Format: date-time */
            expiresAt: string;
            /** @description Valid until expiresAt; fetch it, do not store it. */
            url: string;
        };
        PendingVerification: {
            /** @enum {string} */
            buyerType: "clinic" | "pet_shop" | "farm" | "consumer";
            documentCount: number;
            /** Format: uuid */
            id: string;
            name: string;
            /** Format: date-time */
            submittedAt: string;
            taxNumber: string | null;
        };
        /**
         * @description A rate from 0 to 100 with at most 2 decimals, as a string: "5.00" is 5%.
         * @example 5.00
         */
        Percent: string;
        PriceTier: {
            minQuantity: number;
            unitPrice: components["schemas"]["Money"];
        };
        PriceTierInput: {
            /** @description From this many packs the unit price below applies. */
            minQuantity: number;
            unitPrice: components["schemas"]["Money"];
        };
        /** @description RFC 9457 problem details, sent as application/problem+json for every error. Show detail, branch on code. */
        ProblemDetails: {
            /** @description Stable <module>.<reason> code to branch on; new codes appear without an API version change. */
            code: string;
            /** @description What happened and what to do, in the request's language. */
            detail: string;
            /** @description One entry per invalid field or affected record. */
            errors?: components["schemas"]["ProblemError"][];
            /** @description Typed values the messages mention; never personal data. */
            params?: {
                [key: string]: string | number | boolean;
            };
            /** @description Matches the X-Request-Id response header: the support code. */
            requestId: string;
            status: number;
            /** @description Short summary in the request's language. */
            title: string;
            /** @description A URI reference for the code: /problems/<code>. */
            type: string;
        } & {
            [key: string]: unknown;
        };
        /** @description One invalid request field, or one stored record the problem is about. Other keys are record ids such as lineId. */
        ProblemError: {
            /** @description A validation reason (validation.<reason>) or an error code. */
            code: string;
            /** @description In the request's language. */
            detail: string;
            /** @description Ids and numbers the message mentions; never personal data. */
            params?: {
                [key: string]: string | number | boolean;
            };
            /** @description JSON pointer to the request field, such as /lines/0/quantity. */
            pointer?: string;
        } & {
            [key: string]: unknown;
        };
        Product: {
            barcode: string | null;
            brand: {
                /** Format: uuid */
                id: string;
                name: string;
                slug: string;
            } | null;
            category: {
                /** Format: uuid */
                id: string;
                name: string;
                slug: string;
            };
            description: string | null;
            /** @enum {string} */
            dispensingClass: "otc" | "prescription" | "controlled";
            /** Format: uuid */
            id: string;
            /** @description The main image, if any. */
            image: string | null;
            images: {
                /** Format: uuid */
                id: string;
                url: string;
            }[];
            ingredients: {
                /** Format: uuid */
                id: string;
                name: string;
                strength: string | null;
            }[];
            /** @description The language of the text: the one asked for unless it fell back. */
            language: string;
            manufacturer: {
                /** Format: uuid */
                id: string;
                name: string;
            } | null;
            name: string;
            pack: {
                quantity: number;
                unitCode: string;
                unitName: string;
            } | null;
            /** Format: date-time */
            publishedAt: string;
            /** @description The address in `language`. */
            slug: string;
            /** @description The current address in every language the product has text in, for hreflang alternates. */
            slugs: {
                [key: string]: string;
            };
            species: {
                code: string;
                name: string;
            }[];
            speciesCodes: string[];
            /** @enum {string} */
            storageClass: "ambient" | "chilled" | "frozen";
        };
        ProductImage: {
            contentType: string;
            /** Format: uuid */
            id: string;
            position: number;
            sizeBytes: number;
            /** @description Where to fetch it; a signed link may expire. */
            url: string;
        };
        ProductIngredient: {
            /** Format: uuid */
            ingredientId: string;
            strength: string | null;
        };
        ProductIngredientInput: {
            /** Format: uuid */
            ingredientId: string;
            /** @description As printed on the pack, such as 200 mg. */
            strength?: string | null;
        };
        ProductMergeResult: {
            /** @description The duplicate: deleted, with mergedIntoId. */
            merged: components["schemas"]["CatalogProduct"];
            /** @description The product that stays, with what it took over. */
            product: components["schemas"]["CatalogProduct"];
        };
        ProductRequest: {
            barcode: string | null;
            brandText: string | null;
            categoryId: string | null;
            /** Format: date-time */
            createdAt: string;
            decidedAt: string | null;
            decidedBy: string | null;
            details: string | null;
            detailsLanguage: string | null;
            /** Format: uuid */
            id: string;
            /** @description Photos of the pack. */
            images: {
                key: string;
                url: string;
            }[];
            /** @description Detected from the script of the name; never translated. */
            nameLanguage: string;
            packText: string | null;
            /** @description Once approved: the product it is. */
            productId: string | null;
            productName: string;
            /** @description Once rejected: why, for the seller. */
            reason: string | null;
            /**
             * Format: uuid
             * @description The team member who asked.
             */
            requestedBy: string;
            /** Format: uuid */
            sellerId: string;
            /** @description The seller's store name. */
            sellerName: string | null;
            /** @enum {string} */
            status: "open" | "approved" | "rejected" | "withdrawn";
            /** Format: date-time */
            updatedAt: string;
            version: number;
        };
        ProductRequestApproval: {
            product: components["schemas"]["CatalogProduct"];
            request: components["schemas"]["ProductRequest"];
        };
        /** @description A product the seller wants to list that the catalog does not have, in their own words. */
        ProductRequestInput: {
            barcode?: string | null;
            /** @description The brand as printed on the pack. */
            brandText?: string | null;
            /** @description A category from the public tree, if you know it. */
            categoryId?: string | null;
            /** @description Anything else staff should know: species, ingredients, a link to the maker. */
            details?: string | null;
            /** @description Photos of the pack: keys of product_image uploads, once uploaded. */
            imageKeys?: string[];
            /** @description The pack size as printed, such as "100 ml bottle". */
            packText?: string | null;
            productName: string;
        };
        ProductSummary: {
            brand: {
                /** Format: uuid */
                id: string;
                name: string;
                slug: string;
            } | null;
            category: {
                /** Format: uuid */
                id: string;
                name: string;
                slug: string;
            };
            /** Format: uuid */
            id: string;
            /** @description The main image, if any. */
            image: string | null;
            /** @description The language of the text: the one asked for unless it fell back. */
            language: string;
            name: string;
            pack: {
                quantity: number;
                unitCode: string;
                unitName: string;
            } | null;
            /** @description The address in `language`. */
            slug: string;
            speciesCodes: string[];
        };
        ProductTranslation: {
            description: string | null;
            name: string;
            /** @description The current address in this language. */
            slug: string;
        };
        ProductTranslationInput: {
            /** @description Needed to publish. Null clears it. */
            description?: string | null;
            name: string;
            /** @description The address in this language: lowercase words joined by hyphens, Arabic words for Arabic. Made from the name when left out of a new translation; kept when left out of an existing one. */
            slug?: string;
        };
        ProductViewRequest: {
            /**
             * Format: uuid
             * @description The product whose page was shown.
             */
            productId: string;
        };
        Profile: {
            email: string | null;
            /** Format: uuid */
            id: string;
            name: string | null;
            /** @description E.164, such as +201012345678. */
            phone: string | null;
            /** @enum {string} */
            preferredLanguage: "ar" | "en";
            /** @description Staff roles; empty for buyers and sellers. */
            roles: ("ops" | "admin")[];
        };
        Quote: {
            cancelledBecause: ("request_cancelled" | "another_quote_accepted") | null;
            closedAt: string | null;
            /** Format: date-time */
            createdAt: string;
            deliveryFee: components["schemas"]["Money"] | null;
            /** Format: uuid */
            id: string;
            /** @description The current revision's lines. */
            lines: components["schemas"]["QuoteLine"][];
            /** @description What the reader may do now. */
            nextActions: ("submit" | "decline" | "withdraw" | "accept" | "reject")[];
            /** @description The store's note, as written. */
            note: string | null;
            noteLanguage: string | null;
            /** @description The order an accepted quote became. */
            orderId: string | null;
            /** @description How the reader may pay if accepting: the methods the store takes now (cod always, instapay once it has an address). Empty unless nextActions has accept. */
            paymentMethods: ("cod" | "instapay")[];
            /** @description The store's words for declining, or the buyer's for rejecting. */
            reason: string | null;
            /** Format: uuid */
            requestId: string;
            /** @description How many times the store answered; 0 until it does. */
            revision: number;
            /** Format: uuid */
            sellerId: string;
            /** @description The store's name when the buyer asked. */
            sellerName: string;
            /**
             * @description requested until the store answers; submitted with prices (or declined); then withdrawn by the store, accepted or rejected by the buyer, expired when its time ran out, or cancelled with the request or when another quote was accepted.
             * @enum {string}
             */
            status: "requested" | "submitted" | "declined" | "withdrawn" | "accepted" | "rejected" | "expired" | "cancelled";
            submittedAt: string | null;
            /** @description What an order from the quote costs as quoted; null until answered. */
            totals: {
                deliveryFee: components["schemas"]["Money"];
                linesTotal: components["schemas"]["Money"];
                total: components["schemas"]["Money"];
            } | null;
            /** Format: date-time */
            updatedAt: string;
            validUntil: string | null;
            version: number;
        };
        QuoteLine: {
            /** Format: uuid */
            itemId: string;
            lineTotal: components["schemas"]["Money"];
            /** @description The offer's own price for that many packs when quoted. */
            listUnitPrice: components["schemas"]["Money"];
            /** Format: uuid */
            offerId: string;
            position: number;
            /** Format: uuid */
            productId: string;
            quantity: number;
            /** @description The quoted price per pack. */
            unitPrice: components["schemas"]["Money"];
        };
        QuoteProduct: {
            /** @description The language of the name. */
            language: string;
            name: string;
            packQuantity: number | null;
            packUnitCode: string | null;
            slug: string;
        };
        QuoteRequest: {
            /** Format: uuid */
            addressId: string;
            /**
             * Format: date-time
             * @description When the stores' time to answer ends.
             */
            answerBy: string;
            canCancel: boolean;
            closedAt: string | null;
            /** Format: date-time */
            createdAt: string;
            /** Format: uuid */
            id: string;
            items: components["schemas"]["QuoteRequestItem"][];
            note: string | null;
            noteLanguage: string | null;
            /** @description The number people say, from 1001. */
            number: string;
            /** Format: uuid */
            organizationId: string;
            organizationName: string;
            /** @description One per store asked. */
            quotes: components["schemas"]["Quote"][];
            /** @description The address's governorate. */
            regionCode: string;
            /**
             * @description open while a quote waits for the store or the buyer.
             * @enum {string}
             */
            status: "open" | "closed";
            /** Format: date-time */
            updatedAt: string;
            version: number;
        };
        QuoteRequestForSeller: {
            /**
             * Format: date-time
             * @description When the stores' time to answer ends.
             */
            answerBy: string;
            closedAt: string | null;
            /** Format: date-time */
            createdAt: string;
            /** Format: uuid */
            id: string;
            note: string | null;
            noteLanguage: string | null;
            /** @description The number people say, from 1001. */
            number: string;
            /** Format: uuid */
            organizationId: string;
            organizationName: string;
            /** @description The address's governorate. */
            regionCode: string;
            /**
             * @description open while a quote waits for the store or the buyer.
             * @enum {string}
             */
            status: "open" | "closed";
        };
        QuoteRequestItem: {
            /** Format: uuid */
            id: string;
            position: number;
            /** @description The product's name in the request's language, else the next one there is. */
            product: components["schemas"]["QuoteProduct"] | null;
            /** Format: uuid */
            productId: string;
            quantity: number;
        };
        QuoteRequestPage: {
            items: components["schemas"]["QuoteRequest"][];
            nextCursor: string | null;
        };
        Region: {
            /** @description ISO 3166-2, such as EG-C for Cairo. */
            code: string;
            /** @description In the response language. */
            name: string;
        };
        /** @description Two Cairo days, both included; at most 366 days. */
        ReportPeriod: {
            /** Format: date */
            from: string;
            /** Format: date */
            to: string;
        };
        /** @description How the matching products spread over categories, brands and species, for the filters. */
        SearchFacets: {
            brands: {
                count: number;
                /** Format: uuid */
                id: string;
                name: string;
                slug: string;
            }[];
            categories: {
                count: number;
                /** Format: uuid */
                id: string;
                name: string;
                slug: string;
            }[];
            species: {
                code: string;
                count: number;
                name: string;
            }[];
        };
        SearchResult: {
            facets: components["schemas"]["SearchFacets"];
            /** @description A language code from GET /v1/languages. */
            language: string;
            limit: number;
            page: number;
            pageCount: number;
            products: {
                brand: {
                    /** Format: uuid */
                    id: string;
                    name: string;
                    slug: string;
                } | null;
                category: {
                    /** Format: uuid */
                    id: string;
                    name: string;
                    slug: string;
                };
                /** Format: uuid */
                id: string;
                /** @description The main image, if any. */
                image: string | null;
                /** @description The language of the text: the one asked for unless it fell back. */
                language: string;
                name: string;
                offers: {
                    /** @description The offers that pass, in the governorate if given. */
                    count: number;
                    /** @description The lowest unit price among them. */
                    fromPrice: components["schemas"]["Money"] | null;
                    /** @description Whether any of them has stock. */
                    inStock: boolean;
                };
                pack: {
                    quantity: number;
                    unitCode: string;
                    unitName: string;
                } | null;
                /** @description The address in `language`. */
                slug: string;
                speciesCodes: string[];
            }[];
            query: string | null;
            /** @enum {string} */
            sort: "relevance" | "price_asc" | "price_desc" | "newest";
            total: number;
        };
        Seller: {
            about: string | null;
            aboutLanguage: ("ar" | "en") | null;
            addressLine: string;
            city: string;
            commercialRegisterNumber: string;
            /** Format: date-time */
            createdAt: string;
            deliveryZones: components["schemas"]["DeliveryZone"][];
            /** Format: uuid */
            id: string;
            isPlatform: boolean;
            legalName: string;
            minOrderValue: components["schemas"]["Money"];
            name: string;
            regionCode: string;
            /** @description Your role on the team; null when staff look at it. */
            role: ("owner" | "member") | null;
            /** @description The staff-set score, 0 to 100, that ranks offers after stock and price. */
            score: number;
            /** @enum {string} */
            status: "pending" | "active" | "suspended" | "closed";
            taxNumber: string;
            vatRegisteredFrom: string | null;
            version: number;
        };
        SellerInvite: {
            /** Format: date-time */
            createdAt: string;
            /** Format: date-time */
            expiresAt: string;
            /** Format: uuid */
            id: string;
            /** @enum {string} */
            role: "owner" | "member";
        };
        SellerInviteCreated: {
            /** @description Shown once. Pass it to the person; after signing in they send it to POST /v1/seller-invites/accept. */
            code: string;
            /** Format: date-time */
            createdAt: string;
            /** Format: date-time */
            expiresAt: string;
            /** Format: uuid */
            id: string;
            /** @enum {string} */
            role: "owner" | "member";
        };
        SellerMember: {
            isYou: boolean;
            /** Format: date-time */
            joinedAt: string;
            /** @description The display name from their profile; null when they set none. */
            name: string | null;
            /** @enum {string} */
            role: "owner" | "member";
            /** Format: uuid */
            userId: string;
        };
        /** @description An offer as its seller and staff see it, stock included. */
        SellerOffer: {
            /** Format: date-time */
            createdAt: string;
            expiryFrom: string | null;
            expiryTo: string | null;
            /** Format: uuid */
            id: string;
            leadTimeDays: number;
            minOrderQuantity: number;
            note: string | null;
            noteLanguage: ("ar" | "en") | null;
            priceTiers: components["schemas"]["PriceTier"][];
            /** Format: uuid */
            productId: string;
            /** @description The governorates where buyers see the offer right now: none while the offer is paused or the seller is not active. */
            regionCodes: string[];
            /** Format: uuid */
            sellerId: string;
            /** @description The seller's status as this module last heard it; null before the first seller event arrived. */
            sellerStatus: ("pending" | "active" | "suspended" | "closed") | null;
            /** @enum {string} */
            status: "active" | "paused" | "withdrawn";
            stock: components["schemas"]["StockLevel"];
            unitPrice: components["schemas"]["Money"];
            /** Format: date-time */
            updatedAt: string;
            version: number;
        };
        SellerQuote: {
            cancelledBecause: ("request_cancelled" | "another_quote_accepted") | null;
            closedAt: string | null;
            /** Format: date-time */
            createdAt: string;
            deliveryFee: components["schemas"]["Money"] | null;
            /** Format: uuid */
            id: string;
            items: components["schemas"]["QuoteRequestItem"][];
            /** @description The current revision's lines. */
            lines: components["schemas"]["QuoteLine"][];
            /** @description What the reader may do now. */
            nextActions: ("submit" | "decline" | "withdraw" | "accept" | "reject")[];
            /** @description The store's note, as written. */
            note: string | null;
            noteLanguage: string | null;
            /** @description The order an accepted quote became. */
            orderId: string | null;
            /** @description How the reader may pay if accepting: the methods the store takes now (cod always, instapay once it has an address). Empty unless nextActions has accept. */
            paymentMethods: ("cod" | "instapay")[];
            /** @description The store's words for declining, or the buyer's for rejecting. */
            reason: string | null;
            request: components["schemas"]["QuoteRequestForSeller"];
            /** Format: uuid */
            requestId: string;
            /** @description How many times the store answered; 0 until it does. */
            revision: number;
            /** Format: uuid */
            sellerId: string;
            /** @description The store's name when the buyer asked. */
            sellerName: string;
            /**
             * @description requested until the store answers; submitted with prices (or declined); then withdrawn by the store, accepted or rejected by the buyer, expired when its time ran out, or cancelled with the request or when another quote was accepted.
             * @enum {string}
             */
            status: "requested" | "submitted" | "declined" | "withdrawn" | "accepted" | "rejected" | "expired" | "cancelled";
            submittedAt: string | null;
            /** @description What an order from the quote costs as quoted; null until answered. */
            totals: {
                deliveryFee: components["schemas"]["Money"];
                linesTotal: components["schemas"]["Money"];
                total: components["schemas"]["Money"];
            } | null;
            /** Format: date-time */
            updatedAt: string;
            validUntil: string | null;
            version: number;
        };
        SellerQuoteDetail: {
            cancelledBecause: ("request_cancelled" | "another_quote_accepted") | null;
            closedAt: string | null;
            /** Format: date-time */
            createdAt: string;
            /** @description The store's fee to the request's governorate, used when a quote names none. */
            defaultDeliveryFee: components["schemas"]["Money"] | null;
            deliveryFee: components["schemas"]["Money"] | null;
            /** Format: uuid */
            id: string;
            items: components["schemas"]["SellerQuoteItem"][];
            /** @description The current revision's lines. */
            lines: components["schemas"]["QuoteLine"][];
            /** @description What the reader may do now. */
            nextActions: ("submit" | "decline" | "withdraw" | "accept" | "reject")[];
            /** @description The store's note, as written. */
            note: string | null;
            noteLanguage: string | null;
            /** @description The order an accepted quote became. */
            orderId: string | null;
            /** @description How the reader may pay if accepting: the methods the store takes now (cod always, instapay once it has an address). Empty unless nextActions has accept. */
            paymentMethods: ("cod" | "instapay")[];
            /** @description The store's words for declining, or the buyer's for rejecting. */
            reason: string | null;
            request: components["schemas"]["QuoteRequestForSeller"];
            /** Format: uuid */
            requestId: string;
            /** @description How many times the store answered; 0 until it does. */
            revision: number;
            /** Format: uuid */
            sellerId: string;
            /** @description The store's name when the buyer asked. */
            sellerName: string;
            /**
             * @description requested until the store answers; submitted with prices (or declined); then withdrawn by the store, accepted or rejected by the buyer, expired when its time ran out, or cancelled with the request or when another quote was accepted.
             * @enum {string}
             */
            status: "requested" | "submitted" | "declined" | "withdrawn" | "accepted" | "rejected" | "expired" | "cancelled";
            submittedAt: string | null;
            /** @description What an order from the quote costs as quoted; null until answered. */
            totals: {
                deliveryFee: components["schemas"]["Money"];
                linesTotal: components["schemas"]["Money"];
                total: components["schemas"]["Money"];
            } | null;
            /** Format: date-time */
            updatedAt: string;
            validUntil: string | null;
            version: number;
        };
        SellerQuoteItem: {
            /** Format: uuid */
            id: string;
            /** @description The store's offer that can price the item; null when it has none delivering to the governorate. */
            offer: {
                /** @description Packs on hand that no order holds. */
                available: number;
                /** @description The offer's base price per pack. */
                listUnitPrice: components["schemas"]["Money"];
                minOrderQuantity: number;
                /** Format: uuid */
                offerId: string;
                tierMinQuantity: number | null;
                /** @description The offer's price per pack for the item's packs after tiers: the most the store may quote. */
                unitPrice: components["schemas"]["Money"];
            } | null;
            position: number;
            /** @description The product's name in the request's language, else the next one there is. */
            product: components["schemas"]["QuoteProduct"] | null;
            /** Format: uuid */
            productId: string;
            quantity: number;
        };
        SellerQuotePage: {
            items: components["schemas"]["SellerQuote"][];
            nextCursor: string | null;
        };
        SellerStatusChange: {
            /** Format: date-time */
            at: string;
            /** @enum {string} */
            fromStatus: "pending" | "active" | "suspended" | "closed";
            reason: string | null;
            /**
             * @description Staff decided, or a settlement rule did.
             * @enum {string}
             */
            source: "staff" | "settlement";
            /** @enum {string} */
            toStatus: "pending" | "active" | "suspended" | "closed";
        };
        Session: {
            /** @description Bearer token for about 15 minutes. */
            accessToken: string;
            /** Format: date-time */
            accessTokenExpiresAt: string;
            /** @description Single use: each refresh returns a new one. */
            refreshToken: string;
            /** Format: date-time */
            refreshTokenExpiresAt: string;
            user: components["schemas"]["Profile"];
        };
        /** @description The platform settings, one typed value each. defaultCommissionPercent is the rate a new seller agreement starts from. */
        Settings: {
            /** @description Days after delivery in which a buyer can open a defect claim. */
            claimWindowDays: number;
            defaultCommissionPercent: components["schemas"]["Percent"];
            /** @description Hours a seller has to accept or reject a new order before the orders desk flags it as late. */
            orderAcceptHours: number;
            /** @description Commission-free months a new seller gets; 0 ends the promotion. */
            promoMonths: number;
            /** @description Days after a seller's monthly statement is issued by which it is to be paid: the statement's due date. */
            settlementDueDays: number;
            /** @description Days after a settlement's due date before it counts as overdue. */
            settlementGraceDays: number;
            /** Format: date-time */
            updatedAt: string;
            /** @description The admin who last changed a setting. */
            updatedBy: string | null;
            /** @description Send it back with a change; a stale one answers 409. */
            version: number;
        };
        SettlementPayment: {
            /** @description A payment is positive, a reversal negative. */
            amount: components["schemas"]["Money"];
            /** Format: date-time */
            createdAt: string;
            /** Format: uuid */
            id: string;
            /**
             * @description payment: money the store paid; reversal: takes back a payment typed wrong.
             * @enum {string}
             */
            kind: "payment" | "reversal";
            /** @description null for a reversal. */
            method: ("instapay" | "bank_transfer" | "cash") | null;
            /** @description Why a reversal was needed. */
            reason: string | null;
            /** @description The Cairo day the money arrived; null for a reversal. */
            receivedOn: string | null;
            /**
             * Format: uuid
             * @description Staff only: the admin who recorded it (names from GET /v1/admin/users).
             */
            recordedBy?: string;
            reference: string | null;
            /** @description The reversal that took this payment back; null while it stands. */
            reversedBy: string | null;
            /** @description The payment a reversal takes back. */
            reversesPaymentId: string | null;
            /** Format: uuid */
            statementId: string;
        };
        SettlementRunQueued: {
            /**
             * @description A Cairo calendar month, yyyy-mm.
             * @example 2027-01
             */
            month: string;
            /** @description The sellers queued: those with order lines, claim credits or corrections waiting for a statement. */
            sellers: number;
        };
        SettlementStatement: {
            /** @description Signed: claim refunds' commission credited back and credit carried in (negative), staff corrections (either sign), and credit carried out to the next statement when the credits passed the commission (positive). */
            adjustmentsTotal: components["schemas"]["Money"];
            /** @description What is still due: total due less the paid total. */
            balance: components["schemas"]["Money"];
            /** @description The lines' commission as each order stored it, summed without rounding again. */
            commissionTotal: components["schemas"]["Money"];
            /**
             * Format: date
             * @description The Cairo day by which the store pays.
             */
            dueDate: string;
            /** Format: uuid */
            id: string;
            /** Format: date-time */
            issuedAt: string;
            lineCount: number;
            /**
             * @description A Cairo calendar month, yyyy-mm.
             * @example 2027-01
             */
            month: string;
            /** @description Unpaid after the due date and the grace days: the store is suspended for it. */
            overdue: boolean;
            /** @description When it was found overdue; kept once it is paid. */
            overdueAt: string | null;
            /** @description The payments recorded against it, less their reversals. */
            paidTotal: components["schemas"]["Money"];
            /** @description What the store sold on these lines. */
            salesTotal: components["schemas"]["Money"];
            /** Format: uuid */
            sellerId: string;
            /** @description The store name when the statement was issued. */
            sellerName: string;
            /**
             * @description open: money is due; settled: nothing is, or the payments cover it.
             * @enum {string}
             */
            status: "open" | "settled";
            /** @description Commission, adjustments and VAT: what the store pays; never below zero. */
            totalDue: components["schemas"]["Money"];
            vatAmount: components["schemas"]["Money"];
            /** @description The standard VAT rate of the issue day, charged on the commission and adjustments; null when no rate was on record, and the VAT is then zero. */
            vatPercent: components["schemas"]["Percent"] | null;
            /** @description Send it back with a payment or a reversal; grows with each. */
            version: number;
        };
        SettlementStatementDetail: {
            /** @description The claim credits, corrections and carried credit it took, oldest first. */
            adjustments: components["schemas"]["StatementAdjustment"][];
            /** @description Signed: claim refunds' commission credited back and credit carried in (negative), staff corrections (either sign), and credit carried out to the next statement when the credits passed the commission (positive). */
            adjustmentsTotal: components["schemas"]["Money"];
            /** @description What is still due: total due less the paid total. */
            balance: components["schemas"]["Money"];
            /** @description The lines' commission as each order stored it, summed without rounding again. */
            commissionTotal: components["schemas"]["Money"];
            /**
             * Format: date
             * @description The Cairo day by which the store pays.
             */
            dueDate: string;
            /** Format: uuid */
            id: string;
            /** Format: date-time */
            issuedAt: string;
            lineCount: number;
            /** @description Oldest closing first. */
            lines: components["schemas"]["SettlementStatementLine"][];
            /**
             * @description A Cairo calendar month, yyyy-mm.
             * @example 2027-01
             */
            month: string;
            /** @description Unpaid after the due date and the grace days: the store is suspended for it. */
            overdue: boolean;
            /** @description When it was found overdue; kept once it is paid. */
            overdueAt: string | null;
            /** @description The payments recorded against it, less their reversals. */
            paidTotal: components["schemas"]["Money"];
            /** @description Payments and reversals recorded against it, oldest first. */
            payments: components["schemas"]["SettlementPayment"][];
            /** @description What the store sold on these lines. */
            salesTotal: components["schemas"]["Money"];
            /** Format: uuid */
            sellerId: string;
            /** @description The store name when the statement was issued. */
            sellerName: string;
            /**
             * @description open: money is due; settled: nothing is, or the payments cover it.
             * @enum {string}
             */
            status: "open" | "settled";
            /** @description Commission, adjustments and VAT: what the store pays; never below zero. */
            totalDue: components["schemas"]["Money"];
            vatAmount: components["schemas"]["Money"];
            /** @description The standard VAT rate of the issue day, charged on the commission and adjustments; null when no rate was on record, and the VAT is then zero. */
            vatPercent: components["schemas"]["Percent"] | null;
            /** @description Send it back with a payment or a reversal; grows with each. */
            version: number;
        };
        SettlementStatementLine: {
            /**
             * Format: date-time
             * @description When the order closed, its claim window over: the statement of that month bills it, or the next one when it arrived after that month's statement.
             */
            closedAt: string;
            /** @description The commission on the line total, rounded to the piastre when the order was placed. */
            commissionAmount: components["schemas"]["Money"];
            commissionPercent: components["schemas"]["Percent"];
            commissionSource: components["schemas"]["CommissionSource"];
            /** Format: date-time */
            deliveredAt: string;
            lineTotal: components["schemas"]["Money"];
            /** Format: uuid */
            orderId: string;
            /** Format: uuid */
            orderLineId: string;
            orderNumber: string;
            /** Format: uuid */
            productId: string;
            quantity: number;
            /** @description The price charged per pack. */
            unitPrice: components["schemas"]["Money"];
        };
        SettlementStatementPage: {
            items: components["schemas"]["SettlementStatement"][];
            nextCursor: string | null;
        };
        Species: {
            /** @description Such as dog or poultry. */
            code: string;
            /** Format: uuid */
            id: string;
            /** @description The language of the text: the one asked for unless it fell back. */
            language: string;
            name: string;
        };
        StatementAdjustment: {
            /** @description Signed, whole piastres: a credit to the store is negative. */
            amount: components["schemas"]["Money"];
            /** @description For credit carried in: the statement it was carried out of. */
            carriedFromStatementId: string | null;
            claim: components["schemas"]["StatementClaimCredit"] | null;
            /** Format: uuid */
            id: string;
            /**
             * @description claim_refund: the commission on a closed claim's refund, credited back; correction: an amount staff set with their reason; carried_credit: credit a statement could not use, carried out of it (positive) and into the next one (negative).
             * @enum {string}
             */
            kind: "claim_refund" | "correction" | "carried_credit";
            /** @description Staff's words for a correction. */
            reason: string | null;
            /**
             * Format: date-time
             * @description The statement of this month, or the seller's next one, takes it.
             */
            recordedAt: string;
            /** @description Staff only: the admin who set a correction (names from GET /v1/admin/users); null for the system. */
            recordedBy?: string | null;
            /** Format: uuid */
            sellerId: string;
            /** @description null while it waits for a statement. */
            statementId: string | null;
        };
        StatementAdjustmentPage: {
            items: components["schemas"]["StatementAdjustment"][];
            nextCursor: string | null;
        };
        StatementClaimCredit: {
            /** Format: uuid */
            claimId: string;
            claimNumber: string;
            /** @description The percent the order line froze, credited back on the refund. */
            commissionPercent: components["schemas"]["Percent"];
            orderNumber: string;
            /** @description What the store refunded the buyer. */
            refundAmount: components["schemas"]["Money"];
        };
        StockLevel: {
            /** @description onHand minus reserved: what buyers can order. */
            available: number;
            /** @description The weighted cost of own stock; null for marketplace sellers. */
            averageCost: components["schemas"]["Money"] | null;
            lowStockThreshold: number;
            /** @description Packs on the shelf. */
            onHand: number;
            /** @description Packs checkouts hold. */
            reserved: number;
        };
        /** @description One delivery of the platform's own stock into an offer; never changed. */
        StockReceipt: {
            /** @description The weighted average cost right after. */
            averageCostAfter: components["schemas"]["Money"];
            /** Format: date-time */
            createdAt: string;
            /** Format: uuid */
            id: string;
            /** Format: uuid */
            offerId: string;
            /** @description Packs on hand right after the receipt. */
            onHandAfter: number;
            /** @description Packs received. */
            quantity: number;
            /** @description YYYY-MM-DD. */
            receivedOn: string;
            /**
             * Format: uuid
             * @description The staff member; names at GET /v1/admin/users.
             */
            recordedBy: string;
            reference: string | null;
            unitCost: components["schemas"]["Money"];
        };
        StopWords: {
            /** @description A language code from GET /v1/languages. */
            language: string;
            words: {
                /** @description What the word becomes in the index. */
                stem: string;
                word: string;
            }[];
        };
        StoreSalesReport: {
            /** @description Every day of the period, oldest first, with zeros on days without orders. */
            days: {
                /** @description Orders closed: delivered and past the claim window. */
                closedOrders: number;
                /** @description The commission stored on the orders closed. */
                commission: components["schemas"]["Money"];
                /** Format: date */
                day: string;
                /** @description The lines of the orders placed, without delivery fees, whatever became of them. */
                gmv: components["schemas"]["Money"];
                /** @description The lines of the orders closed. */
                netSales: components["schemas"]["Money"];
                /** @description Orders placed. */
                orders: number;
            }[];
            period: components["schemas"]["ReportPeriod"];
            totals: {
                /** @description GMV over the orders placed, to the piastre; null without orders. */
                averageOrderValue: components["schemas"]["Money"] | null;
                /** @description Orders closed: delivered and past the claim window. */
                closedOrders: number;
                /** @description The commission stored on the orders closed. */
                commission: components["schemas"]["Money"];
                /** @description The lines of the orders placed, without delivery fees, whatever became of them. */
                gmv: components["schemas"]["Money"];
                /** @description The lines of the orders closed. */
                netSales: components["schemas"]["Money"];
                /** @description Orders placed. */
                orders: number;
            };
        };
        StoreTopProducts: {
            period: components["schemas"]["ReportPeriod"];
            products: {
                gmv: components["schemas"]["Money"];
                language: string | null;
                /** @description The product's name in the response language, else the default language, else any. */
                name: string | null;
                orders: number;
                /** Format: uuid */
                productId: string;
                /** @description Packs ordered. */
                quantity: number;
                /** @description Views of the product's page in the period. The page is shared, so every store selling the product sees the same count. */
                views: number;
            }[];
        };
        SynonymGroup: {
            /** Format: date-time */
            createdAt: string;
            /** Format: uuid */
            id: string;
            /** @description A language code from GET /v1/languages. */
            language: string;
            words: {
                /** @description What the word becomes in the index. */
                stem: string;
                word: string;
            }[];
        };
        TaxCategory: {
            /** @description Today's rate in Cairo; null before the category's first period. */
            currentPercent: components["schemas"]["Percent"] | null;
            /**
             * @description standard (14%), exempt (vaccines, drugs, most fodder) or reduced (5%, some equipment).
             * @enum {string}
             */
            taxCategory: "standard" | "exempt" | "reduced";
        };
        TaxRate: {
            /** Format: date-time */
            createdAt: string;
            /** @description The admin who added it; null for the launch rates. */
            createdBy: string | null;
            /** @description The first day it no longer applies; null for the current period. */
            endsAt: string | null;
            /** Format: uuid */
            id: string;
            /**
             * Format: date
             * @description The first day the rate applies.
             */
            startsAt: string;
            /**
             * @description standard (14%), exempt (vaccines, drugs, most fodder) or reduced (5%, some equipment).
             * @enum {string}
             */
            taxCategory: "standard" | "exempt" | "reduced";
            vatPercent: components["schemas"]["Percent"];
        };
        TestMessageResult: {
            deliveries: components["schemas"]["Delivery"][];
        };
        UploadPolicy: {
            /** Format: date-time */
            expiresAt: string;
            /** @description Form fields to send before the file field, exactly as given. */
            fields: {
                [key: string]: string;
            };
            /** @description Send it to the route that attaches the file once the upload is done. */
            key: string;
            maxBytes: number;
            /** @description POST a multipart form here. */
            url: string;
        };
        /** @description A display name, for staff screens. */
        UserName: {
            /** Format: uuid */
            id: string;
            name: string | null;
        };
        Verification: {
            /** @description Every step, oldest first. */
            changes: {
                /** Format: date-time */
                at: string;
                /** @enum {string} */
                fromStatus: "unverified" | "pending" | "verified" | "rejected";
                /** @description Staff's reason for a rejection. */
                reason: string | null;
                /**
                 * @description The buyer asked, or staff decided.
                 * @enum {string}
                 */
                source: "buyer" | "staff";
                /** @enum {string} */
                toStatus: "unverified" | "pending" | "verified" | "rejected";
            }[];
            /** @enum {string} */
            status: "unverified" | "pending" | "verified" | "rejected";
        };
        VerificationDocument: {
            contentType: string;
            /** Format: date-time */
            createdAt: string;
            /** Format: uuid */
            id: string;
            /** @enum {string} */
            kind: "commercial_register" | "tax_card" | "practice_licence" | "other";
            sizeBytes: number;
        };
        WhatsAppTemplate: {
            /** @description Meta's language code, such as ar_EG or en_US. */
            languageCode: string;
            /** @description The message's values the template's placeholders take, in order. */
            parameters: string[];
            /** @enum {string} */
            reviewStatus: "pending" | "approved" | "rejected";
            /** @description The template's name at Meta. */
            templateName: string;
        };
        /** @description The Meta template that carries this translation on WhatsApp. */
        WhatsAppTemplateInput: {
            /** @description Meta's language code, such as ar_EG or en_US. */
            languageCode: string;
            /** @description The message's values the template's placeholders take, in order. */
            parameters: string[];
            /** @enum {string} */
            reviewStatus: "pending" | "approved" | "rejected";
            /** @description The template's name at Meta. */
            templateName: string;
        };
    };
    responses: never;
    parameters: never;
    requestBodies: never;
    headers: never;
    pathItems: never;
}
export type $defs = Record<string, never>;
export interface operations {
    "adminAnalytics.replay": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Replayed. */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AnalyticsReplay"];
                };
            };
        };
    };
    "adminAnalytics.status": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The status. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AnalyticsStatus"];
                };
            };
        };
    };
    "adminAuditLog.list": {
        parameters: {
            query?: {
                actorId?: string;
                /** @description The previous page's nextCursor. */
                before?: string;
                entityId?: string;
                entityType?: string;
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
                limit?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description One page of entries. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        entries: components["schemas"]["AuditEntry"][];
                        /** @description Send as `before` for older entries; null on the last page. */
                        nextCursor: string | null;
                    };
                };
            };
        };
    };
    "adminDuplicates.list": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
                limit?: number;
                /** @description Pairs scoring below this are left out. 0 to 1. */
                minScore?: number;
                page?: number;
                /** @description Only pairs with this product on either side. */
                productId?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description A page of pairs. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        limit: number;
                        page: number;
                        /** @description Best score first. */
                        pairs: components["schemas"]["DuplicatePair"][];
                        /** @description Pairs over minScore in all. */
                        total: number;
                    };
                };
            };
        };
    };
    "adminDuplicates.dismiss": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                otherId: string;
                productId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Dismissed. */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    "adminDuplicates.restore": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                otherId: string;
                productId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Restored. */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    "adminCsv.exportProducts": {
        parameters: {
            query?: {
                brandId?: string;
                categoryId?: string;
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
                /** @description The languages to write columns for, comma separated, such as ar,en; every active language when left out. */
                languages?: string;
                manufacturerId?: string;
                /** @description Only products with no text in this language: the file for a translator. */
                missingLanguage?: string;
                q?: string;
                speciesCode?: string;
                status?: "draft" | "published";
                /** @description The header line only: an empty file to fill in. */
                template?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The file. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "text/csv": string;
                };
            };
        };
    };
    "adminCsv.exportTerms": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
                /** @description The languages to write columns for, comma separated, such as ar,en; every active language when left out. */
                languages?: string;
                /** @description The header line only: an empty file to fill in. */
                template?: string;
            };
            header?: never;
            path: {
                /** @description The kind of term. Categories have a parent, a position, a description and a slug per language; brands a slug; species and pack units a code. */
                kind: "categories" | "brands" | "manufacturers" | "species" | "active-ingredients" | "pack-units";
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The file. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "text/csv": string;
                };
            };
        };
    };
    "adminCsv.listImageFetches": {
        parameters: {
            query?: {
                cursor?: string;
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
                limit?: number;
                productId?: string;
                status?: "queued" | "done" | "failed";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description A page of fetches. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @description Newest first. */
                        fetches: components["schemas"]["ImageFetch"][];
                        nextCursor: string | null;
                    };
                };
            };
        };
    };
    "adminCsv.importProducts": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /**
                     * @description validate runs every row and changes nothing; apply writes them all, or nothing when any row fails.
                     * @default apply
                     * @enum {string}
                     */
                    mode?: "apply" | "validate";
                    /** @description The key POST /v1/uploads gave for a catalog_import, once the file is uploaded. */
                    uploadKey: string;
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description What the import did, or would do. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CatalogImportResult"];
                };
            };
        };
    };
    "adminCsv.importTerms": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                /** @description The kind of term. Categories have a parent, a position, a description and a slug per language; brands a slug; species and pack units a code. */
                kind: "categories" | "brands" | "manufacturers" | "species" | "active-ingredients" | "pack-units";
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /**
                     * @description validate runs every row and changes nothing; apply writes them all, or nothing when any row fails.
                     * @default apply
                     * @enum {string}
                     */
                    mode?: "apply" | "validate";
                    /** @description The key POST /v1/uploads gave for a catalog_import, once the file is uploaded. */
                    uploadKey: string;
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description What the import did, or would do. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CatalogImportResult"];
                };
            };
        };
    };
    "adminTerms.loadLaunchTerms": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description How many were created. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["LaunchTermsResult"];
                };
            };
        };
    };
    "adminProductRequests.list": {
        parameters: {
            query?: {
                cursor?: string;
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
                limit?: number;
                sellerId?: string;
                status?: "open" | "approved" | "rejected" | "withdrawn";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description A page of requests. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @description Send as cursor for the next page. */
                        nextCursor: string | null;
                        /** @description Newest first. */
                        requests: components["schemas"]["ProductRequest"][];
                    };
                };
            };
        };
    };
    "adminProductRequests.get": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The request. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ProductRequest"];
                };
            };
        };
    };
    "adminProductRequests.approve": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description Else, the draft to create from the request; it takes the request's photos. */
                    product?: {
                        barcode?: string | null;
                        brandId?: string | null;
                        /** Format: uuid */
                        categoryId: string;
                        /**
                         * @description otc unless the product is a regulated item.
                         * @enum {string}
                         */
                        dispensingClass?: "otc" | "prescription" | "controlled";
                        /** @description Replaces the list when given, in pack order. */
                        ingredients?: components["schemas"]["ProductIngredientInput"][];
                        manufacturerId?: string | null;
                        /** @description With packUnitCode: the pack size, such as 100 ml. Needed to publish. */
                        packQuantity?: number | null;
                        /** @description A pack unit code. */
                        packUnitCode?: string | null;
                        /** @description Replaces the list when given. */
                        speciesCodes?: string[];
                        /** @enum {string} */
                        storageClass?: "ambient" | "chilled" | "frozen";
                        /** @description A tax category from GET /v1/admin/tax-rates. */
                        taxCategory?: string;
                        /** @description Keyed by language code. */
                        translations: {
                            [key: string]: components["schemas"]["ProductTranslationInput"];
                        };
                    };
                    /**
                     * Format: uuid
                     * @description The product the request is about, when the catalog has it.
                     */
                    productId?: string;
                    /** @description The version you read; 409 when it changed since. */
                    version: number;
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The request and the product. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ProductRequestApproval"];
                };
            };
        };
    };
    "adminProductRequests.reject": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description What the seller reads. */
                    reason: string;
                    /** @description The version you read; 409 when it changed since. */
                    version: number;
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The request, rejected. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ProductRequest"];
                };
            };
        };
    };
    "adminProducts.list": {
        parameters: {
            query?: {
                brandId?: string;
                categoryId?: string;
                cursor?: string;
                /** @description Up to 100 product ids, comma-separated: the products another screen points at, such as offers. */
                ids?: string;
                includeDeleted?: string;
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
                limit?: number;
                manufacturerId?: string;
                /** @description Only products with no text in this language. */
                missingLanguage?: string;
                /** @description A piece of a name in any language, or a whole barcode. */
                q?: string;
                speciesCode?: string;
                status?: "draft" | "published";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description A page of products. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @description Send as cursor for the next page. */
                        nextCursor: string | null;
                        /** @description Newest first. */
                        products: components["schemas"]["CatalogProduct"][];
                    };
                };
            };
        };
    };
    "adminProducts.create": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    barcode?: string | null;
                    brandId?: string | null;
                    /** Format: uuid */
                    categoryId: string;
                    /**
                     * @description otc unless the product is a regulated item.
                     * @enum {string}
                     */
                    dispensingClass?: "otc" | "prescription" | "controlled";
                    /** @description Replaces the list when given, in pack order. */
                    ingredients?: components["schemas"]["ProductIngredientInput"][];
                    manufacturerId?: string | null;
                    /** @description With packUnitCode: the pack size, such as 100 ml. Needed to publish. */
                    packQuantity?: number | null;
                    /** @description A pack unit code. */
                    packUnitCode?: string | null;
                    /** @description Replaces the list when given. */
                    speciesCodes?: string[];
                    /** @enum {string} */
                    storageClass?: "ambient" | "chilled" | "frozen";
                    /** @description A tax category from GET /v1/admin/tax-rates. */
                    taxCategory?: string;
                    /** @description Keyed by language code. */
                    translations: {
                        [key: string]: components["schemas"]["ProductTranslationInput"];
                    };
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The product. */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CatalogProduct"];
                };
            };
        };
    };
    "adminProducts.get": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The product. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CatalogProduct"];
                };
            };
        };
    };
    "adminProducts.update": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    barcode?: string | null;
                    brandId?: string | null;
                    /** Format: uuid */
                    categoryId?: string;
                    /**
                     * @description otc unless the product is a regulated item.
                     * @enum {string}
                     */
                    dispensingClass?: "otc" | "prescription" | "controlled";
                    /** @description Replaces the list when given, in pack order. */
                    ingredients?: components["schemas"]["ProductIngredientInput"][];
                    manufacturerId?: string | null;
                    /** @description With packUnitCode: the pack size, such as 100 ml. Needed to publish. */
                    packQuantity?: number | null;
                    /** @description A pack unit code. */
                    packUnitCode?: string | null;
                    /** @description Replaces the list when given. */
                    speciesCodes?: string[];
                    /** @enum {string} */
                    storageClass?: "ambient" | "chilled" | "frozen";
                    /** @description A tax category from GET /v1/admin/tax-rates. */
                    taxCategory?: string;
                    /** @description The languages to write; the rest keep their rows. */
                    translations?: {
                        [key: string]: components["schemas"]["ProductTranslationInput"];
                    };
                    /** @description The version you read; 409 when it changed since. */
                    version: number;
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The product as it is now. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CatalogProduct"];
                };
            };
        };
    };
    "adminProducts.remove": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The product as it was, with deletedAt. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CatalogProduct"];
                };
            };
        };
    };
    "adminProducts.reorderImages": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description Every image of the product, once each, in the new order. */
                    imageIds: string[];
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The product with its images. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CatalogProduct"];
                };
            };
        };
    };
    "adminProducts.attachImage": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description The key POST /v1/uploads gave for a product_image, once uploaded. */
                    uploadKey: string;
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The product with its images. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CatalogProduct"];
                };
            };
        };
    };
    "adminProducts.removeImage": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                id: string;
                imageId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The product with its images. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CatalogProduct"];
                };
            };
        };
    };
    "adminProducts.merge": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /**
                     * Format: uuid
                     * @description The product to fold into this one; it ends deleted, pointing here.
                     */
                    duplicateId: string;
                    /** @description The duplicate's version you read; 409 when it changed since. */
                    duplicateVersion: number;
                    /** @description The version you read; 409 when it changed since. */
                    version: number;
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Both products as they are now. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ProductMergeResult"];
                };
            };
        };
    };
    "adminProducts.publish": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description The version you read; 409 when it changed since. */
                    version: number;
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The product, published. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CatalogProduct"];
                };
            };
        };
    };
    "adminProducts.unpublish": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description The version you read; 409 when it changed since. */
                    version: number;
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The product, a draft again. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CatalogProduct"];
                };
            };
        };
    };
    "adminTerms.list": {
        parameters: {
            query?: {
                /** @description Categories and brands: also the deleted ones. */
                includeDeleted?: string;
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
                /** @description Only terms with no text in this language. */
                missingLanguage?: string;
                /** @description Categories: one parent's children. */
                parentId?: string;
                /** @description A piece of a name in any language, or of the code. */
                q?: string;
                /** @description Categories: the top level only. */
                topLevel?: string;
            };
            header?: never;
            path: {
                /** @description The kind of term. Categories have a parent, a position, a description and a slug per language; brands a slug; species and pack units a code. */
                kind: "categories" | "brands" | "manufacturers" | "species" | "active-ingredients" | "pack-units";
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The terms. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        terms: components["schemas"]["CatalogTerm"][];
                    };
                };
            };
        };
    };
    "adminTerms.create": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                /** @description The kind of term. Categories have a parent, a position, a description and a slug per language; brands a slug; species and pack units a code. */
                kind: "categories" | "brands" | "manufacturers" | "species" | "active-ingredients" | "pack-units";
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description Species and pack units: a short stable code, such as dog or box. */
                    code?: string;
                    /** @description Categories: a top-level category, or null for the top level. */
                    parentId?: string | null;
                    /** @description Categories: the order among siblings, lowest first. */
                    position?: number;
                    /** @description Keyed by language code. */
                    translations: {
                        [key: string]: components["schemas"]["CatalogTermTranslationInput"];
                    };
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The term. */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CatalogTerm"];
                };
            };
        };
    };
    "adminTerms.get": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                id: string;
                /** @description The kind of term. Categories have a parent, a position, a description and a slug per language; brands a slug; species and pack units a code. */
                kind: "categories" | "brands" | "manufacturers" | "species" | "active-ingredients" | "pack-units";
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The term. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CatalogTerm"];
                };
            };
        };
    };
    "adminTerms.update": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                id: string;
                /** @description The kind of term. Categories have a parent, a position, a description and a slug per language; brands a slug; species and pack units a code. */
                kind: "categories" | "brands" | "manufacturers" | "species" | "active-ingredients" | "pack-units";
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    parentId?: string | null;
                    /** @description Categories: the order among siblings, lowest first. */
                    position?: number;
                    /** @description The languages to write; the rest keep their rows. */
                    translations?: {
                        [key: string]: components["schemas"]["CatalogTermTranslationInput"];
                    };
                    /** @description The version you read; 409 when it changed since. */
                    version: number;
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The term as it is now. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CatalogTerm"];
                };
            };
        };
    };
    "adminTerms.remove": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                id: string;
                /** @description The kind of term. Categories have a parent, a position, a description and a slug per language; brands a slug; species and pack units a code. */
                kind: "categories" | "brands" | "manufacturers" | "species" | "active-ingredients" | "pack-units";
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The term as it was, with deletedAt. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CatalogTerm"];
                };
            };
        };
    };
    "adminClaims.list": {
        parameters: {
            query?: {
                /** @description The nextCursor of the previous page. */
                cursor?: string;
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
                limit?: number;
                organizationId?: string;
                sellerId?: string;
                /** @description open: waiting for the store; resolved: answered, the buyer may still dispute; disputed: with staff; closed: decided for good (an answer whose dispute time passed counts as closed). */
                status?: "open" | "resolved" | "disputed" | "closed" | "withdrawn";
                /** @description true: open claims the store did not answer in its time. */
                unanswered?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description A page of claims. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ClaimPage"];
                };
            };
        };
    };
    "adminClaims.get": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                claimId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The claim. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ClaimDetail"];
                };
            };
        };
    };
    "adminClaims.decide": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                claimId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ClaimDecision"];
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The claim. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ClaimDetail"];
                };
            };
        };
    };
    "adminClaims.photoUrl": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                claimId: string;
                photoId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The link. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ClaimPhotoUrl"];
                };
            };
        };
    };
    "adminFeatures.list": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Every switch, with who last flipped it. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        switches: components["schemas"]["FeatureSwitch"][];
                    };
                };
            };
        };
    };
    "adminFeatures.set": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                key: "buyer_verification" | "sms_otp" | "quotes" | "social_login";
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    enabled: boolean;
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The switch as it is now. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FeatureSwitch"];
                };
            };
        };
    };
    "adminNotifications.listDeliveries": {
        parameters: {
            query?: {
                /** @description The previous page's nextCursor. */
                before?: string;
                /** @description How a message goes out: sms, whatsapp or email. */
                channel?: "sms" | "whatsapp" | "email";
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
                limit?: number;
                status?: "queued" | "sending" | "sent" | "failed" | "skipped";
                templateKey?: "seller_approved" | "seller_suspended" | "seller_reinstated" | "seller_closed" | "buyer_verified" | "buyer_verification_rejected" | "stock_low" | "test_message" | "order_placed" | "order_overdue" | "order_cancelled_by_buyer" | "order_changed_by_staff" | "payment_proof_submitted" | "payment_refund_due" | "order_accepted" | "order_rejected" | "order_shipped" | "order_delivered" | "order_delivery_failed" | "order_cancelled" | "payment_confirmed" | "payment_proof_rejected" | "payment_refunded" | "settlement_issued" | "settlement_overdue" | "settlement_payment_recorded" | "settlement_payment_reversed" | "quote_requested" | "quote_closed" | "quote_submitted" | "quote_declined" | "quote_withdrawn" | "claim_opened" | "claim_resolved" | "claim_disputed" | "claim_decided" | "claim_withdrawn";
                userId?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description One page of deliveries. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        deliveries: components["schemas"]["Delivery"][];
                        /** @description Send as `before` for older deliveries; null on the last page. */
                        nextCursor: string | null;
                    };
                };
            };
        };
    };
    "adminNotifications.getDelivery": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                deliveryId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The delivery. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Delivery"];
                };
            };
        };
    };
    "adminNotifications.retry": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                deliveryId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The delivery, queued. */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Delivery"];
                };
            };
        };
    };
    "adminNotifications.list": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The templates, by key. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        templates: components["schemas"]["NotificationTemplate"][];
                    };
                };
            };
        };
    };
    "adminNotifications.get": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                key: "seller_approved" | "seller_suspended" | "seller_reinstated" | "seller_closed" | "buyer_verified" | "buyer_verification_rejected" | "stock_low" | "test_message" | "order_placed" | "order_overdue" | "order_cancelled_by_buyer" | "order_changed_by_staff" | "payment_proof_submitted" | "payment_refund_due" | "order_accepted" | "order_rejected" | "order_shipped" | "order_delivered" | "order_delivery_failed" | "order_cancelled" | "payment_confirmed" | "payment_proof_rejected" | "payment_refunded" | "settlement_issued" | "settlement_overdue" | "settlement_payment_recorded" | "settlement_payment_reversed" | "quote_requested" | "quote_closed" | "quote_submitted" | "quote_declined" | "quote_withdrawn" | "claim_opened" | "claim_resolved" | "claim_disputed" | "claim_decided" | "claim_withdrawn";
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The template. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["NotificationTemplate"];
                };
            };
        };
    };
    "adminNotifications.update": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                key: "seller_approved" | "seller_suspended" | "seller_reinstated" | "seller_closed" | "buyer_verified" | "buyer_verification_rejected" | "stock_low" | "test_message" | "order_placed" | "order_overdue" | "order_cancelled_by_buyer" | "order_changed_by_staff" | "payment_proof_submitted" | "payment_refund_due" | "order_accepted" | "order_rejected" | "order_shipped" | "order_delivered" | "order_delivery_failed" | "order_cancelled" | "payment_confirmed" | "payment_proof_rejected" | "payment_refunded" | "settlement_issued" | "settlement_overdue" | "settlement_payment_recorded" | "settlement_payment_reversed" | "quote_requested" | "quote_closed" | "quote_submitted" | "quote_declined" | "quote_withdrawn" | "claim_opened" | "claim_resolved" | "claim_disputed" | "claim_decided" | "claim_withdrawn";
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    channels: ("sms" | "whatsapp" | "email")[];
                    description?: string;
                    enabled: boolean;
                    /** @description Every translation the template keeps, keyed by language code: one left out is removed. */
                    translations: {
                        [key: string]: components["schemas"]["NotificationTemplateTranslationInput"];
                    };
                    /** @description The version read; 409 when stale. */
                    version: number;
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The template as saved. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["NotificationTemplate"];
                };
            };
        };
    };
    "adminNotifications.preview": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                key: "seller_approved" | "seller_suspended" | "seller_reinstated" | "seller_closed" | "buyer_verified" | "buyer_verification_rejected" | "stock_low" | "test_message" | "order_placed" | "order_overdue" | "order_cancelled_by_buyer" | "order_changed_by_staff" | "payment_proof_submitted" | "payment_refund_due" | "order_accepted" | "order_rejected" | "order_shipped" | "order_delivered" | "order_delivery_failed" | "order_cancelled" | "payment_confirmed" | "payment_proof_rejected" | "payment_refunded" | "settlement_issued" | "settlement_overdue" | "settlement_payment_recorded" | "settlement_payment_reversed" | "quote_requested" | "quote_closed" | "quote_submitted" | "quote_declined" | "quote_withdrawn" | "claim_opened" | "claim_resolved" | "claim_disputed" | "claim_decided" | "claim_withdrawn";
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    language: string;
                    /** @description Values for the text; the message kind's samples fill the rest. */
                    values?: {
                        [key: string]: string | number;
                    };
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The rendered text. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MessagePreview"];
                };
            };
        };
    };
    "adminNotifications.sendTest": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description The channels to try; the test template's own when left out. */
                    channels?: ("sms" | "whatsapp" | "email")[];
                    /** Format: uuid */
                    userId: string;
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The deliveries queued or skipped. */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TestMessageResult"];
                };
            };
        };
    };
    "adminOffers.list": {
        parameters: {
            query?: {
                cursor?: string;
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
                limit?: number;
                productId?: string;
                sellerId?: string;
                status?: "active" | "paused" | "withdrawn";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description One page of offers. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @description Pass as cursor for the next page. */
                        nextCursor: string | null;
                        offers: components["schemas"]["SellerOffer"][];
                    };
                };
            };
        };
    };
    "adminOffers.get": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                offerId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The offer. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SellerOffer"];
                };
            };
        };
    };
    "adminOrders.list": {
        parameters: {
            query?: {
                /** @description The nextCursor of the previous page. */
                cursor?: string;
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
                limit?: number;
                /** @description An order number such as 1042-1, or a checkout number such as 1042 for every order of the checkout. */
                number?: string;
                organizationId?: string;
                /** @description Late orders only: waiting for the seller too long (not_accepted), accepted and past the lead time (not_shipped), or either (any). */
                overdue?: "not_accepted" | "not_shipped" | "any";
                /** @description A Cairo calendar day, included. */
                placedFrom?: string;
                /** @description A Cairo calendar day, included. */
                placedTo?: string;
                sellerId?: string;
                status?: "placed" | "accepted" | "rejected" | "shipped" | "delivered" | "delivery_failed" | "cancelled" | "closed";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description A page of orders. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["OrderSummaryPage"];
                };
            };
        };
    };
    "adminOrders.get": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                orderId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The order. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Order"];
                };
            };
        };
    };
    "adminOrders.invoice": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                orderId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The invoice. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["OrderInvoice"];
                };
            };
        };
    };
    "adminPayments.get": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                orderId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The payment. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Payment"];
                };
            };
        };
    };
    "adminPayments.confirm": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                orderId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description The version of the payment the caller read; a stale one answers 409. */
                    version: number;
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The payment after the step. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Payment"];
                };
            };
        };
    };
    "adminPayments.proofFile": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                orderId: string;
                proofId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The link. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PaymentProofFileUrl"];
                };
            };
        };
    };
    "adminPayments.rejectProof": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                orderId: string;
                proofId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description Why the proof does not show the money; the buyer reads it. */
                    reason: string;
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The payment after the step. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Payment"];
                };
            };
        };
    };
    "adminPayments.refund": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                orderId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description The reference of the transfer that gave the money back, up to 100 characters. */
                    reference?: string | null;
                    /** @description The version of the payment the caller read; a stale one answers 409. */
                    version: number;
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The payment after the step. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Payment"];
                };
            };
        };
    };
    "adminOrders.changeStatus": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                orderId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description Shipping only. */
                    courierName?: string;
                    /** @description Why staff took the step; kept in the history and the audit log. */
                    reason: string;
                    /**
                     * @description The status to move the order to.
                     * @enum {string}
                     */
                    status: "accepted" | "rejected" | "shipped" | "delivered" | "delivery_failed" | "cancelled";
                    /** @description Shipping only. */
                    trackingNumber?: string;
                    /** @description The version of the order the caller read; a stale one answers 409. */
                    version: number;
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The order after the step. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Order"];
                };
            };
        };
    };
    "adminOrganizations.list": {
        parameters: {
            query?: {
                buyerType?: "clinic" | "pet_shop" | "farm" | "consumer";
                cursor?: string;
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
                limit?: number;
                /** @description Part of the name, or the whole tax number. */
                q?: string;
                status?: "active" | "blocked";
                verificationStatus?: "unverified" | "pending" | "verified" | "rejected";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description A page. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AdminOrganizationPage"];
                };
            };
        };
    };
    "adminOrganizations.get": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                organizationId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The organization. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AdminOrganization"];
                };
            };
        };
    };
    "adminOrganizations.block": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                organizationId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description Why; the organization's members read it. */
                    reason: string;
                    /** @description The version you read; 409 when it changed since. */
                    version: number;
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The organization, blocked. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AdminOrganization"];
                };
            };
        };
    };
    "adminVerifications.listDocuments": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                organizationId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The documents, oldest first. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        documents: components["schemas"]["VerificationDocument"][];
                    };
                };
            };
        };
    };
    "adminVerifications.downloadUrl": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                documentId: string;
                organizationId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The link. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DownloadUrl"];
                };
            };
        };
    };
    "adminOrganizations.unblock": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                organizationId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description For staff only. */
                    reason?: string;
                    /** @description The version you read; 409 when it changed since. */
                    version: number;
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The organization, active. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AdminOrganization"];
                };
            };
        };
    };
    "adminVerifications.decide": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                organizationId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @enum {string} */
                    decision: "verified" | "rejected";
                    /** @description Required for a rejection; the buyer sees it. */
                    reason?: string;
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The verification as it is now. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Verification"];
                };
            };
        };
    };
    "adminPayments.list": {
        parameters: {
            query?: {
                /** @description The nextCursor of the previous page. */
                cursor?: string;
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
                limit?: number;
                method?: "cod" | "instapay";
                organizationId?: string;
                /** @description true: the platform store's payments, which staff confirm; false: the sellers'. */
                ownStock?: string;
                /** @description true: payments with a proof waiting for review; false: without one. */
                proofSubmitted?: string;
                sellerId?: string;
                status?: "pending" | "confirmed" | "failed" | "refund_due" | "refunded";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description A page of payments. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PaymentPage"];
                };
            };
        };
    };
    "adminQuotes.list": {
        parameters: {
            query?: {
                /** @description The nextCursor of the previous page. */
                cursor?: string;
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
                limit?: number;
                organizationId?: string;
                /** @description Requests that asked this store. */
                sellerId?: string;
                status?: "open" | "closed";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description A page of requests. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["QuoteRequestPage"];
                };
            };
        };
    };
    "adminQuotes.get": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                requestId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The request. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["QuoteRequest"];
                };
            };
        };
    };
    "adminSearch.rebuildIndex": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Queued. */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @enum {boolean} */
                        queued: true;
                    };
                };
            };
        };
    };
    "adminSearch.stopWords": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                /** @description A language code from GET /v1/languages. */
                language: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The list. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["StopWords"];
                };
            };
        };
    };
    "adminSearch.replaceStopWords": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                /** @description A language code from GET /v1/languages. */
                language: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description The whole list; words that normalise to the same stem count once. */
                    words: string[];
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The list as stored. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["StopWords"];
                };
            };
        };
    };
    "adminSearch.synonyms": {
        parameters: {
            query: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
                /** @description A language code from GET /v1/languages. */
                language: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The groups. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        groups: components["schemas"]["SynonymGroup"][];
                    };
                };
            };
        };
    };
    "adminSearch.createSynonyms": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description A language code from GET /v1/languages. */
                    language: string;
                    /** @description Words a buyer may use for one another; a query with any of them matches products named with the others. A word belongs to one group per language. */
                    words: string[];
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The group. */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SynonymGroup"];
                };
            };
        };
    };
    "adminSearch.deleteSynonyms": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                groupId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Removed. */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    "adminSellers.list": {
        parameters: {
            query?: {
                cursor?: string;
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
                limit?: number;
                /** @description Part of the store name or the legal name. */
                q?: string;
                status?: "pending" | "active" | "suspended" | "closed";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description One page of sellers. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @description Pass as cursor for the next page. */
                        nextCursor: string | null;
                        sellers: components["schemas"]["Seller"][];
                    };
                };
            };
        };
    };
    "adminSellers.create": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description About the seller, in whichever language it is written. Shown as written. */
                    about?: string | null;
                    addressLine: string;
                    city: string;
                    commercialRegisterNumber: string;
                    /** @description The platform's own store, which sells own stock. There can be only one. */
                    isPlatform?: boolean;
                    /** @description The registered business name, for the agreement and the invoices. */
                    legalName: string;
                    minOrderValue?: components["schemas"]["Money"];
                    /** @description The store name buyers see. */
                    name: string;
                    /** @description A governorate code from GET /v1/regions. */
                    regionCode: string;
                    /** @description Nine digits, with or without dashes. */
                    taxNumber: string;
                    /** @description The day VAT registration took effect, YYYY-MM-DD; null while not VAT-registered. */
                    vatRegisteredFrom?: string | null;
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The seller. */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Seller"];
                };
            };
        };
    };
    "adminSellers.get": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                sellerId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The seller. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Seller"];
                };
            };
        };
    };
    "adminSellers.update": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                sellerId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description Null clears it. */
                    about?: string | null;
                    addressLine?: string;
                    city?: string;
                    commercialRegisterNumber?: string;
                    /** @description The registered business name, for the agreement and the invoices. */
                    legalName?: string;
                    minOrderValue?: components["schemas"]["Money"];
                    /** @description The store name buyers see. */
                    name?: string;
                    /** @description A governorate code from GET /v1/regions. */
                    regionCode?: string;
                    /** @description Nine digits, with or without dashes. */
                    taxNumber?: string;
                    /** @description The day VAT registration took effect, YYYY-MM-DD; null while not VAT-registered. */
                    vatRegisteredFrom?: string | null;
                    /** @description The version you read; 409 when it changed since. */
                    version: number;
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The seller as it is now. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Seller"];
                };
            };
        };
    };
    "adminSellers.approve": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                sellerId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description Required for a suspension; the seller reads it. */
                    reason?: string;
                    /** @description The version you read; 409 when it changed since. */
                    version: number;
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The seller as it is now. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Seller"];
                };
            };
        };
    };
    "adminSellers.close": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                sellerId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description Required for a suspension; the seller reads it. */
                    reason?: string;
                    /** @description The version you read; 409 when it changed since. */
                    version: number;
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The seller as it is now. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Seller"];
                };
            };
        };
    };
    "adminCommission.view": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                sellerId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The terms. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CommissionTerms"];
                };
            };
        };
    };
    "adminCommission.setAgreement": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                sellerId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /**
                     * @description A live product category; null or left out for all categories.
                     * @default null
                     */
                    categoryId?: string | null;
                    commissionPercent: components["schemas"]["Percent"];
                    /** @default null */
                    reason?: string | null;
                    /**
                     * Format: date-time
                     * @description When the period starts: now when left out, otherwise now or a later time.
                     */
                    startsAt?: string;
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The agreement. */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CommissionAgreement"];
                };
            };
        };
    };
    "adminCommission.endAgreement": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                periodId: string;
                sellerId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The agreement, ended. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CommissionAgreement"];
                };
            };
        };
    };
    "adminCommission.addPromoPeriod": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                sellerId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @default 0.00 */
                    commissionPercent?: components["schemas"]["Percent"];
                    /**
                     * Format: date-time
                     * @description When the promo ends; after it starts.
                     */
                    endsAt: string;
                    /** @default null */
                    reason?: string | null;
                    /**
                     * Format: date-time
                     * @description When the period starts: now when left out, otherwise now or a later time.
                     */
                    startsAt?: string;
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The promo period. */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CommissionPromoPeriod"];
                };
            };
        };
    };
    "adminCommission.endPromoPeriod": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                periodId: string;
                sellerId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The promo period, ended. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CommissionPromoPeriod"];
                };
            };
        };
    };
    "adminSellers.replaceDeliveryZones": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                sellerId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description The version you read; 409 when it changed since. */
                    version: number;
                    /** @description The whole list; a governorate left out is no longer served. */
                    zones: {
                        /** @default 0 */
                        fee?: components["schemas"]["Money"];
                        /**
                         * @description How the seller ships there: a courier company, or its own vehicles.
                         * @enum {string}
                         */
                        mode: "courier" | "self";
                        /** @description A governorate code from GET /v1/regions. */
                        regionCode: string;
                    }[];
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The seller with its zones. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Seller"];
                };
            };
        };
    };
    "adminSellers.invite": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                sellerId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /**
                     * @description The role the person gets.
                     * @default member
                     * @enum {string}
                     */
                    role?: "owner" | "member";
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The invite, with its code. */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SellerInviteCreated"];
                };
            };
        };
    };
    "adminSellers.team": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                sellerId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The team, by when they joined. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        members: components["schemas"]["SellerMember"][];
                    };
                };
            };
        };
    };
    "adminSellerOffers.list": {
        parameters: {
            query?: {
                cursor?: string;
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
                limit?: number;
                productId?: string;
                status?: "active" | "paused" | "withdrawn";
            };
            header?: never;
            path: {
                sellerId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description One page of offers. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @description Pass as cursor for the next page. */
                        nextCursor: string | null;
                        offers: components["schemas"]["SellerOffer"][];
                    };
                };
            };
        };
    };
    "adminSellerOffers.create": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                sellerId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /**
                     * @description The earliest expiry date of the stock on offer, YYYY-MM-DD.
                     * @default null
                     */
                    expiryFrom?: string | null;
                    /**
                     * @description The latest expiry date of the stock on offer, YYYY-MM-DD.
                     * @default null
                     */
                    expiryTo?: string | null;
                    /**
                     * @description Days from the order to the shipment.
                     * @default 0
                     */
                    leadTimeDays?: number;
                    /**
                     * @description Warn when the available quantity falls to this or below.
                     * @default 0
                     */
                    lowStockThreshold?: number;
                    /**
                     * @description The fewest packs a buyer may order.
                     * @default 1
                     */
                    minOrderQuantity?: number;
                    /**
                     * @description A note to buyers about this offer, in whichever language it is written; shown as written.
                     * @default null
                     */
                    note?: string | null;
                    /**
                     * @description Packs on the shelf now.
                     * @default 0
                     */
                    onHand?: number;
                    /**
                     * @description Quantity price breaks; each must cost less per unit than the offer price and than every smaller tier. Replaces the whole list.
                     * @default []
                     */
                    priceTiers?: components["schemas"]["PriceTierInput"][];
                    /**
                     * Format: uuid
                     * @description A published catalog product.
                     */
                    productId: string;
                    /** @description The price per pack for the minimum quantity, in pounds with at most two decimals. */
                    unitPrice: components["schemas"]["Money"];
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The offer. */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SellerOffer"];
                };
            };
        };
    };
    "adminSellerOffers.get": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                offerId: string;
                sellerId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The offer. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SellerOffer"];
                };
            };
        };
    };
    "adminSellerOffers.update": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                offerId: string;
                sellerId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    expiryFrom?: string | null;
                    expiryTo?: string | null;
                    leadTimeDays?: number;
                    lowStockThreshold?: number;
                    minOrderQuantity?: number;
                    /** @description A note to buyers about this offer, in whichever language it is written; shown as written. */
                    note?: string | null;
                    /** @description Quantity price breaks; each must cost less per unit than the offer price and than every smaller tier. Replaces the whole list. */
                    priceTiers?: components["schemas"]["PriceTierInput"][];
                    unitPrice?: components["schemas"]["Money"];
                    /** @description The version you read; 409 when it changed since. */
                    version: number;
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The offer as it is now. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SellerOffer"];
                };
            };
        };
    };
    "adminSellerOffers.pause": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                offerId: string;
                sellerId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description The version you read; 409 when it changed since. */
                    version: number;
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The paused offer. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SellerOffer"];
                };
            };
        };
    };
    "adminSellerOffers.resume": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                offerId: string;
                sellerId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description The version you read; 409 when it changed since. */
                    version: number;
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The active offer. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SellerOffer"];
                };
            };
        };
    };
    "adminSellerOffers.setStock": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                offerId: string;
                sellerId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description Packs on the shelf now. */
                    onHand: number;
                    /** @description The count you read before counting; the write happens only while it still holds (409 offers.stock_changed with the current count otherwise). */
                    seen: number;
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The offer with its stock. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SellerOffer"];
                };
            };
        };
    };
    "adminSellerOffers.withdraw": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                offerId: string;
                sellerId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description The version you read; 409 when it changed since. */
                    version: number;
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The withdrawn offer. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SellerOffer"];
                };
            };
        };
    };
    "adminSellerOffers.exportCsv": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
                /** @description Only offers in this status; every offer that is not withdrawn when left out. */
                status?: "active" | "paused" | "withdrawn";
                /** @description The header line only: an empty file to fill in. */
                template?: string;
            };
            header?: never;
            path: {
                sellerId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The file. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "text/csv": string;
                };
            };
        };
    };
    "adminSellerOffers.importCsv": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                sellerId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /**
                     * @description validate runs every row and changes nothing; apply writes them all, or nothing when any row fails.
                     * @default apply
                     * @enum {string}
                     */
                    mode?: "apply" | "validate";
                    /** @description The key POST /v1/uploads gave for an offer_import, once the file is uploaded. */
                    uploadKey: string;
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description What the import did, or would do. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["OfferImportResult"];
                };
            };
        };
    };
    "adminPayments.methods": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                sellerId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The seller's methods. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PaymentMethods"];
                };
            };
        };
    };
    "adminPayments.setInstapay": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                sellerId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description The InstaPay payment address (name@instapay) or the mobile number registered with InstaPay; null turns InstaPay off. */
                    address: string | null;
                    /** @description The version read; 0 when the seller never had an InstaPay account. */
                    version: number;
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The seller's methods. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PaymentMethods"];
                };
            };
        };
    };
    "adminSellers.reinstate": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                sellerId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description Required for a suspension; the seller reads it. */
                    reason?: string;
                    /** @description The version you read; 409 when it changed since. */
                    version: number;
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The seller as it is now. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Seller"];
                };
            };
        };
    };
    "adminReports.products": {
        parameters: {
            query?: {
                /** @description The first Cairo day, included. Defaults to 30 days up to `to`. */
                from?: string;
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
                /** @description How many products. */
                limit?: number;
                /** @description The last Cairo day, included. Defaults to today. */
                to?: string;
            };
            header?: never;
            path: {
                sellerId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The report. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["StoreTopProducts"];
                };
            };
        };
    };
    "adminReports.sales": {
        parameters: {
            query?: {
                /** @description The first Cairo day, included. Defaults to 30 days up to `to`. */
                from?: string;
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
                /** @description The last Cairo day, included. Defaults to today. */
                to?: string;
            };
            header?: never;
            path: {
                sellerId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The report. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["StoreSalesReport"];
                };
            };
        };
    };
    "adminSellers.setScore": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                sellerId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    score: number;
                    /** @description The version you read; 409 when it changed since. */
                    version: number;
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The seller as it is now. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Seller"];
                };
            };
        };
    };
    "adminSellers.statusChanges": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                sellerId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The steps, oldest first. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @description Every step, oldest first. */
                        changes: components["schemas"]["SellerStatusChange"][];
                    };
                };
            };
        };
    };
    "adminSellers.suspend": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                sellerId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description Required for a suspension; the seller reads it. */
                    reason?: string;
                    /** @description The version you read; 409 when it changed since. */
                    version: number;
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The seller as it is now. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Seller"];
                };
            };
        };
    };
    "adminSettings.current": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Every setting, with the version to send back. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Settings"];
                };
            };
        };
    };
    "adminSettings.update": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    claimWindowDays?: number;
                    defaultCommissionPercent?: components["schemas"]["Percent"];
                    orderAcceptHours?: number;
                    promoMonths?: number;
                    settlementDueDays?: number;
                    settlementGraceDays?: number;
                    version: number;
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The settings after the change. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Settings"];
                };
            };
        };
    };
    "adminAdjustments.list": {
        parameters: {
            query?: {
                /** @description The nextCursor of the previous page. */
                cursor?: string;
                kind?: "claim_refund" | "correction" | "carried_credit";
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
                limit?: number;
                sellerId?: string;
                /** @description true: only those waiting for a statement; false: only those on one. */
                waiting?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description A page of adjustments. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["StatementAdjustmentPage"];
                };
            };
        };
    };
    "adminAdjustments.correct": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header: {
                /** @description A key the client makes once per intended action (a UUID) and sends again on every retry of it. The same key with the same request answers the saved response (header Idempotent-Replayed: true) for 24 hours; with another request, 422 common.idempotency_key_reused; while the first request still runs, 409 common.idempotency_key_in_use with Retry-After. */
                "Idempotency-Key": string;
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description Signed, whole piastres, not zero: negative credits the store, positive charges it. The seller's next statement takes it. */
                    amount: components["schemas"]["Money"];
                    /** @description Why, in words the store reads on its statement. */
                    reason: string;
                    /** Format: uuid */
                    sellerId: string;
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The correction; replayed with Idempotent-Replayed: true for a repeated key. */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["StatementAdjustment"];
                };
            };
        };
    };
    "adminStatements.list": {
        parameters: {
            query?: {
                /** @description The nextCursor of the previous page. */
                cursor?: string;
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
                limit?: number;
                /** @description A Cairo calendar month, yyyy-mm. */
                month?: string;
                /** @description true: only statements overdue now (open past the due date and the grace days); false: only the others. */
                overdue?: string;
                sellerId?: string;
                status?: "open" | "settled";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description A page of statements. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SettlementStatementPage"];
                };
            };
        };
    };
    "adminStatements.get": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                statementId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The statement. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SettlementStatementDetail"];
                };
            };
        };
    };
    "adminStatements.recordPayment": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header: {
                /** @description A key the client makes once per intended action (a UUID) and sends again on every retry of it. The same key with the same request answers the saved response (header Idempotent-Replayed: true) for 24 hours; with another request, 422 common.idempotency_key_reused; while the first request still runs, 409 common.idempotency_key_in_use with Retry-After. */
                "Idempotency-Key": string;
            };
            path: {
                statementId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description Above zero, whole piastres, at most the balance. */
                    amount: components["schemas"]["Money"];
                    /** @enum {string} */
                    method: "instapay" | "bank_transfer" | "cash";
                    /**
                     * Format: date
                     * @description The Cairo day the money arrived: today or earlier.
                     */
                    receivedOn: string;
                    /**
                     * @description The transfer's number or the receipt's, when there is one.
                     * @default null
                     */
                    reference?: string | null;
                    /** @description The statement's version as read. */
                    version: number;
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The statement with the payment; replayed with Idempotent-Replayed: true for a repeated key. */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SettlementStatementDetail"];
                };
            };
        };
    };
    "adminStatements.reversePayment": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                paymentId: string;
                statementId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    reason: string;
                    /** @description The statement's version as read. */
                    version: number;
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The statement. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SettlementStatementDetail"];
                };
            };
        };
    };
    "adminStatements.queue": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /**
                     * @description A month that has ended in Cairo.
                     * @example 2027-01
                     */
                    month: string;
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The jobs queued. */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SettlementRunQueued"];
                };
            };
        };
    };
    "adminStock.list": {
        parameters: {
            query?: {
                cursor?: string;
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
                limit?: number;
                offerId?: string;
                productId?: string;
                /** @description Received on this day or later. */
                receivedFrom?: string;
                /** @description Received on this day or earlier. */
                receivedTo?: string;
                sellerId?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description One page of receipts. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @description Pass as cursor for the next page. */
                        nextCursor: string | null;
                        receipts: components["schemas"]["StockReceipt"][];
                    };
                };
            };
        };
    };
    "adminStock.receive": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /**
                     * Format: uuid
                     * @description An offer of the platform's own store.
                     */
                    offerId: string;
                    /** @description Packs received. */
                    quantity: number;
                    /**
                     * @description The day the packs came, YYYY-MM-DD; today when left out.
                     * @default null
                     */
                    receivedOn?: string | null;
                    /**
                     * @description The supplier's invoice or delivery note number.
                     * @default null
                     */
                    reference?: string | null;
                    /** @description What each pack cost, in pounds with at most two decimals; zero for free goods (422 offers.invalid_cost otherwise). */
                    unitCost: components["schemas"]["Money"];
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The receipt and the offer with its stock now. */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @description The offer with its stock as it is now. */
                        offer: components["schemas"]["SellerOffer"];
                        receipt: components["schemas"]["StockReceipt"];
                    };
                };
            };
        };
    };
    "adminTaxRates.list": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The categories and their periods. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @description Every tax category with its rate today. */
                        categories: components["schemas"]["TaxCategory"][];
                        /** @description Every period, by category then start. */
                        rates: components["schemas"]["TaxRate"][];
                    };
                };
            };
        };
    };
    "adminTaxRates.add": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /**
                     * Format: date
                     * @description The first day the rate applies; may be in the future. Must come after the category's current period began.
                     */
                    startsAt: string;
                    /**
                     * @description standard (14%), exempt (vaccines, drugs, most fodder) or reduced (5%, some equipment).
                     * @enum {string}
                     */
                    taxCategory: "standard" | "exempt" | "reduced";
                    vatPercent: components["schemas"]["Percent"];
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The new period. */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TaxRate"];
                };
            };
        };
    };
    "adminUsers.names": {
        parameters: {
            query: {
                /** @description Up to 100 user ids, comma-separated. */
                ids: string;
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The users found. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        users: components["schemas"]["UserName"][];
                    };
                };
            };
        };
    };
    "adminUsers.get": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                userId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The account. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AdminUser"];
                };
            };
        };
    };
    "adminUsers.reinstate": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                userId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    reason?: string;
                    /** @description The version you read; 409 when it changed since. */
                    version: number;
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The account, active. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AdminUser"];
                };
            };
        };
    };
    "adminUsers.suspend": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                userId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description Why, for the staff who read the account later; the person does not see it. */
                    reason: string;
                    /** @description The version you read; 409 when it changed since. */
                    version: number;
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The account, suspended. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AdminUser"];
                };
            };
        };
    };
    "adminVerifications.pending": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The queue. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        organizations: components["schemas"]["PendingVerification"][];
                    };
                };
            };
        };
    };
    "auth.requestOtp": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description A phone number such as 01012345678 or +201012345678. */
                    phone: string;
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The code was sent. */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["OtpRequested"];
                };
            };
        };
    };
    "auth.verifyOtp": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: {
                /** @description Where the visitor first came from, as `v=1&s=<utm_source>&m=<utm_medium>&c=<utm_campaign>&r=<referring domain>` (form-encoded, each value optional). Send it only when the person accepted analytics; it is kept with a new account for attribution and ignored otherwise. */
                "X-First-Touch"?: string;
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description The six digits from the SMS or email. */
                    code: string;
                    /** @description A phone number such as 01012345678 or +201012345678. */
                    phone: string;
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Tokens and the profile. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Session"];
                };
            };
        };
    };
    "auth.confirmPasswordReset": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description The six digits from the SMS or email. */
                    code: string;
                    /** @description An email address, or a phone number such as 01012345678 or +201012345678. */
                    identifier: string;
                    newPassword: string;
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The password changed. */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    "auth.requestPasswordReset": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description An email address, or a phone number such as 01012345678 or +201012345678. */
                    identifier: string;
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The code was sent, if an account exists. */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["OtpRequested"];
                };
            };
        };
    };
    "auth.refreshTokens": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    refreshToken: string;
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description New tokens and the profile. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Session"];
                };
            };
        };
    };
    "auth.signInWithPassword": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description An email address, or a phone number such as 01012345678 or +201012345678. */
                    identifier: string;
                    password: string;
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Tokens and the profile. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Session"];
                };
            };
        };
    };
    "auth.signInWithApple": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: {
                /** @description Where the visitor first came from, as `v=1&s=<utm_source>&m=<utm_medium>&c=<utm_campaign>&r=<referring domain>` (form-encoded, each value optional). Send it only when the person accepted analytics; it is kept with a new account for attribution and ignored otherwise. */
                "X-First-Touch"?: string;
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description The ID token (a JWT) the provider gave the client. */
                    idToken: string;
                    /** @description The name the provider shared with the client. Apple shares it once, on the first sign-in. Used for a new account only. */
                    name?: string;
                    /** @description The nonce the client sent to the provider, if it sent one: raw, not hashed. */
                    nonce?: string;
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Tokens and the profile. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Session"];
                };
            };
        };
    };
    "auth.signInWithGoogle": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: {
                /** @description Where the visitor first came from, as `v=1&s=<utm_source>&m=<utm_medium>&c=<utm_campaign>&r=<referring domain>` (form-encoded, each value optional). Send it only when the person accepted analytics; it is kept with a new account for attribution and ignored otherwise. */
                "X-First-Touch"?: string;
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description The ID token (a JWT) the provider gave the client. */
                    idToken: string;
                    /** @description The name the provider shared with the client. Apple shares it once, on the first sign-in. Used for a new account only. */
                    name?: string;
                    /** @description The nonce the client sent to the provider, if it sent one: raw, not hashed. */
                    nonce?: string;
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Tokens and the profile. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Session"];
                };
            };
        };
    };
    "auth.signOut": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The session and its refresh tokens no longer work. */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    "auth.signOutEverywhere": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Every session of the user no longer works. */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    "auth.create": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: {
                /** @description Where the visitor first came from, as `v=1&s=<utm_source>&m=<utm_medium>&c=<utm_campaign>&r=<referring domain>` (form-encoded, each value optional). Send it only when the person accepted analytics; it is kept with a new account for attribution and ignored otherwise. */
                "X-First-Touch"?: string;
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description An email address, or a phone number such as 01012345678 or +201012345678. */
                    identifier: string;
                    name?: string;
                    password: string;
                    /** @enum {string} */
                    preferredLanguage?: "ar" | "en";
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The account exists now, or its owner was told. */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    "catalog.brands": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The brands. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @description Sorted by name in the response language. */
                        brands: components["schemas"]["Brand"][];
                    };
                };
            };
        };
    };
    "catalog.brand": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                slug: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The brand. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BrandDetails"];
                };
            };
        };
    };
    "catalog.categories": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The tree. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @description Top-level categories by position. */
                        categories: components["schemas"]["Category"][];
                    };
                };
            };
        };
    };
    "catalog.category": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                slug: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The category. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CategoryDetails"];
                };
            };
        };
    };
    "catalog.listProducts": {
        parameters: {
            query?: {
                brandId?: string;
                /** @description A category; a top-level one includes its sub-categories. */
                categoryId?: string;
                cursor?: string;
                /** @description Up to 100 product ids, comma-separated: the products another screen points at, such as a seller's offers. Unpublished ones are left out. */
                ids?: string;
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
                limit?: number;
                speciesCode?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description A page of products. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        nextCursor: string | null;
                        /** @description Newest first. */
                        products: components["schemas"]["ProductSummary"][];
                    };
                };
            };
        };
    };
    "catalog.product": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                slug: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The product. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Product"];
                };
            };
        };
    };
    "catalog.species": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The species. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        species: components["schemas"]["Species"][];
                    };
                };
            };
        };
    };
    "consents.recordForVisitor": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    granted: boolean;
                    /** @description The version of the privacy notice the person saw. */
                    policyVersion: string;
                    /** @enum {string} */
                    purpose: "analytics";
                    /** @description The id the web app made for this device (8 to 64 URL-safe characters). Send it as X-Visitor-Id at sign-up and sign-in so the choice follows the person. */
                    visitorId: string;
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Recorded. */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    "features.list": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Every switch and its state. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Features"];
                };
            };
        };
    };
    "health.check": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The API process is up. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @enum {string} */
                        status: "ok";
                    };
                };
            };
        };
    };
    "join.accept": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description The code the owner passed on. */
                    code: string;
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The organization you joined. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Organization"];
                };
            };
        };
    };
    "languages.list": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The languages. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @description Active languages, in display order. */
                        languages: components["schemas"]["Language"][];
                    };
                };
            };
        };
    };
    "me.profile": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The profile. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Profile"];
                };
            };
        };
    };
    "me.update": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    name?: string | null;
                    /** @enum {string} */
                    preferredLanguage?: "ar" | "en";
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The profile after the change. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Profile"];
                };
            };
        };
    };
    "consents.current": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The current consents. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Consents"];
                };
            };
        };
    };
    "consents.recordForUser": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    granted: boolean;
                    /** @description The version of the privacy notice the person saw. */
                    policyVersion: string;
                    /** @enum {string} */
                    purpose: "analytics";
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Recorded. */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    "me.erase": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description The current password; required when the account has one. */
                    password?: string;
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The account is erased. The access token still passes for its remaining minutes. */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    "me.changePassword": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    currentPassword: string;
                    newPassword: string;
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The password changed. */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    "offers.list": {
        parameters: {
            query: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
                productId: string;
                /** @description The buyer's governorate: only offers whose seller delivers there, with the delivery mode and fee. Left out, every active seller's offers, with no delivery shown. */
                regionCode?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The offers that pass, ranked. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        offers: components["schemas"]["Offer"][];
                    };
                };
            };
        };
    };
    "offers.best": {
        parameters: {
            query: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
                /** @description Product ids, comma separated, at most 48. */
                productIds: string;
                /** @description A governorate code from GET /v1/regions. */
                regionCode?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description One entry per product asked. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        products: components["schemas"]["BestOffer"][];
                    };
                };
            };
        };
    };
    "organizations.list": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Your organizations. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        organizations: components["schemas"]["Organization"][];
                    };
                };
            };
        };
    };
    "organizations.create": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @enum {string} */
                    buyerType: "clinic" | "pet_shop" | "farm" | "consumer";
                    name: string;
                    /** @description Nine digits, with or without dashes. Not for consumers. */
                    taxNumber?: string;
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The organization. */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Organization"];
                };
            };
        };
    };
    "organizations.get": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                organizationId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The organization. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Organization"];
                };
            };
        };
    };
    "organizations.update": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                organizationId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    name?: string;
                    /** @description Null clears it. */
                    taxNumber?: string | null;
                    /** @description The version you read; 409 when it changed since. */
                    version: number;
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The organization as it is now. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Organization"];
                };
            };
        };
    };
    "addresses.list": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                organizationId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The addresses. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        addresses: components["schemas"]["Address"][];
                    };
                };
            };
        };
    };
    "addresses.add": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                organizationId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    addressLine: string;
                    city: string;
                    contactName: string;
                    /** @description The first address is the default whatever this says. */
                    isDefault?: boolean;
                    /** @description A name for the address, such as the branch. */
                    label?: string | null;
                    /** @description The contact phone, such as 01012345678. */
                    phone: string;
                    /** @description A governorate code from GET /v1/regions. */
                    regionCode: string;
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The address. */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Address"];
                };
            };
        };
    };
    "addresses.remove": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                addressId: string;
                organizationId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Removed. */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    "addresses.update": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                addressId: string;
                organizationId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    addressLine?: string;
                    city?: string;
                    contactName?: string;
                    /** @description The first address is the default whatever this says. */
                    isDefault?: boolean;
                    /** @description A name for the address, such as the branch. */
                    label?: string | null;
                    /** @description The contact phone, such as 01012345678. */
                    phone?: string;
                    /** @description A governorate code from GET /v1/regions. */
                    regionCode?: string;
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The address as it is now. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Address"];
                };
            };
        };
    };
    "cart.get": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                organizationId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The cart. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Cart"];
                };
            };
        };
    };
    "cart.setAddress": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                organizationId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /**
                     * Format: uuid
                     * @description One of the organization's addresses.
                     */
                    addressId: string;
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The cart. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Cart"];
                };
            };
        };
    };
    "cart.confirmPrices": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                organizationId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    lines: {
                        /** Format: uuid */
                        lineId: string;
                        /** @description The price of one pack the buyer saw (the current value of the issue). */
                        unitPrice: components["schemas"]["Money"];
                    }[];
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The cart. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Cart"];
                };
            };
        };
    };
    "cart.addItem": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                organizationId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** Format: uuid */
                    offerId: string;
                    /** @description Packs to add; they are added to the line when the offer is already in the cart. At least the offer's minimum order quantity. */
                    quantity: number;
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The cart. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Cart"];
                };
            };
        };
    };
    "cart.setQuantity": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                lineId: string;
                organizationId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    quantity: number;
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The cart. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Cart"];
                };
            };
        };
    };
    "cart.removeItem": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                lineId: string;
                organizationId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The cart. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Cart"];
                };
            };
        };
    };
    "cart.reorder": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                organizationId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /**
                     * Format: uuid
                     * @description A past order of the organization.
                     */
                    orderId: string;
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The cart and what came back. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CartReorder"];
                };
            };
        };
    };
    "checkout.checkout": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header: {
                /** @description A key the client makes once per intended action (a UUID) and sends again on every retry of it. The same key with the same request answers the saved response (header Idempotent-Replayed: true) for 24 hours; with another request, 422 common.idempotency_key_reused; while the first request still runs, 409 common.idempotency_key_in_use with Retry-After. */
                "Idempotency-Key": string;
            };
            path: {
                organizationId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /**
                     * Format: uuid
                     * @description One of the organization's addresses; the orders copy it.
                     */
                    addressId: string;
                    /** @description One payment method for each seller in the cart. */
                    payments: {
                        /** @enum {string} */
                        method: "cod" | "instapay";
                        /** Format: uuid */
                        sellerId: string;
                    }[];
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The checkout and its orders; replayed with Idempotent-Replayed: true for a repeated key. */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Checkout"];
                };
            };
        };
    };
    "buyerClaims.list": {
        parameters: {
            query?: {
                /** @description The nextCursor of the previous page. */
                cursor?: string;
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
                limit?: number;
                /** @description One order's claims. */
                orderId?: string;
                /** @description open: waiting for the store; resolved: answered, the buyer may still dispute; disputed: with staff; closed: decided for good (an answer whose dispute time passed counts as closed). */
                status?: "open" | "resolved" | "disputed" | "closed" | "withdrawn";
            };
            header?: never;
            path: {
                organizationId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description A page of claims. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ClaimPage"];
                };
            };
        };
    };
    "buyerClaims.get": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                claimId: string;
                organizationId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The claim. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ClaimDetail"];
                };
            };
        };
    };
    "buyerClaims.dispute": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                claimId: string;
                organizationId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description Why the buyer disagrees, for staff and the store to read. */
                    reason: string;
                    /** @description The version the caller read; a stale one answers 409 common.version_conflict. */
                    version: number;
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The claim. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ClaimDetail"];
                };
            };
        };
    };
    "buyerClaims.photoUrl": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                claimId: string;
                organizationId: string;
                photoId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The link. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ClaimPhotoUrl"];
                };
            };
        };
    };
    "buyerClaims.withdraw": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                claimId: string;
                organizationId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description The version the caller read; a stale one answers 409 common.version_conflict. */
                    version: number;
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The claim. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ClaimDetail"];
                };
            };
        };
    };
    "documents.list": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                organizationId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The documents, oldest first. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        documents: components["schemas"]["VerificationDocument"][];
                    };
                };
            };
        };
    };
    "documents.attach": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                organizationId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @enum {string} */
                    kind: "commercial_register" | "tax_card" | "practice_licence" | "other";
                    /** @description The key from POST /v1/uploads with kind verification_document. */
                    uploadKey: string;
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The document. */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["VerificationDocument"];
                };
            };
        };
    };
    "documents.remove": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                documentId: string;
                organizationId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Removed. */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    "documents.downloadUrl": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                documentId: string;
                organizationId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The link. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DownloadUrl"];
                };
            };
        };
    };
    "invites.list": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                organizationId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Invites not yet accepted, withdrawn or expired, newest first. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        invites: components["schemas"]["Invite"][];
                    };
                };
            };
        };
    };
    "invites.create": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                organizationId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /**
                     * @description The role the person gets.
                     * @default member
                     * @enum {string}
                     */
                    role?: "owner" | "member";
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The invite, with its code. */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["InviteCreated"];
                };
            };
        };
    };
    "invites.revoke": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                inviteId: string;
                organizationId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Withdrawn. */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    "members.list": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                organizationId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The members, by when they joined. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        members: components["schemas"]["Member"][];
                    };
                };
            };
        };
    };
    "members.remove": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                organizationId: string;
                userId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Removed. */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    "members.changeRole": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                organizationId: string;
                userId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @enum {string} */
                    role: "owner" | "member";
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The member as they are now. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Member"];
                };
            };
        };
    };
    "buyerOrders.list": {
        parameters: {
            query?: {
                /** @description The nextCursor of the previous page. */
                cursor?: string;
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
                limit?: number;
                status?: "placed" | "accepted" | "rejected" | "shipped" | "delivered" | "delivery_failed" | "cancelled" | "closed";
            };
            header?: never;
            path: {
                organizationId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description A page of orders. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["OrderSummaryPage"];
                };
            };
        };
    };
    "buyerOrders.get": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                orderId: string;
                organizationId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The order. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Order"];
                };
            };
        };
    };
    "buyerOrders.cancel": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                orderId: string;
                organizationId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description Why, if the buyer wants to say; the seller reads it. */
                    reason?: string;
                    /** @description The version of the order the caller read; a stale one answers 409. */
                    version: number;
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The cancelled order. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Order"];
                };
            };
        };
    };
    "buyerClaims.open": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                orderId: string;
                organizationId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description What is wrong, in the buyer's words; kept in the language it is written in. */
                    description: string;
                    /** @enum {string} */
                    kind: "defective" | "expired";
                    /**
                     * Format: uuid
                     * @description The line of the order the packs came on.
                     */
                    orderLineId: string;
                    /** @description The keys POST /v1/uploads gave for claim_photo uploads, once they are done: at least one picture of the packs. */
                    photos: string[];
                    /** @description Faulty packs of the line. */
                    quantity: number;
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The claim. */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ClaimDetail"];
                };
            };
        };
    };
    "buyerOrders.invoice": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                orderId: string;
                organizationId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The invoice. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["OrderInvoice"];
                };
            };
        };
    };
    "buyerPayments.get": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                orderId: string;
                organizationId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The payment. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Payment"];
                };
            };
        };
    };
    "buyerPayments.submitProof": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header: {
                /** @description A key the client makes once per intended action (a UUID) and sends again on every retry of it. The same key with the same request answers the saved response (header Idempotent-Replayed: true) for 24 hours; with another request, 422 common.idempotency_key_reused; while the first request still runs, 409 common.idempotency_key_in_use with Retry-After. */
                "Idempotency-Key": string;
            };
            path: {
                orderId: string;
                organizationId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description The InstaPay transfer's reference, up to 100 characters. */
                    reference?: string | null;
                    /** @description A screenshot or PDF of the transfer: the key POST /v1/uploads gave for a payment_proof upload, once it is done. */
                    uploadKey?: string | null;
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The payment with the new proof; replayed with Idempotent-Replayed: true for a repeated key. */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Payment"];
                };
            };
        };
    };
    "buyerPayments.proofFile": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                orderId: string;
                organizationId: string;
                proofId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The link. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PaymentProofFileUrl"];
                };
            };
        };
    };
    "buyerPayments.list": {
        parameters: {
            query?: {
                /** @description The nextCursor of the previous page. */
                cursor?: string;
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
                limit?: number;
                method?: "cod" | "instapay";
                status?: "pending" | "confirmed" | "failed" | "refund_due" | "refunded";
            };
            header?: never;
            path: {
                organizationId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description A page of payments. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PaymentPage"];
                };
            };
        };
    };
    "buyerQuotes.list": {
        parameters: {
            query?: {
                /** @description The nextCursor of the previous page. */
                cursor?: string;
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
                limit?: number;
                status?: "open" | "closed";
            };
            header?: never;
            path: {
                organizationId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description A page of requests. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["QuoteRequestPage"];
                };
            };
        };
    };
    "buyerQuotes.create": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                organizationId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /**
                     * Format: uuid
                     * @description One of the organization's addresses: the stores price delivery to its governorate, and an order from a quote goes there.
                     */
                    addressId: string;
                    /** @description The products and how many packs of each, each product once. */
                    items: {
                        /** Format: uuid */
                        productId: string;
                        quantity: number;
                    }[];
                    /** @description Anything the stores should know, in any language; they read it as written. */
                    note?: string | null;
                    /** @description The stores to ask, each once: each must have an offer on one of the products that delivers to the address. */
                    sellerIds: string[];
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The request. */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["QuoteRequest"];
                };
            };
        };
    };
    "buyerQuotes.get": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                organizationId: string;
                requestId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The request. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["QuoteRequest"];
                };
            };
        };
    };
    "buyerQuotes.cancel": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                organizationId: string;
                requestId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description The request's version as read; it grows with every step on its quotes, so a store's answer the caller has not seen answers 409. */
                    version: number;
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The closed request. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["QuoteRequest"];
                };
            };
        };
    };
    "buyerQuotes.accept": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header: {
                /** @description A key the client makes once per intended action (a UUID) and sends again on every retry of it. The same key with the same request answers the saved response (header Idempotent-Replayed: true) for 24 hours; with another request, 422 common.idempotency_key_reused; while the first request still runs, 409 common.idempotency_key_in_use with Retry-After. */
                "Idempotency-Key": string;
            };
            path: {
                organizationId: string;
                quoteId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /**
                     * @description Cancel the request's other quotes still waiting (the default). false keeps them open, to order some items from another store.
                     * @default true
                     */
                    closeOtherQuotes?: boolean;
                    /**
                     * @description How the buyer pays the order: a method the store takes.
                     * @enum {string}
                     */
                    paymentMethod: "cod" | "instapay";
                    /** @description The version the caller read; a stale one answers 409 common.version_conflict. */
                    version: number;
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The order the quote became; replayed with Idempotent-Replayed: true for a repeated key. */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AcceptedQuote"];
                };
            };
        };
    };
    "buyerQuotes.reject": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                organizationId: string;
                quoteId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description Why, for the other side to read. */
                    reason?: string | null;
                    /** @description The version the caller read; a stale one answers 409 common.version_conflict. */
                    version: number;
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The request. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["QuoteRequest"];
                };
            };
        };
    };
    "verification.get": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                organizationId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The verification. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Verification"];
                };
            };
        };
    };
    "verification.submit": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                organizationId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The verification, now pending. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Verification"];
                };
            };
        };
    };
    "productViews.record": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ProductViewRequest"];
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Received. */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    "regions.list": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The governorates. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        regions: components["schemas"]["Region"][];
                    };
                };
            };
        };
    };
    "search.find": {
        parameters: {
            query?: {
                /** @description available: only products with at least one offer that passes. */
                availability?: "all" | "available";
                brandId?: string;
                /** @description A category; a top-level one includes its sub-categories. */
                categoryId?: string;
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
                limit?: number;
                manufacturerId?: string;
                /** @description The highest "from" price, inclusive. */
                maxPrice?: components["schemas"]["Money"];
                /** @description The lowest "from" price, inclusive. */
                minPrice?: components["schemas"]["Money"];
                page?: number;
                /** @description Words in Arabic or English, in any spelling of the Arabic letters, or a whole barcode. Without it the filters alone decide. */
                q?: string;
                /** @description The buyer's governorate: offers count only when a seller delivers there. Without it, every live offer counts. */
                regionCode?: string;
                /** @description Default: relevance with words, newest without. */
                sort?: "relevance" | "price_asc" | "price_desc" | "newest";
                speciesCode?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description One page of products with facets. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SearchResult"];
                };
            };
        };
    };
    "sellerJoin.accept": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description The code the owner or staff passed on. */
                    code: string;
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The seller you joined. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Seller"];
                };
            };
        };
    };
    "sellers.list": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Your sellers. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        sellers: components["schemas"]["Seller"][];
                    };
                };
            };
        };
    };
    "sellers.create": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description About the seller, in whichever language it is written. Shown as written. */
                    about?: string | null;
                    addressLine: string;
                    city: string;
                    commercialRegisterNumber: string;
                    /** @description The registered business name, for the agreement and the invoices. */
                    legalName: string;
                    minOrderValue?: components["schemas"]["Money"];
                    /** @description The store name buyers see. */
                    name: string;
                    /** @description A governorate code from GET /v1/regions. */
                    regionCode: string;
                    /** @description Nine digits, with or without dashes. */
                    taxNumber: string;
                    /** @description The day VAT registration took effect, YYYY-MM-DD; null while not VAT-registered. */
                    vatRegisteredFrom?: string | null;
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The seller, pending approval. */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Seller"];
                };
            };
        };
    };
    "sellers.get": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                sellerId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The seller. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Seller"];
                };
            };
        };
    };
    "sellers.update": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                sellerId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description Null clears it. */
                    about?: string | null;
                    addressLine?: string;
                    city?: string;
                    commercialRegisterNumber?: string;
                    /** @description The registered business name, for the agreement and the invoices. */
                    legalName?: string;
                    minOrderValue?: components["schemas"]["Money"];
                    /** @description The store name buyers see. */
                    name?: string;
                    /** @description A governorate code from GET /v1/regions. */
                    regionCode?: string;
                    /** @description Nine digits, with or without dashes. */
                    taxNumber?: string;
                    /** @description The day VAT registration took effect, YYYY-MM-DD; null while not VAT-registered. */
                    vatRegisteredFrom?: string | null;
                    /** @description The version you read; 409 when it changed since. */
                    version: number;
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The seller as it is now. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Seller"];
                };
            };
        };
    };
    "sellerClaims.list": {
        parameters: {
            query?: {
                /** @description The nextCursor of the previous page. */
                cursor?: string;
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
                limit?: number;
                /** @description open: waiting for the store; resolved: answered, the buyer may still dispute; disputed: with staff; closed: decided for good (an answer whose dispute time passed counts as closed). */
                status?: "open" | "resolved" | "disputed" | "closed" | "withdrawn";
            };
            header?: never;
            path: {
                sellerId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description A page of claims. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ClaimPage"];
                };
            };
        };
    };
    "sellerClaims.get": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                claimId: string;
                sellerId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The claim. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ClaimDetail"];
                };
            };
        };
    };
    "sellerClaims.photoUrl": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                claimId: string;
                photoId: string;
                sellerId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The link. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ClaimPhotoUrl"];
                };
            };
        };
    };
    "sellerClaims.resolve": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                claimId: string;
                sellerId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ClaimAnswer"];
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The claim. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ClaimDetail"];
                };
            };
        };
    };
    "sellerCommission.view": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                sellerId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The terms. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CommissionTerms"];
                };
            };
        };
    };
    "sellers.replaceDeliveryZones": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                sellerId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description The version you read; 409 when it changed since. */
                    version: number;
                    /** @description The whole list; a governorate left out is no longer served. */
                    zones: {
                        /** @default 0 */
                        fee?: components["schemas"]["Money"];
                        /**
                         * @description How the seller ships there: a courier company, or its own vehicles.
                         * @enum {string}
                         */
                        mode: "courier" | "self";
                        /** @description A governorate code from GET /v1/regions. */
                        regionCode: string;
                    }[];
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The seller with its zones. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Seller"];
                };
            };
        };
    };
    "sellerInvites.list": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                sellerId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Invites not yet accepted, withdrawn or expired, newest first. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        invites: components["schemas"]["SellerInvite"][];
                    };
                };
            };
        };
    };
    "sellerInvites.create": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                sellerId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /**
                     * @description The role the person gets.
                     * @default member
                     * @enum {string}
                     */
                    role?: "owner" | "member";
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The invite, with its code. */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SellerInviteCreated"];
                };
            };
        };
    };
    "sellerInvites.revoke": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                inviteId: string;
                sellerId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Withdrawn. */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    "sellerMembers.list": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                sellerId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The team, by when they joined. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        members: components["schemas"]["SellerMember"][];
                    };
                };
            };
        };
    };
    "sellerMembers.remove": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                sellerId: string;
                userId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Removed. */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    "sellerMembers.changeRole": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                sellerId: string;
                userId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @enum {string} */
                    role: "owner" | "member";
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The member as they are now. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SellerMember"];
                };
            };
        };
    };
    "sellerOffers.list": {
        parameters: {
            query?: {
                cursor?: string;
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
                limit?: number;
                productId?: string;
                status?: "active" | "paused" | "withdrawn";
            };
            header?: never;
            path: {
                sellerId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description One page of offers. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @description Pass as cursor for the next page. */
                        nextCursor: string | null;
                        offers: components["schemas"]["SellerOffer"][];
                    };
                };
            };
        };
    };
    "sellerOffers.create": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                sellerId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /**
                     * @description The earliest expiry date of the stock on offer, YYYY-MM-DD.
                     * @default null
                     */
                    expiryFrom?: string | null;
                    /**
                     * @description The latest expiry date of the stock on offer, YYYY-MM-DD.
                     * @default null
                     */
                    expiryTo?: string | null;
                    /**
                     * @description Days from the order to the shipment.
                     * @default 0
                     */
                    leadTimeDays?: number;
                    /**
                     * @description Warn when the available quantity falls to this or below.
                     * @default 0
                     */
                    lowStockThreshold?: number;
                    /**
                     * @description The fewest packs a buyer may order.
                     * @default 1
                     */
                    minOrderQuantity?: number;
                    /**
                     * @description A note to buyers about this offer, in whichever language it is written; shown as written.
                     * @default null
                     */
                    note?: string | null;
                    /**
                     * @description Packs on the shelf now.
                     * @default 0
                     */
                    onHand?: number;
                    /**
                     * @description Quantity price breaks; each must cost less per unit than the offer price and than every smaller tier. Replaces the whole list.
                     * @default []
                     */
                    priceTiers?: components["schemas"]["PriceTierInput"][];
                    /**
                     * Format: uuid
                     * @description A published catalog product.
                     */
                    productId: string;
                    /** @description The price per pack for the minimum quantity, in pounds with at most two decimals. */
                    unitPrice: components["schemas"]["Money"];
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The offer. */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SellerOffer"];
                };
            };
        };
    };
    "sellerOffers.get": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                offerId: string;
                sellerId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The offer. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SellerOffer"];
                };
            };
        };
    };
    "sellerOffers.update": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                offerId: string;
                sellerId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    expiryFrom?: string | null;
                    expiryTo?: string | null;
                    leadTimeDays?: number;
                    lowStockThreshold?: number;
                    minOrderQuantity?: number;
                    /** @description A note to buyers about this offer, in whichever language it is written; shown as written. */
                    note?: string | null;
                    /** @description Quantity price breaks; each must cost less per unit than the offer price and than every smaller tier. Replaces the whole list. */
                    priceTiers?: components["schemas"]["PriceTierInput"][];
                    unitPrice?: components["schemas"]["Money"];
                    /** @description The version you read; 409 when it changed since. */
                    version: number;
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The offer as it is now. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SellerOffer"];
                };
            };
        };
    };
    "sellerOffers.pause": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                offerId: string;
                sellerId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description The version you read; 409 when it changed since. */
                    version: number;
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The paused offer. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SellerOffer"];
                };
            };
        };
    };
    "sellerOffers.resume": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                offerId: string;
                sellerId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description The version you read; 409 when it changed since. */
                    version: number;
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The active offer. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SellerOffer"];
                };
            };
        };
    };
    "sellerOffers.setStock": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                offerId: string;
                sellerId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description Packs on the shelf now. */
                    onHand: number;
                    /** @description The count you read before counting; the write happens only while it still holds (409 offers.stock_changed with the current count otherwise). */
                    seen: number;
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The offer with its stock. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SellerOffer"];
                };
            };
        };
    };
    "sellerOffers.withdraw": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                offerId: string;
                sellerId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description The version you read; 409 when it changed since. */
                    version: number;
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The withdrawn offer. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SellerOffer"];
                };
            };
        };
    };
    "sellerOffers.exportCsv": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
                /** @description Only offers in this status; every offer that is not withdrawn when left out. */
                status?: "active" | "paused" | "withdrawn";
                /** @description The header line only: an empty file to fill in. */
                template?: string;
            };
            header?: never;
            path: {
                sellerId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The file. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "text/csv": string;
                };
            };
        };
    };
    "sellerOffers.importCsv": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                sellerId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /**
                     * @description validate runs every row and changes nothing; apply writes them all, or nothing when any row fails.
                     * @default apply
                     * @enum {string}
                     */
                    mode?: "apply" | "validate";
                    /** @description The key POST /v1/uploads gave for an offer_import, once the file is uploaded. */
                    uploadKey: string;
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description What the import did, or would do. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["OfferImportResult"];
                };
            };
        };
    };
    "sellerOrders.list": {
        parameters: {
            query?: {
                /** @description The nextCursor of the previous page. */
                cursor?: string;
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
                limit?: number;
                /** @description Late orders only: waiting for the seller too long (not_accepted), accepted and past the lead time (not_shipped), or either (any). */
                overdue?: "not_accepted" | "not_shipped" | "any";
                status?: "placed" | "accepted" | "rejected" | "shipped" | "delivered" | "delivery_failed" | "cancelled" | "closed";
            };
            header?: never;
            path: {
                sellerId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description A page of orders. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["OrderSummaryPage"];
                };
            };
        };
    };
    "sellerOrders.get": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                orderId: string;
                sellerId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The order. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Order"];
                };
            };
        };
    };
    "sellerOrders.accept": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                orderId: string;
                sellerId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description The version of the order the caller read; a stale one answers 409. */
                    version: number;
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The accepted order. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Order"];
                };
            };
        };
    };
    "sellerOrders.cancel": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                orderId: string;
                sellerId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description Why, in a few words; the other side of the order reads it. */
                    reason: string;
                    /** @description The version of the order the caller read; a stale one answers 409. */
                    version: number;
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The cancelled order. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Order"];
                };
            };
        };
    };
    "sellerOrders.deliver": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                orderId: string;
                sellerId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description The version of the order the caller read; a stale one answers 409. */
                    version: number;
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The delivered order. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Order"];
                };
            };
        };
    };
    "sellerOrders.failDelivery": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                orderId: string;
                sellerId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description Why, in a few words; the other side of the order reads it. */
                    reason: string;
                    /** @description The version of the order the caller read; a stale one answers 409. */
                    version: number;
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The order back with the seller. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Order"];
                };
            };
        };
    };
    "sellerOrders.invoice": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                orderId: string;
                sellerId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The invoice. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["OrderInvoice"];
                };
            };
        };
    };
    "sellerPayments.get": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                orderId: string;
                sellerId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The payment. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Payment"];
                };
            };
        };
    };
    "sellerPayments.confirm": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                orderId: string;
                sellerId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description The version of the payment the caller read; a stale one answers 409. */
                    version: number;
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The payment after the step. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Payment"];
                };
            };
        };
    };
    "sellerPayments.proofFile": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                orderId: string;
                proofId: string;
                sellerId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The link. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PaymentProofFileUrl"];
                };
            };
        };
    };
    "sellerPayments.rejectProof": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                orderId: string;
                proofId: string;
                sellerId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description Why the proof does not show the money; the buyer reads it. */
                    reason: string;
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The payment after the step. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Payment"];
                };
            };
        };
    };
    "sellerPayments.refund": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                orderId: string;
                sellerId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description The reference of the transfer that gave the money back, up to 100 characters. */
                    reference?: string | null;
                    /** @description The version of the payment the caller read; a stale one answers 409. */
                    version: number;
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The payment after the step. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Payment"];
                };
            };
        };
    };
    "sellerOrders.reject": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                orderId: string;
                sellerId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description Why, in a few words; the other side of the order reads it. */
                    reason: string;
                    /** @description The version of the order the caller read; a stale one answers 409. */
                    version: number;
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The rejected order. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Order"];
                };
            };
        };
    };
    "sellerOrders.ship": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                orderId: string;
                sellerId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description The courier company, such as Bosta; leave it out when the seller delivers itself. */
                    courierName?: string;
                    /** @description The courier's tracking number, up to 100 visible characters. */
                    trackingNumber?: string;
                    /** @description The version of the order the caller read; a stale one answers 409. */
                    version: number;
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The shipped order. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Order"];
                };
            };
        };
    };
    "sellerPayments.methods": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                sellerId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The store's methods. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PaymentMethods"];
                };
            };
        };
    };
    "sellerPayments.setInstapay": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                sellerId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description The InstaPay payment address (name@instapay) or the mobile number registered with InstaPay; null turns InstaPay off. */
                    address: string | null;
                    /** @description The version read; 0 when the seller never had an InstaPay account. */
                    version: number;
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The store's methods. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PaymentMethods"];
                };
            };
        };
    };
    "sellerPayments.list": {
        parameters: {
            query?: {
                /** @description The nextCursor of the previous page. */
                cursor?: string;
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
                limit?: number;
                method?: "cod" | "instapay";
                /** @description true: payments with a proof waiting for review; false: without one. */
                proofSubmitted?: string;
                status?: "pending" | "confirmed" | "failed" | "refund_due" | "refunded";
            };
            header?: never;
            path: {
                sellerId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description A page of payments. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PaymentPage"];
                };
            };
        };
    };
    "sellerProductRequests.list": {
        parameters: {
            query?: {
                cursor?: string;
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
                limit?: number;
                status?: "open" | "approved" | "rejected" | "withdrawn";
            };
            header?: never;
            path: {
                sellerId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description A page of requests. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @description Send as cursor for the next page. */
                        nextCursor: string | null;
                        /** @description Newest first. */
                        requests: components["schemas"]["ProductRequest"][];
                    };
                };
            };
        };
    };
    "sellerProductRequests.submit": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                sellerId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ProductRequestInput"];
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The request. */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ProductRequest"];
                };
            };
        };
    };
    "sellerProductRequests.get": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                id: string;
                sellerId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The request. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ProductRequest"];
                };
            };
        };
    };
    "sellerProductRequests.withdraw": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                id: string;
                sellerId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description The version you read; 409 when it changed since. */
                    version: number;
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The request, withdrawn. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ProductRequest"];
                };
            };
        };
    };
    "sellerQuotes.list": {
        parameters: {
            query?: {
                /** @description The nextCursor of the previous page. */
                cursor?: string;
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
                limit?: number;
                /** @description requested: waiting for the store; submitted: waiting for the buyer. A quote whose time ran out may still read as requested or submitted here for up to 15 minutes, though its body says expired. */
                status?: "requested" | "submitted" | "declined" | "withdrawn" | "accepted" | "rejected" | "expired" | "cancelled";
            };
            header?: never;
            path: {
                sellerId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description A page of quotes. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SellerQuotePage"];
                };
            };
        };
    };
    "sellerQuotes.get": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                quoteId: string;
                sellerId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The quote. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SellerQuoteDetail"];
                };
            };
        };
    };
    "sellerQuotes.decline": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                quoteId: string;
                sellerId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description Why, for the other side to read. */
                    reason?: string | null;
                    /** @description The version the caller read; a stale one answers 409 common.version_conflict. */
                    version: number;
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The quote. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SellerQuoteDetail"];
                };
            };
        };
    };
    "sellerQuotes.submit": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                quoteId: string;
                sellerId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description The delivery fee for the order, at most two decimals; the store's fee to the request's governorate when left out. */
                    deliveryFee?: components["schemas"]["Money"] | null;
                    /** @description One line per item the store quotes; items left out are not quoted. */
                    lines: {
                        /**
                         * Format: uuid
                         * @description The request's item the line prices.
                         */
                        itemId: string;
                        /**
                         * Format: uuid
                         * @description The store's own offer on the item's product, delivering to the request's governorate: an order from the quote holds its stock.
                         */
                        offerId: string;
                        /** @description Packs quoted; the item's quantity when left out. */
                        quantity?: number;
                        /** @description The price per pack, above zero with at most two decimals, and no more than the offer's own price for that many packs. */
                        unitPrice: components["schemas"]["Money"];
                    }[];
                    /** @description For the buyer, in any language. */
                    note?: string | null;
                    /**
                     * Format: date-time
                     * @description Until when the prices hold: later than now and at most 30 days ahead.
                     */
                    validUntil: string;
                    /** @description The version the caller read; a stale one answers 409 common.version_conflict. */
                    version: number;
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The quote. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SellerQuoteDetail"];
                };
            };
        };
    };
    "sellerQuotes.withdraw": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                quoteId: string;
                sellerId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description The version the caller read; a stale one answers 409 common.version_conflict. */
                    version: number;
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The quote. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SellerQuoteDetail"];
                };
            };
        };
    };
    "sellerReports.products": {
        parameters: {
            query?: {
                /** @description The first Cairo day, included. Defaults to 30 days up to `to`. */
                from?: string;
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
                /** @description How many products. */
                limit?: number;
                /** @description The last Cairo day, included. Defaults to today. */
                to?: string;
            };
            header?: never;
            path: {
                sellerId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The report. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["StoreTopProducts"];
                };
            };
        };
    };
    "sellerReports.sales": {
        parameters: {
            query?: {
                /** @description The first Cairo day, included. Defaults to 30 days up to `to`. */
                from?: string;
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
                /** @description The last Cairo day, included. Defaults to today. */
                to?: string;
            };
            header?: never;
            path: {
                sellerId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The report. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["StoreSalesReport"];
                };
            };
        };
    };
    "sellerStatements.adjustmentList": {
        parameters: {
            query?: {
                /** @description The nextCursor of the previous page. */
                cursor?: string;
                kind?: "claim_refund" | "correction" | "carried_credit";
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
                limit?: number;
                /** @description true: only those waiting for a statement; false: only those on one. */
                waiting?: string;
            };
            header?: never;
            path: {
                sellerId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description A page of adjustments. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["StatementAdjustmentPage"];
                };
            };
        };
    };
    "sellerStatements.list": {
        parameters: {
            query?: {
                /** @description The nextCursor of the previous page. */
                cursor?: string;
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
                limit?: number;
                /** @description A Cairo calendar month, yyyy-mm. */
                month?: string;
                /** @description true: only statements overdue now (open past the due date and the grace days); false: only the others. */
                overdue?: string;
                status?: "open" | "settled";
            };
            header?: never;
            path: {
                sellerId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description A page of statements. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SettlementStatementPage"];
                };
            };
        };
    };
    "sellerStatements.get": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                sellerId: string;
                statementId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The statement. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SettlementStatementDetail"];
                };
            };
        };
    };
    "sellers.statusChanges": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path: {
                sellerId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description The steps, oldest first. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @description Every step, oldest first. */
                        changes: components["schemas"]["SellerStatusChange"][];
                    };
                };
            };
        };
    };
    "uploads.start": {
        parameters: {
            query?: {
                /** @description The response language. Without it, Accept-Language decides, then Arabic. */
                lang?: "ar" | "en";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description The MIME type, such as image/jpeg. */
                    contentType: string;
                    /**
                     * @description What the file is for. Documents (verification_document, payment_proof) take PDF, JPEG, PNG and WebP up to 10 MB; claim_photo takes images up to 10 MB; product_image images up to 5 MB; catalog_import a CSV file (text/csv, application/vnd.ms-excel or text/plain) up to 20 MB.
                     * @enum {string}
                     */
                    kind: "verification_document" | "payment_proof" | "claim_photo" | "product_image" | "catalog_import" | "offer_import";
                    /** @description The file size. */
                    sizeBytes: number;
                };
            };
        };
        responses: {
            /** @description The request was refused; code says why and errors lists invalid fields. */
            "4XX": {
                headers: {
                    /** @description On 429: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Something failed on our side. A 503 is temporary: retry after Retry-After. */
            "5XX": {
                headers: {
                    /** @description On 503: seconds to wait before trying again. */
                    "Retry-After"?: number;
                    /** @description The support code; the same value as requestId in the body. */
                    "X-Request-Id"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ProblemDetails"];
                };
            };
            /** @description Where and how to upload. */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["UploadPolicy"];
                };
            };
        };
    };
}
