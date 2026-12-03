import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { FETCH_STAGES, fetchStage, formatElapsed } from './fetch-progress.js';

describe('formatElapsed', () => {
  it('formats minutes and seconds', () => {
    assert.equal(formatElapsed(0), '0:00');
    assert.equal(formatElapsed(7000), '0:07');
    assert.equal(formatElapsed(65_000), '1:05');
    assert.equal(formatElapsed(600_000), '10:00');
  });

  it('adds hours and tolerates invalid input', () => {
    assert.equal(formatElapsed(3_725_000), '1:02:05');
    assert.equal(formatElapsed(-4), '0:00');
    assert.equal(formatElapsed('nope'), '0:00');
    assert.equal(formatElapsed(undefined), '0:00');
  });
});

describe('fetchStage', () => {
  it('starts with fetching and moves through the later hints', () => {
    assert.equal(fetchStage(0), FETCH_STAGES[0].text);
    assert.equal(fetchStage(7999), FETCH_STAGES[0].text);
    assert.equal(fetchStage(8000), FETCH_STAGES[1].text);
    assert.equal(fetchStage(30_000), FETCH_STAGES[2].text);
    assert.equal(fetchStage(90_000), FETCH_STAGES[3].text);
  });

  it('never goes backwards once a later stage has started', () => {
    let previous = -1;
    for (let elapsed = 0; elapsed <= 120_000; elapsed += 1000) {
      const index = FETCH_STAGES.findIndex((stage) => stage.text === fetchStage(elapsed));
      assert.ok(index >= previous);
      previous = index;
    }
  });
});
