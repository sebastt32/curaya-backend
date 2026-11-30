import { planReminders } from './reminder-plan.js';

describe('planReminders', () => {
  const startAt = new Date('2026-12-10T15:00:00Z');

  it('creates h24 and h2 reminders when both are in the future', () => {
    expect(planReminders(startAt, new Date('2026-12-01T00:00:00Z'))).toEqual([
      { type: 'h24', scheduledFor: new Date('2026-12-09T15:00:00Z') },
      { type: 'h2', scheduledFor: new Date('2026-12-10T13:00:00Z') },
    ]);
  });

  it('skips reminders whose time already passed', () => {
    expect(
      planReminders(startAt, new Date('2026-12-10T05:00:00Z')).map(
        (r) => r.type,
      ),
    ).toEqual(['h2']);
    expect(planReminders(startAt, new Date('2026-12-10T14:00:00Z'))).toEqual(
      [],
    );
  });
});
