import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation } from '@nestjs/swagger';
import type { z } from 'zod';
import { Roles } from '../../../shared/auth/decorators.js';
import { AuditLog } from '../application/audit-log.js';
import type { AuditEntry } from '../domain/audit-entry.js';
import { AuditEntryResponse, AuditLogQuery, AuditLogResponse } from './schemas.js';

function entryBody(entry: AuditEntry): z.infer<typeof AuditEntryResponse> {
  return {
    id: entry.id,
    actorId: entry.actorId,
    action: entry.action,
    entityType: entry.entityType,
    entityId: entry.entityId,
    changedFields: [...entry.changedFields],
    before: entry.before,
    after: entry.after,
    requestId: entry.requestId,
    occurredAt: entry.occurredAt.toISOString(),
  };
}

@Controller('admin/audit-log')
@ApiBearerAuth()
export class AdminAuditLogController {
  constructor(private readonly auditLog: AuditLog) {}

  @Get()
  @Roles('ops')
  @ApiOperation({
    summary: 'Who changed what',
    description:
      'Newest first. Filter by entity or actor; for older entries send the previous answer’s nextCursor as before. Values never include personal data; actor names come from GET /v1/admin/users.',
  })
  @ApiOkResponse({ description: 'One page of entries.', standardSchema: AuditLogResponse })
  async list(
    @Query({ schema: AuditLogQuery }) query: z.infer<typeof AuditLogQuery>,
  ): Promise<z.infer<typeof AuditLogResponse>> {
    const { before, limit, ...filter } = query;
    const page = await this.auditLog.list(filter, limit, before);
    return { entries: page.entries.map(entryBody), nextCursor: page.nextCursor };
  }
}
