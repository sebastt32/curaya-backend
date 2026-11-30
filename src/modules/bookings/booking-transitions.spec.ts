import { BookingStatus } from '../../generated/prisma/enums.js';
import { canTransition } from './booking-transitions.js';

const startAt = new Date('2026-12-07T13:00:00Z');
const before = new Date('2026-12-07T12:59:59Z');
const after = new Date('2026-12-07T13:00:00Z');
const ALL = Object.values(BookingStatus);

type Case = [
  actor: 'client' | 'professional',
  from: BookingStatus,
  to: BookingStatus,
  now: Date,
];

const allowed: Case[] = [
  ['client', 'scheduled', 'cancelled', before],
  ['client', 'confirmed', 'cancelled', before],
  ['professional', 'scheduled', 'confirmed', before],
  ['professional', 'scheduled', 'cancelled', before],
  ['professional', 'confirmed', 'cancelled', before],
  ['professional', 'scheduled', 'completed', after],
  ['professional', 'confirmed', 'completed', after],
  ['professional', 'scheduled', 'no_show', after],
  ['professional', 'confirmed', 'no_show', after],
];

describe('canTransition', () => {
  it.each(allowed)('allows %s: %s → %s', (actor, from, to, now) => {
    expect(canTransition({ actor, from, to, now, startAt })).toBe(true);
  });

  it('rejects every other combination', () => {
    for (const actor of ['client', 'professional'] as const) {
      for (const from of ALL) {
        for (const to of ALL) {
          for (const now of [before, after]) {
            const expected = allowed.some(
              (c) =>
                c[0] === actor && c[1] === from && c[2] === to && c[3] === now,
            );
            const permittedAtOtherTime = allowed.some(
              (c) =>
                c[0] === actor &&
                c[1] === from &&
                c[2] === to &&
                c[2] === 'confirmed',
            );
            expect({
              actor,
              from,
              to,
              now,
              ok: canTransition({ actor, from, to, now, startAt }),
            }).toEqual({
              actor,
              from,
              to,
              now,
              ok: expected || permittedAtOtherTime,
            });
          }
        }
      }
    }
  });

  it('client cannot cancel once the appointment started; professional cannot complete before it starts', () => {
    expect(
      canTransition({
        actor: 'client',
        from: 'scheduled',
        to: 'cancelled',
        now: after,
        startAt,
      }),
    ).toBe(false);
    expect(
      canTransition({
        actor: 'professional',
        from: 'confirmed',
        to: 'cancelled',
        now: after,
        startAt,
      }),
    ).toBe(false);
    expect(
      canTransition({
        actor: 'professional',
        from: 'confirmed',
        to: 'completed',
        now: before,
        startAt,
      }),
    ).toBe(false);
  });
});
