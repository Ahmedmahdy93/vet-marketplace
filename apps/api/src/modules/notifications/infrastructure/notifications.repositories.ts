import { type Selectable, sql } from 'kysely';
import type { ModuleDatabase } from '../../../shared/database/module-database.js';
import type {
  DeliveriesRepository,
  DeliveryFilter,
  TemplatesRepository,
} from '../application/ports.js';
import {
  type Delivery,
  isDeliveryStatus,
  isSkipReason,
  type NewDelivery,
} from '../domain/delivery.js';
import {
  type Channel,
  isChannel,
  isWhatsAppReviewStatus,
  type Template,
  type TemplateInput,
  type TemplateTranslation,
} from '../domain/template.js';
import type {
  DB,
  Deliveries,
  TemplateChannels,
  Templates,
  TemplateTranslations,
  TemplateWhatsappParameters,
} from './database.types.js';

function toTranslation(
  row: Selectable<TemplateTranslations>,
  parameters: readonly string[],
): TemplateTranslation {
  const whatsapp =
    row.whatsappTemplateName !== null &&
    row.whatsappLanguageCode !== null &&
    row.whatsappReviewStatus !== null &&
    isWhatsAppReviewStatus(row.whatsappReviewStatus)
      ? {
          templateName: row.whatsappTemplateName,
          languageCode: row.whatsappLanguageCode,
          reviewStatus: row.whatsappReviewStatus,
          parameters,
        }
      : null;
  return { languageCode: row.languageCode, subject: row.subject, body: row.body, whatsapp };
}

function toTemplate(
  row: Selectable<Templates>,
  channels: readonly Selectable<TemplateChannels>[],
  translations: readonly Selectable<TemplateTranslations>[],
  parameters: readonly Selectable<TemplateWhatsappParameters>[],
): Template {
  return {
    key: row.key,
    id: row.id,
    description: row.description,
    enabled: row.enabled,
    channels: channels
      .map((channel) => channel.channel)
      .filter((channel): channel is Channel => isChannel(channel)),
    translations: translations.map((translation) =>
      toTranslation(
        translation,
        parameters
          .filter((parameter) => parameter.languageCode === translation.languageCode)
          .sort((a, b) => a.position - b.position)
          .map((parameter) => parameter.name),
      ),
    ),
    version: Number(row.version),
    updatedAt: row.updatedAt,
  };
}

export class KyselyTemplatesRepository implements TemplatesRepository {
  constructor(private readonly db: ModuleDatabase<DB>) {}

  async list(): Promise<readonly Template[]> {
    const rows = await this.db.query.selectFrom('templates').selectAll().orderBy('key').execute();
    return this.assemble(rows);
  }

  async find(key: string): Promise<Template | undefined> {
    const row = await this.db.query
      .selectFrom('templates')
      .selectAll()
      .where('key', '=', key)
      .executeTakeFirst();
    if (row === undefined) return undefined;
    return (await this.assemble([row]))[0];
  }

