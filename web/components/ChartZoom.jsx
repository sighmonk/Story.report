'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import styles from './ChartZoom.module.css';

/**
 * Expands one server-rendered chart card into a modal dialog.
 *
 * The enlarged chart arrives as the `large` prop from the server component, so
 * it is already part of the HTML and needs no client data. The dialog only adds
 * the overlay behaviour: Escape and a backdrop click close it, the page behind
 * it stops scrolling and focus moves in and comes back to the trigger.
 */
export default function ChartZoom({ title, note, label = 'Expand', large }) {
  const dialogRef = useRef(null);
  const triggerRef = useRef(null);
  const closeRef = useRef(null);
  const previousOverflow = useRef('');
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const unlockScroll = useCallback(() => {
    document.body.style.overflow = previousOverflow.current;
  }, []);

  const close = useCallback(() => {
    const dialog = dialogRef.current;
    setOpen(false);
    unlockScroll();
    if (dialog?.open) dialog.close();
  }, [unlockScroll]);

  const handleOpen = () => {
    const dialog = dialogRef.current;
    if (!dialog || dialog.open) return;
    previousOverflow.current = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    dialog.showModal();
    setOpen(true);
  };

  const handleClose = () => {
    setOpen(false);
    unlockScroll();
    triggerRef.current?.focus();
  };

  useEffect(() => {
    if (!open) return undefined;
    closeRef.current?.focus();
    // Escape is handled here rather than left to the dialog's default action so
    // it also works when the key reaches a host that swallows the native close.
    const onKeyDown = (event) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      close();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, close]);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className={styles.trigger}
        onClick={(event) => {
          // The trigger sits inside a card <summary>; without this the click
          // would also toggle the card.
          event.preventDefault();
          event.stopPropagation();
          handleOpen();
        }}
        aria-haspopup="dialog"
      >
        {label}
      </button>
      {mounted
        ? createPortal(
            <dialog
              ref={dialogRef}
              className={styles.dialog}
              aria-label={`${title} — expanded`}
              onClose={handleClose}
              onCancel={(event) => {
                event.preventDefault();
                close();
              }}
              onClick={(event) => {
                // A click on the backdrop targets the dialog element itself.
                if (event.target === dialogRef.current) close();
              }}
            >
              <div className={styles.panel}>
                <header className={styles.head}>
                  <div>
                    <h2 className={styles.title}>{title}</h2>
                    {note ? <p className={styles.note}>{note}</p> : null}
                  </div>
                  <button
                    ref={closeRef}
                    type="button"
                    className={styles.close}
                    onClick={close}
                    aria-label="Close expanded chart"
                  >
                    ✕
                  </button>
                </header>
                <div className={styles.body}>{large}</div>
              </div>
            </dialog>,
            document.body
          )
        : null}
    </>
  );
}
