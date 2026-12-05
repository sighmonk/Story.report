'use client';

import { useEffect, useRef, useState } from 'react';

import {
  TREEMAP_MAX_SCALE,
  TREEMAP_MIN_SCALE,
  TREEMAP_RESET,
  panBy,
  zoomAtPoint,
} from '../lib/treemap-zoom';

const controlStyle = {
  minWidth: '26px',
  height: '26px',
  padding: '0 6px',
  border: '1px solid rgba(255, 255, 255, 0.28)',
  borderRadius: '6px',
  background: 'rgba(10, 10, 10, 0.72)',
  color: '#ececec',
  fontSize: '13px',
  fontWeight: '600',
  lineHeight: '1',
  cursor: 'pointer',
};

/**
 * Zoom and pan for a percentage-positioned treemap.
 *
 * The map keeps its absolute `%` layout; this wrapper only transforms it, so
 * artwork stays crisp and nothing re-layouts on zoom. A child component because
 * it owns pointer/wheel state — the surrounding page stays a server component.
 */
export default function TreemapZoom({ label, className = '', children }) {
  const containerRef = useRef(null);
  const dragRef = useRef(null);
  const [view, setView] = useState(TREEMAP_RESET);
  const zoomed = view.scale > TREEMAP_MIN_SCALE;

  function viewportSize() {
    const rect = containerRef.current?.getBoundingClientRect();
    return rect ? { width: rect.width, height: rect.height } : { width: 0, height: 0 };
  }

  function zoom(factor, clientX = null, clientY = null) {
    const element = containerRef.current;
    if (!element) return;
    const rect = element.getBoundingClientRect();
    const point = {
      x: (clientX ?? rect.left + rect.width / 2) - rect.left - rect.width / 2,
      y: (clientY ?? rect.top + rect.height / 2) - rect.top - rect.height / 2,
    };
    setView((current) =>
      zoomAtPoint(current, point, factor, { width: rect.width, height: rect.height })
    );
  }

  // React's wheel listener is passive, so preventing the page scroll needs a
  // native one. Pinch (ctrl+wheel) is left to the browser.
  useEffect(() => {
    const element = containerRef.current;
    if (!element) return undefined;
    const onWheel = (event) => {
      if (event.ctrlKey) return;
      event.preventDefault();
      zoom(event.deltaY < 0 ? 1.15 : 1 / 1.15, event.clientX, event.clientY);
    };
    element.addEventListener('wheel', onWheel, { passive: false });
    return () => element.removeEventListener('wheel', onWheel);
    // `zoom` only reads refs and the state setter, so the first closure is fine.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function handlePointerDown(event) {
    if (!zoomed || event.button !== 0) return;
    dragRef.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
    event.currentTarget.setPointerCapture?.(event.pointerId);
  }

  function handlePointerMove(event) {
    const drag = dragRef.current;
    if (!drag || drag.id !== event.pointerId) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    drag.x = event.clientX;
    drag.y = event.clientY;
    setView((current) => panBy(current, dx, dy, viewportSize()));
  }

  function handlePointerEnd(event) {
    if (dragRef.current?.id === event.pointerId) dragRef.current = null;
  }

  function handleKeyDown(event) {
    if (event.key === '+' || event.key === '=') {
      event.preventDefault();
      zoom(1.25);
    } else if (event.key === '-' || event.key === '_') {
      event.preventDefault();
      zoom(1 / 1.25);
    } else if (event.key === '0') {
      event.preventDefault();
      setView(TREEMAP_RESET);
    } else if (zoomed && event.key.startsWith('Arrow')) {
      event.preventDefault();
      const step = 24;
      const delta = {
        ArrowLeft: [-step, 0],
        ArrowRight: [step, 0],
        ArrowUp: [0, -step],
        ArrowDown: [0, step],
      }[event.key];
      setView((current) => panBy(current, delta[0], delta[1], viewportSize()));
    }
  }

  return (
    <div
      ref={containerRef}
      className={className}
      role="group"
      aria-label={`${label}. Scroll to zoom, drag to pan, and press 0 to reset.`}
      tabIndex={0}
      onKeyDown={handleKeyDown}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
      onDragStart={(event) => event.preventDefault()}
      style={{
        touchAction: zoomed ? 'none' : 'pan-y',
        cursor: zoomed ? 'grab' : 'default',
        outlineOffset: '2px',
      }}
    >
      <div
        style={{
          position: 'absolute',
          inset: 0,
          transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})`,
          transformOrigin: 'center',
          willChange: 'transform',
        }}
      >
        {children}
      </div>
      <div
        onPointerDown={(event) => event.stopPropagation()}
        style={{
          position: 'absolute',
          top: '6px',
          right: '6px',
          zIndex: 2,
          display: 'flex',
          alignItems: 'center',
          gap: '4px',
        }}
      >
        <span
          aria-hidden="true"
          style={{ color: '#bdb7ab', fontSize: '11px', fontVariantNumeric: 'tabular-nums' }}
        >
          {view.scale.toFixed(1)}×
        </span>
        <button
          type="button"
          onClick={() => zoom(1 / 1.25)}
          disabled={!zoomed}
          aria-label="Zoom out"
          style={{ ...controlStyle, opacity: zoomed ? 1 : 0.45 }}
        >
          −
        </button>
        <button
          type="button"
          onClick={() => zoom(1.25)}
          disabled={view.scale >= TREEMAP_MAX_SCALE}
          aria-label="Zoom in"
          style={{ ...controlStyle, opacity: view.scale >= TREEMAP_MAX_SCALE ? 0.45 : 1 }}
        >
          +
        </button>
        <button
          type="button"
          onClick={() => setView(TREEMAP_RESET)}
          disabled={!zoomed}
          aria-label="Reset zoom"
          style={{ ...controlStyle, opacity: zoomed ? 1 : 0.45 }}
        >
          Reset
        </button>
      </div>
    </div>
  );
}
