'use client';

import { useRef } from 'react';

import Tooltip from './Tooltip';

/**
 * Month tiles for the last twelve complete months, newest first.
 *
 * Keyboard: arrows move between tiles (down/up by a row), Home/End jump to the
 * ends, Enter/Space select. Shift, Ctrl or Cmd extends the selection from the
 * previous anchor, which the parent turns into a contiguous range.
 *
 * With `onToggleMultiSelect` the grid gets a "Select multiple" switch for touch
 * devices: while it is on, a plain tap adds or removes a month instead of
 * replacing the whole selection.
 */
export default function MonthPicker({
  months = [],
  selected = [],
  cachedMonths = [],
  onSelect,
  multiSelect = false,
  onToggleMultiSelect = null,
}) {
  const containerRef = useRef(null);
  const selectedSet = new Set(selected);
  const cachedSet = new Set(cachedMonths);

  const selectedIndex = months.findIndex((month) => selectedSet.has(month.key));
  const focusIndex = selectedIndex === -1 ? 0 : selectedIndex;

  function focusTile(index) {
    const tiles = containerRef.current && containerRef.current.querySelectorAll('button[data-month]');
    if (tiles && tiles[index]) tiles[index].focus();
  }

  function handleKeyDown(event, index) {
    const last = months.length - 1;
    let next = null;

    if (event.key === 'ArrowRight') next = index === last ? 0 : index + 1;
    else if (event.key === 'ArrowLeft') next = index === 0 ? last : index - 1;
    else if (event.key === 'ArrowDown') next = Math.min(last, index + 3);
    else if (event.key === 'ArrowUp') next = Math.max(0, index - 3);
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = last;

    if (next === null) return;
    event.preventDefault();
    focusTile(next);
  }

  if (months.length === 0) return null;

  return (
    <div className="month-picker-block">
      {onToggleMultiSelect && (
        <div className="month-picker-toolbar">
          <Tooltip label="Pick more than one month with plain taps">
            <button
              type="button"
              role="switch"
              aria-checked={multiSelect}
              className={`month-multi-switch${multiSelect ? ' is-active' : ''}`}
              onClick={onToggleMultiSelect}
            >
              <span className="month-multi-track" aria-hidden="true">
                <span className="month-multi-knob" />
              </span>
              Select multiple
            </button>
          </Tooltip>
          {multiSelect && (
            <span className="month-multi-hint">Tap a month to add or remove it.</span>
          )}
        </div>
      )}

      <div
        className="month-picker"
        role="group"
        aria-label="Report period"
        ref={containerRef}
      >
      {months.map((month, index) => {
        const isSelected = selectedSet.has(month.key);
        const isCached = cachedSet.has(month.key);
        return (
          <button
            key={month.key}
            type="button"
            data-month={month.key}
            tabIndex={index === focusIndex ? 0 : -1}
            aria-pressed={isSelected}
            aria-label={`${month.label}${isCached ? ' — report cached' : ''}`}
            className={[
              'month-tile',
              isSelected ? 'is-selected' : '',
              isCached ? 'is-cached' : '',
            ]
              .filter(Boolean)
              .join(' ')}
            onClick={(event) =>
              onSelect(month.key, {
                extend: event.shiftKey || event.metaKey || event.ctrlKey,
                toggle: multiSelect,
              })
            }
            onKeyDown={(event) => handleKeyDown(event, index)}
          >
            <span className="month-tile-label">{month.label}</span>
            {isCached && (
              <>
                <span className="month-tile-dot" aria-hidden="true" />
                <span className="sr-only">Report cached</span>
              </>
            )}
          </button>
        );
      })}
      </div>
    </div>
  );
}
