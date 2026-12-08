import { type DynamicModule, Module } from '@nestjs/common';
import { LoggerModule } from 'nestjs-pino';
import { type DestinationStream, destination } from 'pino';
import pretty from 'pino-pretty';
import { httpLoggingOptions, loggingSettings, type ProcessName } from './pino-options.js';

/**
 * Where log lines go: stdout, which ECS ships to CloudWatch, or a coloured terminal stream in
 * development. Tests override this provider with a stream of their own.
 */
export const LOG_DESTINATION = Symbol('LogDestination');

@Module({})
class LogDestinationModule {
  static forRoot(process: ProcessName): DynamicModule {
    return {
      module: LogDestinationModule,
      providers: [
        {
          provide: LOG_DESTINATION,
          useFactory: (): DestinationStream =>
            loggingSettings(process).pretty
              ? pretty({ colorize: true, translateTime: 'HH:MM:ss.l', ignore: 'process' })
              : destination({ fd: 1, sync: true }),
        },
      ],
      exports: [LOG_DESTINATION],
    };
  }
}

/**
 * pino JSON logs through nestjs-pino (see "Logging and alerts" in the architecture doc). Once in
 * AppModule and WorkerModule; every class then logs with NestJS's own `Logger`, which
 * `configureApp` routes here, and every line carries the request id.
 */
@Module({})
export class LoggingModule {
  static forRoot(options: { process: ProcessName }): DynamicModule {
    return {
      module: LoggingModule,
      global: true,
      imports: [
        LoggerModule.forRootAsync({
          imports: [LogDestinationModule.forRoot(options.process)],
          inject: [LOG_DESTINATION],
          useFactory: (stream: DestinationStream) => ({
            pinoHttp: [httpLoggingOptions(loggingSettings(options.process)), stream],
          }),
        }),
      ],
    };
  }
}
