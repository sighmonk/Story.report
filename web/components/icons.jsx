// One hand-written icon set for the whole UI.
//
// Every glyph is drawn on a 24x24 grid with strokes only, so it inherits the
// surrounding text colour (`currentColor`) and the surrounding type size: the
// default `size` is 1em and no caller hard-codes pixels. No icon font, no sprite
// sheet and no dependency.
//
// Icons are decorative by default (`aria-hidden`); pass `label` only when the
// icon itself is the accessible name of a control.

function Icon({ size = '1em', label, children, style, ...rest }) {
  const labelled = Boolean(label);
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      focusable="false"
      role={labelled ? 'img' : undefined}
      aria-hidden={labelled ? undefined : 'true'}
      style={{ display: 'block', flex: 'none', ...style }}
      {...rest}
    >
      {labelled ? <title>{label}</title> : null}
      {children}
    </svg>
  );
}

export function Copy(props) {
  return (
    <Icon {...props}>
      <rect x="8.5" y="8.5" width="11" height="11" rx="2.5" />
      <path d="M15.5 8.5V6.5A2.5 2.5 0 0 0 13 4H6.5A2.5 2.5 0 0 0 4 6.5V13a2.5 2.5 0 0 0 2.5 2.5h2" />
    </Icon>
  );
}

export function Download(props) {
  return (
    <Icon {...props}>
      <path d="M12 4v11" />
      <path d="m7.25 10.5 4.75 4.75 4.75-4.75" />
      <path d="M4.5 19.5h15" />
    </Icon>
  );
}

export function Share(props) {
  return (
    <Icon {...props}>
      <path d="M12 15.5V3.75" />
      <path d="m7.5 8.25 4.5-4.5 4.5 4.5" />
      <path d="M5 13.5v5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5v-5" />
    </Icon>
  );
}

export function Instagram(props) {
  return (
    <Icon {...props}>
      <rect x="3.5" y="3.5" width="17" height="17" rx="5" />
      <circle cx="12" cy="12" r="3.75" />
      <circle cx="16.75" cy="7.25" r="1" fill="currentColor" stroke="none" />
    </Icon>
  );
}

export function X(props) {
  return (
    <Icon {...props}>
      <path
        d="M4 4h4.4l4.1 5.6L16.9 4H20l-6.2 7.6L20.4 20h-4.4l-4.4-6-4.7 6H4l6.7-8.1Z"
        fill="currentColor"
        stroke="none"
      />
    </Icon>
  );
}

// Bar chart on L-shaped axes, for the link to the statistics page.
export function Chart(props) {
  return (
    <Icon {...props}>
      <path d="M4.5 4v15.5H20" />
      <path d="M8.75 18v-4.5" />
      <path d="M12.5 18V7.5" />
      <path d="M16.25 18v-7.5" />
    </Icon>
  );
}

export function Refresh(props) {
  return (
    <Icon {...props}>
      <path d="M20.5 12a8.5 8.5 0 1 1-2.9-6.4" />
      <path d="M20.5 3v4.5H16" />
    </Icon>
  );
}

export function Search(props) {
  return (
    <Icon {...props}>
      <circle cx="10.75" cy="10.75" r="6.25" />
      <path d="m15.4 15.4 4.35 4.35" />
    </Icon>
  );
}

export function Check(props) {
  return (
    <Icon {...props}>
      <path d="m4.75 12.5 4.75 4.75L19.5 7" />
    </Icon>
  );
}

export function Eye(props) {
  return (
    <Icon {...props}>
      <path d="M2.75 12c2.35-3.85 5.43-5.75 9.25-5.75S18.9 8.15 21.25 12c-2.35 3.85-5.43 5.75-9.25 5.75S5.1 15.85 2.75 12Z" />
      <circle cx="12" cy="12" r="2.75" />
    </Icon>
  );
}

export function EyeOff(props) {
  return (
    <Icon {...props}>
      <path d="M2.75 12c2.35-3.85 5.43-5.75 9.25-5.75S18.9 8.15 21.25 12c-2.35 3.85-5.43 5.75-9.25 5.75S5.1 15.85 2.75 12Z" />
      <circle cx="12" cy="12" r="2.75" />
      <path d="M3.5 3.5 20.5 20.5" />
    </Icon>
  );
}

export function Mic(props) {
  return (
    <Icon {...props}>
      <rect x="9" y="2.75" width="6" height="10.5" rx="3" />
      <path d="M5.75 11.25v.75a6.25 6.25 0 0 0 12.5 0v-.75" />
      <path d="M12 18.25v2.75" />
      <path d="M8.75 21h6.5" />
    </Icon>
  );
}

export function Disc(props) {
  return (
    <Icon {...props}>
      <circle cx="12" cy="12" r="8.5" />
      <circle cx="12" cy="12" r="2.5" />
    </Icon>
  );
}

export function Music(props) {
  return (
    <Icon {...props}>
      <path d="M9 17.5V6.4l9.5-1.9v11" />
      <circle cx="6.6" cy="17.9" r="2.4" />
      <circle cx="16.1" cy="15.9" r="2.4" />
    </Icon>
  );
}

export function Alert(props) {
  return (
    <Icon {...props}>
      <path d="M10.6 4.2 3.1 17.2a1.75 1.75 0 0 0 1.5 2.6h14.8a1.75 1.75 0 0 0 1.5-2.6L13.4 4.2a1.6 1.6 0 0 0-2.8 0Z" />
      <path d="M12 9.25v4.5" />
      <circle cx="12" cy="16.75" r="0.9" fill="currentColor" stroke="none" />
    </Icon>
  );
}

// The spinner spins with CSS (see .icon-spinner in globals.css), which the
// global prefers-reduced-motion rule stops.
export function Spinner({ className, ...props }) {
  return (
    <Icon className={['icon-spinner', className].filter(Boolean).join(' ')} {...props}>
      <circle cx="12" cy="12" r="8.5" opacity="0.25" />
      <path d="M20.5 12a8.5 8.5 0 0 0-8.5-8.5" />
    </Icon>
  );
}

export function Close(props) {
  return (
    <Icon {...props}>
      <path d="m6 6 12 12" />
      <path d="M18 6 6 18" />
    </Icon>
  );
}

// Marks a link that leaves the app. Replaces the north-east arrow character,
// which renders as a colour emoji on some platforms.
export function ExternalLink(props) {
  return (
    <Icon {...props}>
      <path d="M13.5 4.5h6v6" />
      <path d="M19.5 4.5 11.75 12.25" />
      <path d="M18.5 14v4.5a1.5 1.5 0 0 1-1.5 1.5H5.5A1.5 1.5 0 0 1 4 18.5V7a1.5 1.5 0 0 1 1.5-1.5H10" />
    </Icon>
  );
}
