// Visitor feedback (the bubble on the site's last screen): which notes are new since the admin
// last opened the Feedback page. Kept in this browser (localStorage).
import { useEffect, useState } from 'react';
import { getList, type Feedback } from '@/lib/api';

const KEY = 'feedback-seen-at';
const EVENT = 'feedback-seen';

/** When the Feedback page was last opened here (ISO time), or '' if never. */
export function seenAt(): string {
  try {
    return localStorage.getItem(KEY) ?? '';
  } catch {
    return '';
  }
}

/** Mark everything up to now as seen (the badge in the menu clears). */
export function markSeen(): void {
  try {
    localStorage.setItem(KEY, new Date().toISOString());
  } catch {
    /* private mode */
  }
  window.dispatchEvent(new Event(EVENT));
}

export const isNew = (f: Feedback, since = seenAt()) => !since || f.at > since;

/** All feedback, newest first; an empty list if the API doesn't have it (older backend). */
export const loadFeedback = () => getList<Feedback>('feedback').catch(() => [] as Feedback[]);

/** How many notes are new: for the badge in the menu. Rechecks every few minutes. */
export function useNewFeedback(): number {
  const [count, setCount] = useState(0);
  useEffect(() => {
    let items: Feedback[] = [];
    const recount = () => setCount(items.filter((f) => isNew(f)).length);
    const load = () =>
      loadFeedback().then((list) => {
        items = list;
        recount();
      });
    void load();
    const timer = window.setInterval(load, 3 * 60_000);
    window.addEventListener(EVENT, recount);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener(EVENT, recount);
    };
  }, []);
  return count;
}

/** Average of the star ratings given (0 when none). */
export function averageRating(items: Feedback[]): { average: number; rated: number } {
  const rated = items.filter((f) => f.rating);
  const sum = rated.reduce((n, f) => n + (f.rating ?? 0), 0);
  return { average: rated.length ? sum / rated.length : 0, rated: rated.length };
}
