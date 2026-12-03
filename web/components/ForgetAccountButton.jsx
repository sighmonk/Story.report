'use client';

/**
 * Clears the account `web/lib/account.js` remembers for this origin. It never
 * touches the run cookie or a rendered report.
 */
export default function ForgetAccountButton({ onForgot, className, style, disabled = false }) {
  return (
    <button
      type="button"
      className={className}
      style={style}
      onClick={onForgot}
      disabled={disabled}
      title="Clears the username this browser remembers. The API key is never stored."
    >
      Forget this account
    </button>
  );
}
