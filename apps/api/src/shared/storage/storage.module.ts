import { type DynamicModule, Module } from '@nestjs/common';
import { uuidv7 } from '../ids/uuidv7.js';
import { STORAGE_CONFIG, type StorageConfig, storageConfig } from './config.js';
import { OBJECT_STORAGE, type ObjectStorage } from './object-storage.js';
import { S3ObjectStorage, UnavailableObjectStorage } from './s3-object-storage.js';
import { Uploads } from './uploads.js';

/**
 * The uploads bucket (see "Security", Files, in the architecture doc). `forRoot` goes once in
 * AppModule and WorkerModule; a module that attaches files binds a port of its own to
 * `OBJECT_STORAGE`. Tests replace `OBJECT_STORAGE` or point `S3_ENDPOINT` at a stand-in.
 */
@Module({})
export class StorageModule {
  static forRoot(): DynamicModule {
    return {
      module: StorageModule,
      global: true,
      providers: [
        { provide: STORAGE_CONFIG, useFactory: () => storageConfig(process.env) },
        {
          provide: OBJECT_STORAGE,
          useFactory: (config: StorageConfig): ObjectStorage =>
            config.configured ? new S3ObjectStorage(config) : new UnavailableObjectStorage(),
          inject: [STORAGE_CONFIG],
        },
        {
          provide: Uploads,
          useFactory: (storage: ObjectStorage) =>
            new Uploads(storage, (now) => uuidv7(now.getTime())),
          inject: [OBJECT_STORAGE],
        },
      ],
      exports: [STORAGE_CONFIG, OBJECT_STORAGE, Uploads],
    };
  }
}
