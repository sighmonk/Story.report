import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';

import { localDateWindow, parseLocalDate, toEpochSeconds } from './date-range.js';

const moduleUrl = new URL('./date-range.js', import.meta.url);

test('parseLocalDate builds local midnight and rejects impossible dates', () => {
  const october = parseLocalDate('2026-10-01');
  assert.equal(october.getFullYear(), 2026);
  assert.equal(october.getMonth(), 9);
  assert.equal(october.getDate(), 1);
  assert.equal(october.getHours(), 0);
  assert.equal(october.getTime(), new Date(2026, 9, 1, 0, 0, 0, 0).getTime());

  for (const value of ['2026-02-30', '2026-13-01', '2026-1-1', '', null, undefined, 'October']) {
    assert.equal(parseLocalDate(value), null, `${value} must be rejected`);
  }
});

test('localDateWindow covers the whole month in local time', () => {
  const window = localDateWindow('2026-10-01', '2026-10-31');
  assert.equal(window.start.getTime(), new Date(2026, 9, 1, 0, 0, 0, 0).getTime());
  assert.equal(window.end.getTime(), new Date(2026, 9, 31, 23, 59, 59, 999).getTime());
  assert.equal(toEpochSeconds(window.end), Math.floor(new Date(2026, 9, 31, 23, 59, 59, 999).getTime() / 1000));
});

test('localDateWindow rejects reversed or partial ranges', () => {
  assert.equal(localDateWindow('2026-10-31', '2026-10-01'), null);
  assert.equal(localDateWindow('2026-10-01', null), null);
  assert.equal(localDateWindow(null, '2026-10-01'), null);
});

// The regression in #91 only shows up east of UTC, so pin the timezone in a child
// process instead of relying on the machine the tests run on.
for (const timeZone of ['Asia/Tokyo', 'Europe/Warsaw', 'Pacific/Kiritimati']) {
  test(`localDateWindow stays inside the month in ${timeZone}`, () => {
    const script = `
      import { localDateWindow } from ${JSON.stringify(moduleUrl.href)};
      const window = localDateWindow('2026-10-01', '2026-10-31');
      const formatter = new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
      console.log(JSON.stringify({
        label: formatter.format(window.start) + ' - ' + formatter.format(window.end),
        localEnd: window.end.toString(),
        endHours: window.end.getHours(),
        endDate: window.end.getDate(),
        offsetMinutes: window.end.getTimezoneOffset(),
      }));
    `;

    const result = spawnSync(process.execPath, ['--input-type=module', '-e', script], {
      encoding: 'utf8',
      env: { ...process.env, TZ: timeZone },
    });

    assert.equal(result.status, 0, result.stderr);
    const output = JSON.parse(result.stdout.trim());
    assert.equal(output.label, '01 Oct 2026 - 31 Oct 2026');
    assert.equal(output.endDate, 31);
    assert.equal(output.endHours, 23);
    assert.ok(output.localEnd.includes('Oct 31 2026 23:59:59'), output.localEnd);
  });
}
