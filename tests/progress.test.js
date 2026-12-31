import assert from 'node:assert/strict';
import test from 'node:test';
import {
  EMPTY_PROGRESS,
  FIRST_DAY,
  ProgressError,
  getUnlockedCount,
  validateProgressUpdate,
} from '../lib/progress.js';

test('unlocks one daily group from February 1 through February 19', () => {
  assert.equal(getUnlockedCount('2027-01-31', FIRST_DAY, 19), 0);
  assert.equal(getUnlockedCount('2027-02-01', FIRST_DAY, 19), 1);
  assert.equal(getUnlockedCount('2027-02-19', FIRST_DAY, 19), 19);
});

test('accepts one selection for an unlocked day', () => {
  const updated = validateProgressUpdate(
    EMPTY_PROGRESS,
    { selections: { '01': '03' }, lastSelectedOn: '2027-02-01' },
    '2027-02-01',
  );
  assert.deepEqual(updated.selections, { '01': '03' });
});

test('rejects a second selection on the same day', () => {
  assert.throws(
    () => validateProgressUpdate(
      { selections: { '01': '03' }, lastSelectedOn: '2027-02-01' },
      { selections: { '01': '03', '02': '05' }, lastSelectedOn: '2027-02-01' },
      '2027-02-01',
    ),
    (error) => error instanceof ProgressError && error.status === 409,
  );
});

test('rejects a selection for a day that is not unlocked yet', () => {
  assert.throws(
    () => validateProgressUpdate(
      EMPTY_PROGRESS,
      { selections: { '02': '05' }, lastSelectedOn: '2027-02-01' },
      '2027-02-01',
    ),
    (error) => error instanceof ProgressError && error.status === 409,
  );
});

test('test mode allows selecting multiple days on the same calendar day', () => {
  const date = '2026-12-31';
  const afterFirst = validateProgressUpdate(
    EMPTY_PROGRESS,
    { selections: { '19': '76' }, lastSelectedOn: date },
    date,
    { testMode: true },
  );
  const afterSecond = validateProgressUpdate(
    afterFirst,
    { selections: { '01': '01', '19': '76' }, lastSelectedOn: date },
    date,
    { testMode: true },
  );
  assert.deepEqual(afterSecond.selections, { '01': '01', '19': '76' });
});