  async update(
    key: string,
    input: TemplateInput & { readonly description?: string | undefined },
    expectedVersion: number,
    now: Date,
  ): Promise<Template | undefined> {
    const row = await this.db.query
      .updateTable('templates')
      .set({
        enabled: input.enabled,
        ...(input.description === undefined ? {} : { description: input.description }),
        version: sql`version + 1`,
        updatedAt: now,
      })
      .where('key', '=', key)
      .where('version', '=', String(expectedVersion))
      .returning('key')
      .executeTakeFirst();
    if (row === undefined) return undefined;
    await this.db.query.deleteFrom('templateChannels').where('templateKey', '=', key).execute();
    if (input.channels.length > 0) {
      await this.db.query
        .insertInto('templateChannels')
        .values(input.channels.map((channel) => ({ templateKey: key, channel })))
        .execute();
    }
    // Parameters go with their translation (ON DELETE CASCADE).
    await this.db.query.deleteFrom('templateTranslations').where('templateKey', '=', key).execute();
    if (input.translations.length > 0) {
      await this.db.query
        .insertInto('templateTranslations')
        .values(
          input.translations.map((translation) => ({
            templateKey: key,
            languageCode: translation.languageCode,
            subject: translation.subject,
            body: translation.body,
            whatsappTemplateName: translation.whatsapp?.templateName ?? null,
            whatsappLanguageCode: translation.whatsapp?.languageCode ?? null,
            whatsappReviewStatus: translation.whatsapp?.reviewStatus ?? null,
            updatedAt: now,
          })),
        )
        .execute();
      const parameters = input.translations.flatMap((translation) =>
        (translation.whatsapp?.parameters ?? []).map((name, index) => ({
          templateKey: key,
          languageCode: translation.languageCode,
          position: index + 1,
          name,
        })),
      );
      if (parameters.length > 0) {
        await this.db.query.insertInto('templateWhatsappParameters').values(parameters).execute();
      }
    }
    return this.find(key);
  }

  private async assemble(rows: readonly Selectable<Templates>[]): Promise<Template[]> {
    if (rows.length === 0) return [];
    const keys = rows.map((row) => row.key);
    const [channels, translations, parameters] = await Promise.all([
      this.db.query
        .selectFrom('templateChannels')
        .selectAll()
        .where('templateKey', 'in', keys)
        .orderBy('channel')
        .execute(),
      this.db.query
        .selectFrom('templateTranslations')
        .selectAll()
        .where('templateKey', 'in', keys)
        .orderBy('languageCode')
        .execute(),
      this.db.query
        .selectFrom('templateWhatsappParameters')
        .selectAll()
        .where('templateKey', 'in', keys)
        .execute(),
    ]);
    return rows.map((row) =>
      toTemplate(
        row,
        channels.filter((channel) => channel.templateKey === row.key),
        translations.filter((translation) => translation.templateKey === row.key),
        parameters.filter((parameter) => parameter.templateKey === row.key),
      ),
    );
  }
}

function toDelivery(row: Selectable<Deliveries>): Delivery {
  return {
    id: row.id,
    eventId: row.eventId,
    eventType: row.eventType,
    userId: row.userId,
    channel: isChannel(row.channel) ? row.channel : 'sms',
    templateKey: row.templateKey,
    languageCode: row.languageCode,
    recipientAddress: row.recipientAddress,
    subject: row.subject,
    body: row.body,
    status: isDeliveryStatus(row.status) ? row.status : 'failed',
    skipReason: row.skipReason !== null && isSkipReason(row.skipReason) ? row.skipReason : null,
    error: row.error,
    providerMessageId: row.providerMessageId,
    attempts: row.attempts,
    createdAt: row.createdAt,
    enqueuedAt: row.enqueuedAt,
    sentAt: row.sentAt,
    failedAt: row.failedAt,
  };
}

export class KyselyDeliveriesRepository implements DeliveriesRepository {
  constructor(private readonly db: ModuleDatabase<DB>) {}

  async insertMany(rows: readonly NewDelivery[]): Promise<void> {
    if (rows.length === 0) return;
    await this.db.query
      .insertInto('deliveries')
      .values(
        rows.map((row) => ({
          id: row.id,
          eventId: row.eventId,
          eventType: row.eventType,
          userId: row.userId,
          channel: row.channel,
          templateKey: row.templateKey,
          languageCode: row.languageCode,
          recipientAddress: row.recipientAddress,
          subject: row.subject,
          body: row.body,
          status: row.status,
          skipReason: row.skipReason,
        })),
      )
      .onConflict((conflict) => conflict.columns(['eventId', 'userId', 'channel']).doNothing())
      .execute();
  }

