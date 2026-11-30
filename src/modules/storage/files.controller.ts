import { Controller, Get, Param, Res } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { Response } from 'express';
import { AppError } from '../../shared/errors/app-error.js';
import { Clock } from '../../shared/time/clock.js';
import { Public } from '../auth/decorators/public.decorator.js';
import { MIME_BY_EXT } from './file-type.js';
import { FileStorage } from './file-storage.port.js';
import { FileUrlSigner } from './file-url-signer.js';
import { LocalDiskStorage } from './local-disk.storage.js';

/** Serves local-disk files behind HMAC-signed, expiring tokens (development/test only). */
@ApiExcludeController()
@Public()
@Controller('files')
export class FilesController {
  constructor(
    private readonly storage: FileStorage,
    private readonly signer: FileUrlSigner,
    private readonly clock: Clock,
  ) {}

  @Get(':token')
  async serve(
    @Param('token') token: string,
    @Res() res: Response,
  ): Promise<void> {
    if (!(this.storage instanceof LocalDiskStorage))
      throw new AppError('NOT_FOUND');
    const key = this.signer.verify(token, this.clock.now());
    if (!key)
      throw new AppError('NOT_FOUND', 'El enlace expiró o no es válido');
    let content: Buffer;
    try {
      content = await this.storage.read(key);
    } catch {
      throw new AppError('NOT_FOUND');
    }
    const ext = key.split('.').pop() ?? '';
    res.setHeader(
      'Content-Type',
      MIME_BY_EXT[ext] ?? 'application/octet-stream',
    );
    res.setHeader('Content-Disposition', 'inline');
    res.setHeader('Cache-Control', 'private, no-store');
    res.send(content);
  }
}
