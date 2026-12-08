import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { Logger } from 'nestjs-pino';
import { exitOnCrash } from './shared/logging/index.js';
import { WorkerModule } from './worker.module.js';

const worker = await NestFactory.createApplicationContext(WorkerModule, { bufferLogs: true });
const logger = worker.get(Logger);
worker.useLogger(logger);
worker.flushLogs();
exitOnCrash(logger);
worker.enableShutdownHooks();
logger.log('Worker started', 'Bootstrap');
