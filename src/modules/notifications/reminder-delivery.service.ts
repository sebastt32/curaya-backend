import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../shared/prisma/prisma.service.js';
import { formatBogota } from '../../shared/time/bogota.js';
import { Clock } from '../../shared/time/clock.js';
import { reminderTime } from '../bookings/reminder-plan.js';
import { bookingPushData } from './push-data.js';
import { PushSender } from './push-sender.port.js';
import { WhatsAppSender } from './whatsapp-sender.port.js';

export type DeliveryResult = 'sent' | 'skipped' | 'noop';

/** Worker-side delivery of one booking reminder (WhatsApp template + Expo push). */
@Injectable()
export class ReminderDeliveryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly whatsapp: WhatsAppSender,
    private readonly push: PushSender,
    private readonly clock: Clock,
  ) {}

  /**
   * @param attempt 1-based attempt number of this job run.
   * @param maxAttempts after the last failed attempt the reminder is marked `failed`.
   */
  async deliver(
    reminderId: string,
    attempt: number,
    maxAttempts: number,
  ): Promise<DeliveryResult> {
    const reminder = await this.prisma.reminder.findUnique({
      where: { id: reminderId },
      include: {
        booking: {
          select: {
            id: true,
            status: true,
            startAt: true,
            service: { select: { title: true } },
            professional: {
              select: { user: { select: { firstName: true, lastName: true } } },
            },
            client: {
              select: {
                id: true,
                firstName: true,
                phoneWhatsapp: true,
                whatsappOptIn: true,
                expoPushToken: true,
                isActive: true,
              },
            },
          },
        },
      },
    });
    if (!reminder || reminder.status !== 'pending') return 'noop';

    const { booking } = reminder;
    // Re-check at send time: cancelled, moved or already started bookings are skipped.
    const moved =
      reminderTime(reminder.type, booking.startAt).getTime() !==
      reminder.scheduledFor.getTime();
    const started = this.clock.now().getTime() >= booking.startAt.getTime();
    if (
      booking.status === 'cancelled' ||
      moved ||
      started ||
      !booking.client.isActive
    ) {
      await this.prisma.reminder.update({
        where: { id: reminder.id },
        data: { status: 'skipped' },
      });
      return 'skipped';
    }

    const when = formatBogota(booking.startAt);
    const professional = `${booking.professional.user.firstName} ${booking.professional.user.lastName}`;
    try {
      let whatsappMessageId: string | null = null;
      if (booking.client.whatsappOptIn && booking.client.phoneWhatsapp) {
        whatsappMessageId = await this.whatsapp.sendTemplate({
          to: booking.client.phoneWhatsapp,
          parameters: [
            booking.client.firstName,
            booking.service.title,
            professional,
            when,
          ],
        });
      }
      if (booking.client.expoPushToken) {
        await this.push.send(booking.client.expoPushToken, {
          title:
            reminder.type === 'h24'
              ? 'Tu cita es mañana'
              : 'Tu cita es en 2 horas',
          body: `${booking.service.title} con ${professional}: ${when}.`,
          data: bookingPushData(booking.id),
        });
      }
      await this.prisma.reminder.update({
        where: { id: reminder.id },
        data: {
          status: 'sent',
          attempts: attempt,
          sentAt: this.clock.now(),
          whatsappMessageId,
          errorMessage: null,
        },
      });
      return 'sent';
    } catch (error) {
      const errorMessage = (
        error instanceof Error ? error.message : String(error)
      ).slice(0, 1000);
      await this.prisma.reminder.update({
        where: { id: reminder.id },
        data: {
          attempts: attempt,
          errorMessage,
          ...(attempt >= maxAttempts ? { status: 'failed' as const } : {}),
        },
      });
      throw error;
    }
  }
}
