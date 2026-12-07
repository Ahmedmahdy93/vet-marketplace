import 'reflect-metadata';
import { Controller, Get, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { DomainError } from '@vet/contracts';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/create-app.js';
import { DatabaseUnavailableError } from '../src/shared/database/index.js';
import {
  ERROR_REPORTER,
  type ErrorReportContext,
  type ErrorReporter,
} from '../src/shared/sentry/index.js';
import { Public } from '../src/shared/auth/index.js';

type App = Parameters<typeof request>[0];

/** Routes that exist only in this test. */
@Public()
@Controller('failures')
class FailuresController {
  @Get('boom')
  boom(): never {
    throw new Error('unexpected');
  }

  @Get('statement-timeout')
  statementTimeout(): never {
    throw new DatabaseUnavailableError(new Error('canceling statement'), 1, '57014');
  }

  @Get('busy')
  busy(): never {
    throw new DatabaseUnavailableError(new Error('lock_not_available'), 4, '55P03');
  }

  @Get('conflict')
  conflict(): never {
    throw new DomainError('common.version_conflict');
  }
}

class RecordingReporter implements ErrorReporter {
  readonly reports: { error: unknown; context: ErrorReportContext | undefined }[] = [];

  report(error: unknown, context?: ErrorReportContext): void {
    this.reports.push({ error, context });
  }

  close(): Promise<void> {
    return Promise.resolve();
  }
}

describe('error reporting', () => {
  let app: INestApplication;
  const reporter = new RecordingReporter();
  const server = (): App => app.getHttpServer() as App;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
      controllers: [FailuresController],
    })
      .overrideProvider(ERROR_REPORTER)
      .useValue(reporter)
      .compile();
    app = configureApp(moduleRef.createNestApplication({ logger: false }));
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('reports a 500 with the request id and the code as tags', async () => {
    const res = await request(server()).get('/v1/failures/boom');
    expect(res.status).toBe(500);
    expect(reporter.reports).toHaveLength(1);
    expect(reporter.reports[0]?.context).toEqual({
      requestId: res.headers['x-request-id'],
      code: 'common.internal_error',
    });
    expect((reporter.reports[0]?.error as Error).message).toBe('unexpected');
  });

  it('reports a statement timeout', async () => {
    reporter.reports.length = 0;
    const res = await request(server()).get('/v1/failures/statement-timeout');
    expect(res.status).toBe(503);
    expect(reporter.reports.map((r) => r.context?.code)).toEqual(['common.service_unavailable']);
  });

  it('does not report a busy database, a client error or a missing route', async () => {
    reporter.reports.length = 0;
    expect((await request(server()).get('/v1/failures/busy')).status).toBe(503);
    expect((await request(server()).get('/v1/failures/conflict')).status).toBe(409);
    expect((await request(server()).get('/v1/nothing')).status).toBe(404);
    expect(reporter.reports).toEqual([]);
  });
});
