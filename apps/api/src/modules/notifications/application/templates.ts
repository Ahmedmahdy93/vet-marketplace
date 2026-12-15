import { DomainError } from '@vet/contracts';
import type { UnitOfWork } from '../../../shared/database/unit-of-work.js';
import { auditEvent } from '../../../shared/events/audit.js';
import { diffFlat } from '../../../shared/events/flat-diff.js';
import {
  renderTranslation,
  type MessageValues,
  whatsappValues,
  withAmounts,
  withDates,
} from '../domain/render.js';
import {
  amountsOf,
  datesOf,
  flattenTemplate,
  isTemplateKey,
  type MessageKind,
  messageKind,
  type Template,
  templateGaps,
  type TemplateInput,
} from '../domain/template.js';
import type { EventPublisher, LanguageDirectory, TemplatesRepository } from './ports.js';

export interface TemplateUpdateInput extends TemplateInput {
  readonly description?: string | undefined;
  /** The version the client read; 409 `common.version_conflict` when stale. */
  readonly version: number;
}

export interface MessagePreview {
  readonly languageCode: string;
  readonly subject: string | null;
  readonly body: string;
  readonly whatsapp: {
    readonly templateName: string;
    readonly languageCode: string;
    readonly parameters: readonly string[];
  } | null;
}

/**
 * The words of every message the platform sends, edited by staff (the code decides when a
 * message goes and which values it carries; `MESSAGE_KINDS` lists them). A save is refused
 * with the gaps listed (422 `notifications.template_incomplete`), and every save is an audit
 * entry: the words are not personal data.
 */
export class NotificationTemplates {
  constructor(
    private readonly templates: TemplatesRepository,
    private readonly languages: LanguageDirectory,
    private readonly uow: UnitOfWork,
    private readonly events: EventPublisher,
  ) {}

  list(): Promise<readonly Template[]> {
    return this.templates.list();
  }

  /** 404 `common.not_found` for a key the code does not send. */
  async get(key: string): Promise<Template> {
    const template = isTemplateKey(key) ? await this.templates.find(key) : undefined;
    if (template === undefined) throw new DomainError('common.not_found');
    return template;
  }

  async update(key: string, input: TemplateUpdateInput, now: Date = new Date()): Promise<Template> {
    if (!isTemplateKey(key)) throw new DomainError('common.not_found');
    const gaps = templateGaps(input, messageKind(key), (await this.languages.snapshot()).required);
    if (gaps.length > 0) throw new DomainError('notifications.template_incomplete', {}, gaps);
    return this.uow.run(async () => {
      const current = await this.get(key);
      const updated = await this.templates.update(key, input, input.version, now);
      if (updated === undefined) throw new DomainError('common.version_conflict');
      const diff = diffFlat(flattenTemplate(current), flattenTemplate(updated));
      await this.events.publish(
        auditEvent({
          module: 'notifications',
          aggregateId: updated.id,
          sequenceNumber: updated.version,
          record: {
            action: 'template.updated',
            entityType: 'notifications.template',
            entityId: key,
            changedFields: diff.changedFields,
            before: diff.before,
            after: diff.after,
          },
        }),
      );
      return updated;
    });
  }

  /** The template as a person would read it, with the kind's sample values unless others are given. */
  async preview(
    key: string,
    languageCode: string,
    values: MessageValues = {},
  ): Promise<MessagePreview> {
    const template = await this.get(key);
    const translation = template.translations.find((row) => row.languageCode === languageCode);
    if (translation === undefined) throw new DomainError('common.not_found');
    const kind: MessageKind = isTemplateKey(template.key)
      ? messageKind(template.key)
      : { params: [], sample: {} };
    const merged = withDates(
      withAmounts({ ...kind.sample, ...values }, amountsOf(kind), languageCode),
      datesOf(kind),
      languageCode,
    );
    const rendered = renderTranslation(translation, languageCode, merged);
    return {
      languageCode,
      subject: rendered.subject,
      body: rendered.body,
      whatsapp:
        translation.whatsapp === null
          ? null
          : {
              templateName: translation.whatsapp.templateName,
              languageCode: translation.whatsapp.languageCode,
              parameters: whatsappValues(translation.whatsapp.parameters, merged),
            },
    };
  }
}
