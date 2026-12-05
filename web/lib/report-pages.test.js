import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  MAX_REPORT_PAGES,
  clampReportPage,
  parseReportPages,
  reportPageLabel,
  stepReportPage,
  withReportPage,
} from './report-pages.js';

describe('parseReportPages', () => {
  it('reads the count from a number or a header string', () => {
    assert.equal(parseReportPages(2), 2);
    assert.equal(parseReportPages('3'), 3);
  });

  it('falls back to one page for anything unusable', () => {
    for (const value of [undefined, null, '', 'many', 0, -2, 1.5]) {
      assert.equal(parseReportPages(value), 1);
    }
  });

  it('caps the count so a bad answer cannot page forever', () => {
    assert.equal(parseReportPages(9999), MAX_REPORT_PAGES);
  });
});

describe('clampReportPage and stepReportPage', () => {
  it('keeps the page inside the report', () => {
    assert.equal(clampReportPage(0, 2), 1);
    assert.equal(clampReportPage(9, 2), 2);
    assert.equal(clampReportPage('2', 3), 2);
  });

  it('stops at the first and the last page', () => {
    assert.equal(stepReportPage(1, -1, 2), 1);
    assert.equal(stepReportPage(1, 1, 2), 2);
    assert.equal(stepReportPage(2, 1, 2), 2);
  });
});

describe('reportPageLabel', () => {
  it('reads as page out of total', () => {
    assert.equal(reportPageLabel(1, 2), '1 / 2');
    assert.equal(reportPageLabel(5, 2), '2 / 2');
  });
});

describe('withReportPage', () => {
  it('leaves the first page URL untouched', () => {
    assert.equal(withReportPage('/api/report-image?ts=5', 1, 2), '/api/report-image?ts=5');
  });

  it('adds the page to a later page URL', () => {
    assert.equal(withReportPage('/api/report-image?ts=5', 2, 2), '/api/report-image?ts=5&page=2');
  });

  it('returns null without a rendered report', () => {
    assert.equal(withReportPage(null, 2, 2), null);
  });
});