  async find(id: string): Promise<Delivery | undefined> {
    const row = await this.db.query
      .selectFrom('deliveries')
      .selectAll()
      .where('id', '=', id)
      .executeTakeFirst();
    return row === undefined ? undefined : toDelivery(row);
  }

  async findMany(ids: readonly string[]): Promise<readonly Delivery[]> {
    if (ids.length === 0) return [];
    const rows = await this.db.query
      .selectFrom('deliveries')
      .selectAll()
      .where('id', 'in', [...ids])
      .orderBy('id')
      .execute();
    return rows.map(toDelivery);
  }

  async list(filter: DeliveryFilter, limit: number, before?: string): Promise<readonly Delivery[]> {
    let query = this.db.query
      .selectFrom('deliveries')
      .selectAll()
      .orderBy('id', 'desc')
      .limit(limit);
    if (filter.userId !== undefined) query = query.where('userId', '=', filter.userId);
    if (filter.status !== undefined) query = query.where('status', '=', filter.status);
    if (filter.channel !== undefined) query = query.where('channel', '=', filter.channel);
    if (filter.templateKey !== undefined)
      query = query.where('templateKey', '=', filter.templateKey);
    if (before !== undefined) query = query.where('id', '<', before);
    const rows = await query.execute();
    return rows.map(toDelivery);
  }

  async claimQueued(limit: number): Promise<readonly Delivery[]> {
    const rows = await this.db.query
      .selectFrom('deliveries')
      .selectAll()
      .where('status', '=', 'queued')
      .where('enqueuedAt', 'is', null)
      .orderBy('createdAt')
      .orderBy('id')
      .limit(limit)
      .forUpdate()
      .skipLocked()
      .execute();
    return rows.map(toDelivery);
  }

  async markEnqueued(ids: readonly string[], now: Date): Promise<void> {
    if (ids.length === 0) return;
    await this.db.query
      .updateTable('deliveries')
      .set({ enqueuedAt: now })
      .where('id', 'in', [...ids])
      .execute();
  }

  async startSending(id: string): Promise<Delivery | undefined> {
    const row = await this.db.query
      .updateTable('deliveries')
      .set({ status: 'sending', attempts: sql`attempts + 1` })
      .where('id', '=', id)
      .where('status', 'in', ['queued', 'sending'])
      .where('enqueuedAt', 'is not', null)
      .returningAll()
      .executeTakeFirst();
    return row === undefined ? undefined : toDelivery(row);
  }

  async markSent(id: string, providerMessageId: string | null, now: Date): Promise<void> {
    await this.db.query
      .updateTable('deliveries')
      .set({ status: 'sent', sentAt: now, providerMessageId, error: null })
      .where('id', '=', id)
      .execute();
  }

  async markAttemptFailed(id: string, error: string): Promise<void> {
    await this.db.query
      .updateTable('deliveries')
      .set({ status: 'queued', error })
      .where('id', '=', id)
      .where('status', '=', 'sending')
      .execute();
  }

  async markFailed(id: string, error: string, now: Date): Promise<void> {
    await this.db.query
      .updateTable('deliveries')
      .set({ status: 'failed', error, failedAt: now })
      .where('id', '=', id)
      .execute();
  }

  async requeue(id: string): Promise<Delivery | undefined> {
    const row = await this.db.query
      .updateTable('deliveries')
      .set({ status: 'queued', enqueuedAt: null, error: null, failedAt: null })
      .where('id', '=', id)
      .where('status', '=', 'failed')
      .returningAll()
      .executeTakeFirst();
    return row === undefined ? undefined : toDelivery(row);
  }

  async clearForUser(userId: string): Promise<number> {
    const result = await this.db.query
      .updateTable('deliveries')
      .set({ recipientAddress: null, subject: null, body: null })
      .where('userId', '=', userId)
      .where((eb) => eb.or([eb('recipientAddress', 'is not', null), eb('body', 'is not', null)]))
      .executeTakeFirst();
    return Number(result.numUpdatedRows);
  }
}
