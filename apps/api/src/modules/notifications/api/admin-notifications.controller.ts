import { Body, Controller, Get, HttpCode, Param, Post, Put, Query } from '@nestjs/common';
import { ApiAcceptedResponse, ApiBearerAuth, ApiOkResponse, ApiOperation } from '@nestjs/swagger';
import type { z } from 'zod';
import { Roles } from '../../../shared/auth/decorators.js';
import { Deliveries } from '../application/deliveries.js';
import { NotificationTemplates } from '../application/templates.js';
import { deliveryBody, templateBody } from './bodies.js';
import {
  DeliveryIdParam,
  DeliveryListQuery,
  DeliveryListResponse,
  DeliveryResponse,
  MessagePreviewResponse,
  PreviewRequest,
  TemplateKeyParam,
  TemplateListResponse,
  TemplateResponse,
  TestMessageRequest,
  TestMessageResponse,
  UpdateTemplateRequest,
} from './schemas.js';

/**
 * The staff side of messages: the templates (the words of every message the platform sends),
 * a preview, the delivery log with masked addresses, retries, and test messages. Ops read;
 * admins change the words, retry and send tests.
 */
@Controller('admin/notifications')
@ApiBearerAuth()
export class AdminNotificationsController {
  constructor(
    private readonly templates: NotificationTemplates,
    private readonly deliveries: Deliveries,
  ) {}

  @Get('templates')
  @Roles('ops')
  @ApiOperation({
    summary: 'The message templates',
    description:
      'Every message the platform sends, with its words in each language, its channels and whether it is on. The code decides when a message goes; staff decide the words.',
  })
  @ApiOkResponse({ description: 'The templates, by key.', standardSchema: TemplateListResponse })
  async list(): Promise<z.infer<typeof TemplateListResponse>> {
    return { templates: (await this.templates.list()).map(templateBody) };
  }

  @Get('templates/:key')
  @Roles('ops')
  @ApiOperation({ summary: 'One template' })
  @ApiOkResponse({ description: 'The template.', standardSchema: TemplateResponse })
  async get(
    @Param('key', { schema: TemplateKeyParam }) key: string,
  ): Promise<z.infer<typeof TemplateResponse>> {
    return templateBody(await this.templates.get(key));
  }

  @Put('templates/:key')
  @Roles('admin')
  @ApiOperation({
    summary: 'Change a template',
    description:
      'Replaces the channels and every translation. A text must format as an ICU message and use only the values the message carries; an enabled template needs a body in every required language, a subject when email is a channel, and an approved WhatsApp template when WhatsApp is (422 notifications.template_incomplete lists each gap). Carries the version read; 409 when stale. Every change is an audit entry.',
  })
  @ApiOkResponse({ description: 'The template as saved.', standardSchema: TemplateResponse })
  async update(
    @Param('key', { schema: TemplateKeyParam }) key: string,
    @Body({ schema: UpdateTemplateRequest }) body: z.infer<typeof UpdateTemplateRequest>,
  ): Promise<z.infer<typeof TemplateResponse>> {
    const updated = await this.templates.update(key, {
      description: body.description,
      enabled: body.enabled,
      channels: body.channels,
      translations: Object.entries(body.translations).map(([languageCode, translation]) => ({
        languageCode,
        subject: translation.subject ?? null,
        body: translation.body,
        whatsapp:
          translation.whatsapp === undefined || translation.whatsapp === null
            ? null
            : {
                templateName: translation.whatsapp.templateName,
                languageCode: translation.whatsapp.languageCode,
                reviewStatus: translation.whatsapp.reviewStatus,
                parameters: translation.whatsapp.parameters,
              },
      })),
      version: body.version,
    });
    return templateBody(updated);
  }

  @Post('templates/:key/preview')
  @HttpCode(200)
  @Roles('ops')
  @ApiOperation({
    summary: 'Preview a template',
    description:
      "The saved words of one language as a person would read them, with the message's sample values unless values are given.",
  })
  @ApiOkResponse({ description: 'The rendered text.', standardSchema: MessagePreviewResponse })
  async preview(
    @Param('key', { schema: TemplateKeyParam }) key: string,
    @Body({ schema: PreviewRequest }) body: z.infer<typeof PreviewRequest>,
  ): Promise<z.infer<typeof MessagePreviewResponse>> {
    const preview = await this.templates.preview(key, body.language, body.values);
    return {
      languageCode: preview.languageCode,
      subject: preview.subject,
      body: preview.body,
      whatsapp:
        preview.whatsapp === null
          ? null
          : {
              templateName: preview.whatsapp.templateName,
              languageCode: preview.whatsapp.languageCode,
              parameters: [...preview.whatsapp.parameters],
            },
    };
  }

  @Post('test-messages')
  @HttpCode(202)
  @Roles('admin')
  @ApiOperation({
    summary: 'Send a test message to a person',
    description:
      'Queues the test template to the person in their language on each channel (their own channels unless some are named; 422 notifications.no_address_for_channel for a named channel they have no address for). The worker sends it; GET /v1/admin/notifications/deliveries shows what happened.',
  })
  @ApiAcceptedResponse({
    description: 'The deliveries queued or skipped.',
    standardSchema: TestMessageResponse,
  })
  async sendTest(
    @Body({ schema: TestMessageRequest }) body: z.infer<typeof TestMessageRequest>,
  ): Promise<z.infer<typeof TestMessageResponse>> {
    const deliveries = await this.deliveries.sendTestMessage(body.userId, body.channels);
    return { deliveries: deliveries.map(deliveryBody) };
  }

  @Get('deliveries')
  @Roles('ops')
  @ApiOperation({
    summary: 'What was sent',
    description:
      'Newest first; filter by person, status, channel or template. Addresses are masked. For older rows send the previous answer’s nextCursor as before.',
  })
  @ApiOkResponse({ description: 'One page of deliveries.', standardSchema: DeliveryListResponse })
  async listDeliveries(
    @Query({ schema: DeliveryListQuery }) query: z.infer<typeof DeliveryListQuery>,
  ): Promise<z.infer<typeof DeliveryListResponse>> {
    const { before, limit, ...filter } = query;
    const page = await this.deliveries.list(filter, limit, before);
    return { deliveries: page.deliveries.map(deliveryBody), nextCursor: page.nextCursor };
  }

  @Get('deliveries/:deliveryId')
  @Roles('ops')
  @ApiOperation({ summary: 'One delivery' })
  @ApiOkResponse({ description: 'The delivery.', standardSchema: DeliveryResponse })
  async getDelivery(
    @Param('deliveryId', { schema: DeliveryIdParam }) deliveryId: string,
  ): Promise<z.infer<typeof DeliveryResponse>> {
    return deliveryBody(await this.deliveries.get(deliveryId));
  }

  @Post('deliveries/:deliveryId/retry')
  @HttpCode(202)
  @Roles('admin')
  @ApiOperation({
    summary: 'Send a failed delivery again',
    description: 'Queues it again; 409 notifications.delivery_not_failed unless it failed.',
  })
  @ApiAcceptedResponse({ description: 'The delivery, queued.', standardSchema: DeliveryResponse })
  async retry(
    @Param('deliveryId', { schema: DeliveryIdParam }) deliveryId: string,
  ): Promise<z.infer<typeof DeliveryResponse>> {
    return deliveryBody(await this.deliveries.retry(deliveryId));
  }
}
