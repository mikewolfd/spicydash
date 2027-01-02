import { useCallback, useEffect, useRef, useState } from 'react';
import { BOT_CHECK_SCRIPT_URL, botCheckKeyFor } from '../config/reportForm';

interface Turnstile {
  render(container: HTMLElement, options: Record<string, unknown>): string | undefined;
  reset(widgetId: string): void;
  remove(widgetId: string): void;
}

declare global {
  interface Window {
    turnstile?: Turnstile;
  }
}

let scriptLoad: Promise<Turnstile> | null = null;

function loadTurnstile(): Promise<Turnstile> {
  scriptLoad ??= new Promise<Turnstile>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = BOT_CHECK_SCRIPT_URL;
    script.async = true;
    script.onload = () => {
      if (window.turnstile) resolve(window.turnstile);
      else reject(new Error('The check did not start.'));
    };
    script.onerror = () => {
      script.remove();
      reject(new Error('The check did not load.'));
    };
    document.head.append(script);
  }).catch((error: unknown) => {
    // Lets the next visit to the form try again.
    scriptLoad = null;
    throw error;
  });
  return scriptLoad;
}

/**
 * The check that a person is sending the form. It loads only on the page that uses it, and shows
 * itself in `containerRef` only when it needs the reader to do something.
 */
export function useBotCheck() {
  const containerRef = useRef<HTMLDivElement>(null);
  const widgetRef = useRef<{ api: Turnstile; id: string } | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let left = false;
    const fail = () => {
      if (left) return;
      setToken(null);
      setFailed(true);
    };
    loadTurnstile().then((api) => {
      if (left || !containerRef.current) return;
      const size = window.innerWidth < 360 ? 'compact' : 'normal';
      const id = api.render(containerRef.current, {
        sitekey: botCheckKeyFor(window.location.hostname),
        appearance: 'interaction-only',
        size,
        theme: 'light',
        callback: (next: string) => {
          setFailed(false);
          setToken(next);
        },
        'expired-callback': () => setToken(null),
        'error-callback': () => {
          fail();
          return true;
        },
      });
      if (id) widgetRef.current = { api, id };
      else fail();
    }, (error: unknown) => {
      console.warn('[useBotCheck] could not load the check:', error);
      fail();
    });
    return () => {
      left = true;
      widgetRef.current?.api.remove(widgetRef.current.id);
      widgetRef.current = null;
    };
  }, []);

  /** Each answer works once, so a second try needs a new one. */
  const reset = useCallback(() => {
    setToken(null);
    if (widgetRef.current) widgetRef.current.api.reset(widgetRef.current.id);
  }, []);

  return { containerRef, token, failed, reset };
}
