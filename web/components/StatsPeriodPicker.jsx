'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';

import MonthPicker from './MonthPicker';
import {
  lastMonths,
  monthsToRange,
  rangeToMonths,
  toggleMonthInMultiSelect,
} from '../lib/months';

const noticeStyle = {
  margin: 0,
  color: '#8a8a8a',
  fontSize: '13px',
  lineHeight: 1.5,
};

const fieldStyle = {
  display: 'flex',
  alignItems: 'center',
  gap: '8px',
  flexWrap: 'wrap',
  fontSize: '13px',
  color: '#bdb7ab',
};

const controlStyle = {
  background: '#1b1b1b',
  color: '#ececec',
  border: '1px solid #3a3a3a',
  borderRadius: '8px',
  padding: '6px 8px',
  fontSize: '13px',
};

/**
 * Period picker for /stats. Selecting a period updates the URL, so a view can be
 * bookmarked and shared; the server renders the matching charts.
 */
export default function StatsPeriodPicker({ selectedRange, cachedRange, yearChoices = [] }) {
  const router = useRouter();
  // Built on the client so the server timezone cannot cause a hydration mismatch.
  const [months, setMonths] = useState([]);
  const [multiSelect, setMultiSelect] = useState(false);
  const [customFrom, setCustomFrom] = useState(selectedRange.from);
  const [customTo, setCustomTo] = useState(selectedRange.to);

  useEffect(() => {
    setMonths(lastMonths(new Date(), 12));
  }, []);

  useEffect(() => {
    setCustomFrom(selectedRange.from);
    setCustomTo(selectedRange.to);
  }, [selectedRange.from, selectedRange.to]);

  const selectedMonths = rangeToMonths(selectedRange.from, selectedRange.to);
  const cachedMonths = cachedRange ? rangeToMonths(cachedRange.from, cachedRange.to) : [];
  const selectedYear = yearChoices.find(
    (choice) => choice.from === selectedRange.from && choice.to === selectedRange.to
  );

  function go(from, to) {
    router.push(`/stats?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`, {
      scroll: false,
    });
  }

  function handleMonthSelect(key, { toggle = false } = {}) {
    if (multiSelect && toggle) {
      const next = toggleMonthInMultiSelect(selectedMonths, key);
      // The page always renders a range, so the last month cannot be removed.
      if (!next.length) return;
      const range = monthsToRange(next);
      go(range.from, range.to);
      return;
    }
    const month = months.find((entry) => entry.key === key);
    if (month) go(month.from, month.to);
  }

  function handleCustomSubmit(event) {
    event.preventDefault();
    if (!customFrom || !customTo || customFrom > customTo) return;
    go(customFrom, customTo);
  }

  return (
    <section aria-label="Report period" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
      <MonthPicker
        months={months}
        selected={selectedMonths}
        cachedMonths={cachedMonths}
        onSelect={handleMonthSelect}
        multiSelect={multiSelect}
        onToggleMultiSelect={() => setMultiSelect((value) => !value)}
      />

      <div style={{ ...fieldStyle, gap: '16px' }}>
        <label style={fieldStyle}>
          Whole year
          <select
            value={selectedYear ? String(selectedYear.year) : ''}
            onChange={(event) => {
              const choice = yearChoices.find((entry) => String(entry.year) === event.target.value);
              if (choice) go(choice.from, choice.to);
            }}
            style={controlStyle}
          >
            <option value="">Pick a year…</option>
            {yearChoices.map((choice) => (
              <option key={choice.year} value={String(choice.year)}>
                {choice.label}
              </option>
            ))}
          </select>
        </label>

        <form onSubmit={handleCustomSubmit} style={fieldStyle}>
          <label style={fieldStyle}>
            From
            <input
              type="date"
              value={customFrom}
              onChange={(event) => setCustomFrom(event.target.value)}
              style={controlStyle}
            />
          </label>
          <label style={fieldStyle}>
            To
            <input
              type="date"
              value={customTo}
              onChange={(event) => setCustomTo(event.target.value)}
              style={controlStyle}
            />
          </label>
          <button type="submit" style={{ ...controlStyle, cursor: 'pointer' }}>
            Show this range
          </button>
        </form>
      </div>

      <p style={noticeStyle}>
        A dot marks the month already rendered in this browser. Other periods are charts for the
        same cached report only; generating another period is the next step of the analytics work.
      </p>
    </section>
  );
}
