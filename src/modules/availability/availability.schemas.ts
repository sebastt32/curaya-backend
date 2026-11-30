import { z } from 'zod';
import { TIME_PATTERN, timeToMinutes } from '../../shared/time/bogota.js';

const time = z.string().regex(TIME_PATTERN, 'Usa el formato HH:mm');

export const availabilityBlockSchema = z
  .object({
    weekday: z.number().int().min(1).max(7),
    startTime: time,
    endTime: time,
  })
  .refine((b) => timeToMinutes(b.endTime) > timeToMinutes(b.startTime), {
    path: ['endTime'],
    message: 'La hora final debe ser posterior a la inicial',
  });
export type AvailabilityBlock = z.infer<typeof availabilityBlockSchema>;

/** Full weekly schedule; blocks of the same weekday must not overlap (adjacent is fine). */
export const availabilitySchema = z
  .array(availabilityBlockSchema)
  .max(100)
  .superRefine((blocks, ctx) => {
    blocks.forEach((block, i) => {
      const overlaps = blocks.some(
        (other, j) =>
          j < i &&
          other.weekday === block.weekday &&
          timeToMinutes(block.startTime) < timeToMinutes(other.endTime) &&
          timeToMinutes(other.startTime) < timeToMinutes(block.endTime),
      );
      if (overlaps) {
        ctx.addIssue({
          code: 'custom',
          path: [i],
          message: 'Se cruza con otro bloque del mismo día',
        });
      }
    });
  });
