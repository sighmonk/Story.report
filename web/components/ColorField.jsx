'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { HexColorPicker } from 'react-colorful';

import Tooltip from './Tooltip';

// Hex colours only: the API validates `#rrggbb`, so the field never forwards a
// half-typed value or a named colour.
const HEX_COLOUR = /^#[0-9a-f]{6}$/i;

const inputStyle = {
  padding: '9px 10px',
  borderRadius: '6px',
  border: '1px solid #333',
  background: '#1a1a1a',
  color: '#eee',
  fontSize: '13px',
  minWidth: 0,
  width: '100%',
  fontFamily: "'Consolas', monospace",
};

/**
 * One colour control: a swatch that opens a saturation/value + hue picker and a
 * hex field that can be typed into. The popover is absolutely positioned (no
 * layout shift), closes on Escape or an outside click, and focus returns to the
 * swatch. `react-colorful` supplies the keyboard-reachable hue slider.
 */
export default function ColorField({ label, value, onChange }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(value);
  const rootRef = useRef(null);
  const triggerRef = useRef(null);
  const labelId = useId();
  const panelId = useId();

  useEffect(() => {
    setDraft(value);
  }, [value]);

  useEffect(() => {
    if (!open) return undefined;

    const onPointerDown = (event) => {
      if (rootRef.current && !rootRef.current.contains(event.target)) setOpen(false);
    };
    const onKeyDown = (event) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      if (triggerRef.current) triggerRef.current.focus();
    };

    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  function commitHex(raw) {
    const next = raw.startsWith('#') ? raw : `#${raw}`;
    if (!HEX_COLOUR.test(next)) return;
    onChange(next.toLowerCase());
  }

  return (
    <div className="colour-field" ref={rootRef}>
      <span className="colour-field-label" id={labelId}>
        {label}
      </span>
      <div className="colour-field-row">
        <Tooltip label="Open colour picker">
          <button
            type="button"
            ref={triggerRef}
            className="colour-swatch"
            style={{
              background: value,
              boxShadow: 'inset 0 0 0 1px rgba(255,255,255,0.14)',
            }}
            onClick={() => setOpen((current) => !current)}
            aria-expanded={open}
            aria-controls={open ? panelId : undefined}
            aria-label={`${label}: ${value}. Open colour picker`}
          />
        </Tooltip>
        <input
          type="text"
          value={draft}
          aria-labelledby={labelId}
          aria-label={`${label} hex value`}
          onChange={(event) => {
            setDraft(event.target.value);
            commitHex(event.target.value);
          }}
          onBlur={() => setDraft(value)}
          style={inputStyle}
          spellCheck={false}
          autoComplete="off"
          maxLength={7}
        />
      </div>

      {open && (
        <div className="colour-popover" id={panelId} role="dialog" aria-label={`${label} picker`}>
          <HexColorPicker color={value} onChange={onChange} />
          <p className="colour-popover-hint">Drag, or type the hex value next to the swatch.</p>
        </div>
      )}
    </div>
  );
}
