import type { BookingStatus } from '../../generated/prisma/enums.js';

export type TransitionInput = {
  actor: 'client' | 'professional';
  from: BookingStatus;
  to: BookingStatus;
  now: Date;
  startAt: Date;
};

const ACTIVE: BookingStatus[] = ['scheduled', 'confirmed'];

/**
 * Allowed booking status transitions (API contract › Phase F5):
 * - client: scheduled|confirmed → cancelled, only before startAt
 * - professional: scheduled → confirmed; scheduled|confirmed → cancelled before startAt;
 *   scheduled|confirmed → completed|no_show only after startAt
 */
export function canTransition({
  actor,
  from,
  to,
  now,
  startAt,
}: TransitionInput): boolean {
  const started = now.getTime() >= startAt.getTime();
  if (!ACTIVE.includes(from)) return false;
  if (to === 'cancelled') return !started;
  if (actor === 'client') return false;
  if (to === 'confirmed') return from === 'scheduled';
  if (to === 'completed' || to === 'no_show') return started;
  return false;
}
