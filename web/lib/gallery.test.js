import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { stepIndex } from './gallery.js';

describe('stepIndex', () => {
  it('moves forward and wraps past the last slide', () => {
    assert.equal(stepIndex(0, 1, 12), 1);
    assert.equal(stepIndex(11, 1, 12), 0);
  });

  it('moves backward and wraps before the first slide', () => {
    assert.equal(stepIndex(3, -1, 12), 2);
    assert.equal(stepIndex(0, -1, 12), 11);
  });

  it('returns zero for an empty deck or an unknown index', () => {
    assert.equal(stepIndex(4, 1, 0), 0);
    assert.equal(stepIndex(undefined, 1, 12), 1);
  });
});
