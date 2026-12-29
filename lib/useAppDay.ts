'use client';
import { useEffect, useState } from 'react';
import { appToday } from './date';
import { viennaNow } from './todo/schedule';

/** The current app day and minute of the day. Follows the clock, so an app left open overnight moves on. */
export function useAppDay(): { today: string; minutes: number } {
  const read = () => ({ today: appToday(), minutes: viennaNow().minutes });
  const [now, setNow] = useState(read);
  useEffect(() => {
    const update = () => setNow((prev) => {
      const next = read();
      return prev.today === next.today && prev.minutes === next.minutes ? prev : next;
    });
    const id = window.setInterval(update, 20_000);
    document.addEventListener('visibilitychange', update);
    window.addEventListener('focus', update);
    return () => { window.clearInterval(id); document.removeEventListener('visibilitychange', update); window.removeEventListener('focus', update); };
  }, []);
  return now;
}

/** Runs when the app comes back to the front: another device or an assistant may have changed things. */
export function useOnReturn(run: () => void) {
  useEffect(() => {
    const onVisible = () => { if (document.visibilityState === 'visible') run(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [run]);
}
