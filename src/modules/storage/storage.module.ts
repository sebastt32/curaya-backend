import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac } from 'node:crypto';
import type { Env } from '../../config/env.js';
import { Clock } from '../../shared/time/clock.js';
import { FileStorage } from './file-storage.port.js';
import { FileUrlSigner } from './file-url-signer.js';
import { FilesController } from './files.controller.js';
import { LocalDiskStorage } from './local-disk.storage.js';
import { SupabaseStorage } from './supabase.storage.js';

@Global()
@Module({
  controllers: [FilesController],
  providers: [
    {
      provide: FileUrlSigner,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => {
        const explicit = config.get('FILE_URL_SECRET', { infer: true });
        const derived = createHmac(
          'sha256',
          config.get('JWT_ACCESS_SECRET', { infer: true }),
        )
          .update('curaya-file-urls')
          .digest('hex');
        return new FileUrlSigner(explicit ?? derived);
      },
    },
    {
      provide: FileStorage,
      inject: [ConfigService, FileUrlSigner, Clock],
      useFactory: (
        config: ConfigService<Env, true>,
        signer: FileUrlSigner,
        clock: Clock,
      ) => {
        if (config.get('STORAGE_DRIVER', { infer: true }) === 'supabase') {
          return new SupabaseStorage(
            config.get('SUPABASE_URL', { infer: true })!,
            config.get('SUPABASE_SERVICE_ROLE_KEY', { infer: true })!,
            config.get('SUPABASE_BUCKET', { infer: true }),
          );
        }
        const baseUrl =
          config.get('PUBLIC_BASE_URL', { infer: true }) ??
          `http://localhost:${config.get('PORT', { infer: true })}`;
        return new LocalDiskStorage(
          config.get('STORAGE_LOCAL_DIR', { infer: true }),
          baseUrl,
          signer,
          clock,
        );
      },
    },
  ],
  exports: [FileStorage],
})
export class StorageModule {}
