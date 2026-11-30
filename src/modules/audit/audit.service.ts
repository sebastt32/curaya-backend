import { Injectable, Logger } from '@nestjs/common';
import { isIP } from 'node:net';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../shared/prisma/prisma.service.js';

export type AuditAction =
  | 'auth.register'
  | 'auth.login_success'
  | 'auth.login_failure'
  | 'user.profile_update'
  | 'professional.profile_create'
  | 'professional.profile_update'
  | 'credential.upload'
  | 'credential.delete'
  | 'credential.review'
  | 'credential.file_access'
  | 'booking.create'
  | 'booking.status_change'
  | 'review.create';

export type AuditEntry = {
  action: AuditAction;
  entity: string;
  entityId?: string | null;
  userId?: string | null;
  ip?: string | null;
  metadata?: Prisma.InputJsonValue;
};

/**
 * Access and change trail required by Ley 1581 de 2012. Never store secrets,
 * passwords or file contents in metadata.
 */
@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(private readonly prisma: PrismaService) {}

  async record(entry: AuditEntry): Promise<void> {
    try {
      await this.prisma.auditLog.create({
        data: {
          action: entry.action,
          entity: entry.entity,
          entityId: entry.entityId ?? null,
          userId: entry.userId ?? null,
          ipAddress: entry.ip && isIP(entry.ip) ? entry.ip : null,
          metadata: entry.metadata,
        },
      });
    } catch (error) {
      // The audited operation already happened; report the gap loudly instead of failing it.
      this.logger.error(
        `Audit write failed for ${entry.action}: ${String(error)}`,
      );
    }
  }
}
