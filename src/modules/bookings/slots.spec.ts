import { computeSlots } from './slots.js';

// 2026-12-07 is a Monday. Bogota = UTC-5.
const monday = '2026-12-07';
const blocks = [{ weekday: 1, startTime: '08:00', endTime: '10:00' }];
const iso = (slots: { startAt: Date; endAt: Date }[]) =>
  slots.map((s) => [s.startAt.toISOString(), s.endAt.toISOString()]);

describe('computeSlots', () => {
  const now = new Date('2026-12-01T12:00:00Z');

  it('steps by the service duration inside the weekday blocks (Bogota → UTC)', () => {
    expect(
      iso(
        computeSlots({ date: monday, blocks, durationMin: 45, now, busy: [] }),
      ),
    ).toEqual([
      ['2026-12-07T13:00:00.000Z', '2026-12-07T13:45:00.000Z'],
      ['2026-12-07T13:45:00.000Z', '2026-12-07T14:30:00.000Z'],
      // 09:30 + 45 min would end after 10:00 → excluded
    ]);
  });

  it('ignores blocks of other weekdays and returns [] for days without availability', () => {
    expect(
      computeSlots({
        date: '2026-12-08',
        blocks,
        durationMin: 30,
        now,
        busy: [],
      }),
    ).toEqual([]);
  });

  it('uses every block of the weekday in time order', () => {
    const two = [
      { weekday: 1, startTime: '14:00', endTime: '15:00' },
      { weekday: 1, startTime: '08:00', endTime: '09:00' },
    ];
    expect(
      computeSlots({
        date: monday,
        blocks: two,
        durationMin: 60,
        now,
        busy: [],
      }).map((s) => s.startAt.toISOString()),
    ).toEqual(['2026-12-07T13:00:00.000Z', '2026-12-07T19:00:00.000Z']);
  });

  it('excludes slots that start before now + 1 hour lead time', () => {
    const justBefore = new Date('2026-12-07T12:15:00Z'); // 07:15 Bogota → 08:00 is only 45 min away
    expect(
      iso(
        computeSlots({
          date: monday,
          blocks,
          durationMin: 60,
          now: justBefore,
          busy: [],
        }),
      ),
    ).toEqual([['2026-12-07T14:00:00.000Z', '2026-12-07T15:00:00.000Z']]);
    const exactlyOneHour = new Date('2026-12-07T12:00:00Z');
    expect(
      computeSlots({
        date: monday,
        blocks,
        durationMin: 60,
        now: exactlyOneHour,
        busy: [],
      }),
    ).toHaveLength(2);
  });

  it('excludes overlaps with non-cancelled bookings', () => {
    const busy = [
      {
        startAt: new Date('2026-12-07T13:30:00Z'),
        endAt: new Date('2026-12-07T14:00:00Z'),
      },
    ];
    expect(
      iso(computeSlots({ date: monday, blocks, durationMin: 30, now, busy })),
    ).toEqual([
      ['2026-12-07T13:00:00.000Z', '2026-12-07T13:30:00.000Z'],
      ['2026-12-07T14:00:00.000Z', '2026-12-07T14:30:00.000Z'],
      ['2026-12-07T14:30:00.000Z', '2026-12-07T15:00:00.000Z'],
    ]);
  });

  it('allows at most 60 days ahead (Bogota calendar) and nothing in the past', () => {
    const today = new Date('2026-12-07T12:00:00Z'); // Monday 07:00 Bogota
    const day60 = '2027-02-05'; // Friday, 60 days after 2026-12-07
    const day61 = '2027-02-06';
    const friday = [
      { weekday: 5, startTime: '08:00', endTime: '09:00' },
      { weekday: 6, startTime: '08:00', endTime: '09:00' },
    ];
    expect(
      computeSlots({
        date: day60,
        blocks: friday,
        durationMin: 60,
        now: today,
        busy: [],
      }),
    ).toHaveLength(1);
    expect(
      computeSlots({
        date: day61,
        blocks: friday,
        durationMin: 60,
        now: today,
        busy: [],
      }),
    ).toEqual([]);
    expect(
      computeSlots({
        date: '2026-11-30',
        blocks,
        durationMin: 60,
        now: today,
        busy: [],
      }),
    ).toEqual([]);
  });
});
