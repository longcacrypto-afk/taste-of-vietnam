export type ShareResult = 'shared' | 'copied' | 'cancelled' | 'failed';

/**
 * Uses native Web Share API when available; silently ignores user cancel (AbortError)
 * and falls back cleanly to Clipboard API + legacy execCommand copy.
 */
export async function shareOrCopy(payload: {
  title: string;
  text?: string;
  url?: string;
  copyText?: string;
}): Promise<ShareResult> {
  const nav = typeof navigator !== 'undefined' ? navigator : null;
  if (nav && typeof nav.share === 'function') {
    try {
      await nav.share({
        title: payload.title,
        text: payload.text,
        url: payload.url,
      });
      return 'shared';
    } catch (err) {
      if ((err as DOMException)?.name === 'AbortError') {
        return 'cancelled';
      }
      // Fall through to clipboard fallback if Web Share is disallowed or failed
    }
  }

  const textToCopy = payload.copyText || [payload.text, payload.url].filter(Boolean).join('\n') || payload.title;
  try {
    if (nav?.clipboard?.writeText) {
      await nav.clipboard.writeText(textToCopy);
      return 'copied';
    }
  } catch {
    // Try textarea fallback below
  }

  try {
    if (typeof document !== 'undefined') {
      const ta = document.createElement('textarea');
      ta.value = textToCopy;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok ? 'copied' : 'failed';
    }
  } catch {
    // ignore
  }
  return 'failed';
}
