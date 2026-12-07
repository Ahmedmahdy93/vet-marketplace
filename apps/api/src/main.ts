import 'reflect-metadata';
import { Logger } from 'nestjs-pino';
import { createApp } from './create-app.js';
import { exitOnCrash } from './shared/logging/index.js';
import { ERROR_REPORTER, type ErrorReporter } from './shared/sentry/index.js';

const app = await createApp();
const logger = app.get(Logger);
exitOnCrash(logger, app.get<ErrorReporter>(ERROR_REPORTER));
const port = Number.parseInt(process.env.PORT ?? '3000', 10);
await app.listen(port);
logger.log({ port }, 'API listening', 'Bootstrap');
