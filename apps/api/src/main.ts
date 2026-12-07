import 'reflect-metadata';
import { Logger } from 'nestjs-pino';
import { createApp } from './create-app.js';
import { exitOnCrash } from './shared/logging/index.js';

const app = await createApp();
const logger = app.get(Logger);
exitOnCrash(logger);
const port = Number.parseInt(process.env.PORT ?? '3000', 10);
await app.listen(port);
logger.log({ port }, 'API listening', 'Bootstrap');
