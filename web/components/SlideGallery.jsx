'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import { stepIndex } from '../lib/gallery';
import styles from './SlideGallery.module.css';

/**
 * Full-size viewer for the wrapped deck.
 *
 * The slides are the PNGs the server already wrote, so opening one needs no
 * request. The dialog browses them like a gallery: arrow buttons, the keyboard
 * arrows and a download link for the current slide. Escape, the close button and
 * a click on the backdrop close it and return focus to the thumbnail.
 */
export default function SlideGallery({ year, slides, labels = [], openIndex, onClose }) {
  const dialogRef = useRef(null);
  const closeRef = useRef(null);
  const unlockRef = useRef(null);
  const [index, setIndex] = useState(Number(openIndex) || 0);
  const count = slides.length;

  useEffect(() => {
    setIndex(Number(openIndex) || 0);
  }, [openIndex]);

  const close = useCallback(() => {
    const dialog = dialogRef.current;
    if (dialog?.open) dialog.close();
    onClose?.();
  }, [onClose]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (openIndex == null || !dialog || dialog.open) return undefined;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    unlockRef.current = () => {
      document.body.style.overflow = previous;
    };
    dialog.showModal();
    closeRef.current?.focus();
    return () => {
      unlockRef.current?.();
      unlockRef.current = null;
    };
  }, [openIndex]);

  if (openIndex == null || count === 0) return null;

  const name = slides[index];
  const label = labels[index] || `Slide ${index + 1}`;
  const src = `/api/wrapped-file?year=${year}&name=${encodeURIComponent(name)}`;

  return (
    <dialog
      ref={dialogRef}
      className={styles.dialog}
      aria-label={`${year} wrapped slide ${index + 1} of ${count}: ${label}`}
      onClose={() => {
        unlockRef.current?.();
        onClose?.();
      }}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      onClick={(event) => {
        // A click on the backdrop targets the dialog element itself.
        if (event.target === dialogRef.current) close();
      }}
      onKeyDown={(event) => {
        if (event.key === 'ArrowRight') {
          event.preventDefault();
          setIndex((current) => stepIndex(current, 1, count));
        } else if (event.key === 'ArrowLeft') {
          event.preventDefault();
          setIndex((current) => stepIndex(current, -1, count));
        }
      }}
    >
      <div className={styles.panel}>
        <header className={styles.head}>
          <p className={styles.caption}>
            <span className={styles.counter}>
              {index + 1} / {count}
            </span>
            <span>{label}</span>
          </p>
          <div className={styles.actions}>
            <a className={styles.download} href={src} download={`story-report-${year}-${name}`}>
              Download
            </a>
            <button
              ref={closeRef}
              type="button"
              className={styles.close}
              onClick={close}
              aria-label="Close slide viewer"
            >
              ✕
            </button>
          </div>
        </header>

        <div className={styles.stage}>
          <button
            type="button"
            className={styles.step}
            onClick={() => setIndex((current) => stepIndex(current, -1, count))}
            aria-label="Previous slide"
          >
            ‹
          </button>
          <img key={name} className={styles.slide} src={src} alt={`${label} slide of the ${year} deck`} />
          <button
            type="button"
            className={styles.step}
            onClick={() => setIndex((current) => stepIndex(current, 1, count))}
            aria-label="Next slide"
          >
            ›
          </button>
        </div>
      </div>
    </dialog>
  );
}
