import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../shared/prisma/prisma.service.js';
import { EventNotifier, PushMessage } from './event-notifier.port.js';
import { PushSender } from './push-sender.port.js';

/** Sends event pushes to the user's registered Expo token; never throws. */
@Injectable()
export class PushEventNotifier extends EventNotifier {
  private readonly logger = new Logger('EventNotifier');

  constructor(
    private readonly prisma: PrismaService,
    private readonly push: PushSender,
  ) {
    super();
  }

  async notifyUser(userId: string, message: PushMessage): Promise<void> {
    try {
      const user = await this.prisma.user.findUnique({
        where: { id: userId },
        select: { expoPushToken: true, isActive: true },
      });
      if (!user?.expoPushToken || !user.isActive) return;
      await this.push.send(user.expoPushToken, message);
    } catch (error) {
      this.logger.warn(`Push to user ${userId} failed: ${String(error)}`);
    }
  }
}
