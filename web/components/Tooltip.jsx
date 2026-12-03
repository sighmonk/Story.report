'use client';

import {
  cloneElement,
  isValidElement,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { autoUpdate, computePosition, flip, offset, shift, size } from '@floating-ui/dom';

import styles from './Tooltip.module.css';

const SHOW_DELAY_MS = 150;
const LONG_PRESS_MS = 420;
const VIEWPORT_PADDING = 8;

function chain(...handlers) {
  return (event) => {
    for (const handler of handlers) {
      if (typeof handler === 'function') handler(event);
    }
  };
}

/**
 * One accessible tooltip for interactive hints.
 *
 * The trigger is cloned in place (no wrapper element, so flex/grid layouts are
 * untouched). The bubble renders in a portal, is wired with `aria-describedby`
 * and opens on hover, focus and touch long-press; Escape and a pointer down
 * outside dismiss it. Position comes from `@floating-ui/dom` so a long hint
 * wraps and flips instead of leaving the viewport.
 */
export default function Tooltip({ label, children, placement = 'top' }) {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState(null);
  const triggerRef = useRef(null);
  const tooltipRef = useRef(null);
  const showTimer = useRef(null);
  const pressTimer = useRef(null);
  const id = useId();

  const clearTimers = useCallback(() => {
    if (showTimer.current) {
      clearTimeout(showTimer.current);
      showTimer.current = null;
    }
    if (pressTimer.current) {
      clearTimeout(pressTimer.current);
      pressTimer.current = null;
    }
  }, []);

  const show = useCallback(
    (immediate = false) => {
      clearTimers();
      const run = () => {
        clearTimers();
        setOpen(true);
      };
      if (immediate) run();
      else showTimer.current = setTimeout(run, SHOW_DELAY_MS);
    },
    [clearTimers]
  );

  const hide = useCallback(() => {
    clearTimers();
    setOpen(false);
  }, [clearTimers]);

  // Escape closes an open tooltip and a pointer down anywhere else dismisses it
  // on touch devices, where there is no mouseleave.
  useEffect(() => {
    if (!open) return undefined;

    const onKeyDown = (event) => {
      if (event.key === 'Escape') hide();
    };
    const onPointerDown = (event) => {
      const target = event.target;
      if (triggerRef.current?.contains(target) || tooltipRef.current?.contains(target)) return;
      hide();
    };

    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [open, hide]);

  // Recompute on scroll/resize while open; `size` keeps a long hint inside the
  // viewport, `flip` moves it to the other side when there is no room.
  useEffect(() => {
    if (!open) {
      setCoords(null);
      return undefined;
    }
    const trigger = triggerRef.current;
    const tooltip = tooltipRef.current;
    if (!trigger || !tooltip) return undefined;

    const update = () => {
      computePosition(trigger, tooltip, {
        placement,
        strategy: 'fixed',
        middleware: [
          offset(8),
          flip({ padding: VIEWPORT_PADDING }),
          shift({ padding: VIEWPORT_PADDING }),
          size({
            padding: VIEWPORT_PADDING,
            apply({ availableWidth, availableHeight, elements }) {
              elements.floating.style.maxWidth = `${Math.max(
                120,
                Math.min(320, availableWidth)
              )}px`;
              elements.floating.style.maxHeight = `${Math.max(80, availableHeight)}px`;
            },
          }),
        ],
      }).then(({ x, y }) => setCoords({ x, y }));
    };

    update();
    return autoUpdate(trigger, tooltip, update);
  }, [open, placement]);

  useEffect(() => clearTimers, [clearTimers]);

  if (!label || !isValidElement(children)) return children;

  const setTrigger = (node) => {
    triggerRef.current = node;
    // React 19 exposes `ref` as a regular prop; `element.ref` is deprecated.
    const childRef = children.props?.ref;
    if (typeof childRef === 'function') childRef(node);
    else if (childRef && typeof childRef === 'object') childRef.current = node;
  };

  const childProps = children.props;
  const describedBy = [childProps['aria-describedby'], open ? id : null]
    .filter(Boolean)
    .join(' ');

  const trigger = cloneElement(children, {
    ref: setTrigger,
    'aria-describedby': describedBy || undefined,
    onMouseEnter: chain(childProps.onMouseEnter, () => show()),
    onMouseLeave: chain(childProps.onMouseLeave, hide),
    onFocus: chain(childProps.onFocus, () => show(true)),
    onBlur: chain(childProps.onBlur, hide),
    onPointerDown: chain(childProps.onPointerDown, (event) => {
      if (event.pointerType === 'mouse') return;
      clearTimers();
      pressTimer.current = setTimeout(() => setOpen(true), LONG_PRESS_MS);
    }),
    onPointerUp: chain(childProps.onPointerUp, clearTimers),
    onPointerCancel: chain(childProps.onPointerCancel, clearTimers),
    onKeyDown: chain(childProps.onKeyDown, (event) => {
      if (event.key === 'Escape') hide();
    }),
  });

  return (
    <>
      {trigger}
      {open && typeof document !== 'undefined'
        ? createPortal(
            <div
              ref={tooltipRef}
              id={id}
              role="tooltip"
              className={styles.tooltip}
              style={{
                left: `${coords?.x ?? 0}px`,
                top: `${coords?.y ?? 0}px`,
                visibility: coords ? 'visible' : 'hidden',
              }}
            >
              {label}
            </div>,
            document.body
          )
        : null}
    </>
  );
}
