import { Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { AppError } from '../../shared/errors/app-error.js';
import { Page, skipTake, toPage } from '../../shared/http/pagination.js';
import { PrismaService } from '../../shared/prisma/prisma.service.js';
import { Clock } from '../../shared/time/clock.js';
import { AuditService } from '../audit/audit.service.js';
import { EventNotifier } from '../notifications/event-notifier.port.js';
import { credentialPushData } from '../notifications/push-data.js';
import { ProfessionalProfileService } from '../professionals/professional-profile.service.js';
import { detectFileType, MAX_UPLOAD_BYTES } from '../storage/file-type.js';
import { FileStorage } from '../storage/file-storage.port.js';
import {
  AdminCredentialDto,
  CredentialDto,
  toCredentialDto,
} from './credential.presenter.js';
import type {
  AdminCredentialsQuery,
  ReviewCredentialInput,
  UploadCredentialInput,
} from './credentials.schemas.js';

export const SIGNED_URL_TTL_SECONDS = 5 * 60;

export type UploadedFile = { buffer: Buffer; size: number };

@Injectable()
export class CredentialsService {
  private readonly logger = new Logger(CredentialsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: FileStorage,
    private readonly profiles: ProfessionalProfileService,
    private readonly audit: AuditService,
    private readonly notifier: EventNotifier,
    private readonly clock: Clock,
  ) {}

  async upload(
    userId: string,
    input: UploadCredentialInput,
    file: UploadedFile | undefined,
    ip?: string,
  ): Promise<CredentialDto> {
    const professionalId = await this.profiles.requireProfileId(userId);
    if (!file || file.size === 0 || file.size > MAX_UPLOAD_BYTES)
      throw new AppError('FILE_INVALID');
    const type = detectFileType(file.buffer);
    if (!type) throw new AppError('FILE_INVALID');

    const key = `credentials/${professionalId}/${randomUUID()}.${type.ext}`;
    await this.storage.put(key, file.buffer, type.mime);
    let credential;
    try {
      credential = await this.prisma.credential.create({
        data: { professionalId, ...input, filePath: key },
      });
    } catch (error) {
      await this.removeFile(key);
      throw error;
    }
    await this.audit.record({
      action: 'credential.upload',
      entity: 'credential',
      entityId: credential.id,
      userId,
      ip,
      metadata: { type: input.type },
    });
    return toCredentialDto(credential);
  }

  async listMine(userId: string): Promise<CredentialDto[]> {
    const professionalId = await this.profiles.findProfileId(userId);
    if (!professionalId) return [];
    const credentials = await this.prisma.credential.findMany({
      where: { professionalId },
      orderBy: { createdAt: 'desc' },
    });
    return credentials.map(toCredentialDto);
  }

  async deleteMine(
    userId: string,
    credentialId: string,
    ip?: string,
  ): Promise<void> {
    const professionalId = await this.profiles.requireProfileId(userId);
    const credential = await this.prisma.credential.findFirst({
      where: { id: credentialId, professionalId },
    });
    if (!credential) throw new AppError('NOT_FOUND');
    if (credential.status === 'approved')
      throw new AppError('CREDENTIAL_NOT_EDITABLE');
    await this.prisma.credential.delete({ where: { id: credential.id } });
    await this.removeFile(credential.filePath);
    await this.audit.record({
      action: 'credential.delete',
      entity: 'credential',
      entityId: credential.id,
      userId,
      ip,
    });
  }

  async adminList(
    query: AdminCredentialsQuery,
  ): Promise<Page<AdminCredentialDto>> {
    const where = { status: query.status };
    const [rows, total] = await Promise.all([
      this.prisma.credential.findMany({
        where,
        orderBy: { createdAt: 'asc' },
        ...skipTake(query),
        include: {
          professional: {
            select: {
              id: true,
              licenseNumber: true,
              specialty: { select: { id: true, name: true } },
              user: { select: { firstName: true, lastName: true } },
            },
          },
        },
      }),
      this.prisma.credential.count({ where }),
    ]);
    const items = rows.map((row) => ({
      ...toCredentialDto(row),
      professional: {
        id: row.professional.id,
        firstName: row.professional.user.firstName,
        lastName: row.professional.user.lastName,
        licenseNumber: row.professional.licenseNumber,
        specialty: row.professional.specialty,
      },
    }));
    return toPage(items, total, query);
  }

  async adminFileUrl(
    adminId: string,
    credentialId: string,
    ip?: string,
  ): Promise<{ url: string; expiresAt: string }> {
    const credential = await this.prisma.credential.findUnique({
      where: { id: credentialId },
    });
    if (!credential) throw new AppError('NOT_FOUND');
    const expiresAt = new Date(
      this.clock.now().getTime() + SIGNED_URL_TTL_SECONDS * 1000,
    );
    const url = await this.storage.signedUrl(
      credential.filePath,
      SIGNED_URL_TTL_SECONDS,
    );
    await this.audit.record({
      action: 'credential.file_access',
      entity: 'credential',
      entityId: credential.id,
      userId: adminId,
      ip,
    });
    return { url, expiresAt: expiresAt.toISOString() };
  }

  async review(
    adminId: string,
    credentialId: string,
    input: ReviewCredentialInput,
    ip?: string,
  ): Promise<CredentialDto> {
    const existing = await this.prisma.credential.findUnique({
      where: { id: credentialId },
    });
    if (!existing) throw new AppError('NOT_FOUND');

    const { credential, professionalUserId } = await this.prisma.$transaction(
      async (tx) => {
        const updated = await tx.credential.update({
          where: { id: credentialId },
          data: {
            status: input.status,
            rejectionReason:
              input.status === 'rejected'
                ? (input.rejectionReason ?? null)
                : null,
            reviewedById: adminId,
            reviewedAt: this.clock.now(),
          },
        });
        // is_verified is true iff the professional has at least one approved credential.
        const approved = await tx.credential.count({
          where: {
            professionalId: existing.professionalId,
            status: 'approved',
          },
        });
        const professional = await tx.professional.update({
          where: { id: existing.professionalId },
          data: { isVerified: approved > 0 },
          select: { userId: true },
        });
        return { credential: updated, professionalUserId: professional.userId };
      },
    );

    await this.audit.record({
      action: 'credential.review',
      entity: 'credential',
      entityId: credential.id,
      userId: adminId,
      ip,
      metadata: { status: input.status },
    });
    this.notifier
      .notifyUser(professionalUserId, {
        title:
          input.status === 'approved'
            ? 'Credencial aprobada'
            : 'Credencial rechazada',
        body:
          input.status === 'approved'
            ? `Tu credencial "${credential.title}" fue verificada.`
            : `Tu credencial "${credential.title}" fue rechazada: ${credential.rejectionReason ?? ''}`.trim(),
        data: credentialPushData(credential.id),
      })
      .catch((error: unknown) =>
        this.logger.warn(`Push notification failed: ${String(error)}`),
      );
    return toCredentialDto(credential);
  }

  private async removeFile(key: string): Promise<void> {
    try {
      await this.storage.remove(key);
    } catch (error) {
      this.logger.warn(`Could not remove stored file: ${String(error)}`);
    }
  }
}
