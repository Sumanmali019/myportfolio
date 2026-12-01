import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { ApiError } from './api';
import { getPath, setPath } from './content';

/* ------------------------------------------------------------------ hash router */

const subscribe = (cb: () => void) => {
  window.addEventListener('hashchange', cb);
  return () => window.removeEventListener('hashchange', cb);
};

/** The route as path segments: `#/apps/qomix` → ['apps', 'qomix']. */
export function useRoute(): string[] {
  const hash = useSyncExternalStore(subscribe, () => location.hash);
  return useMemo(
    () => hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent),
    [hash],
  );
}

export const navigate = (path: string) => {
  location.hash = `#/${path}`;
};

/* ------------------------------------------------------------------ loading */

export function useLoad<T>(load: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let live = true;
    setError(null);
    load().then(
      (d) => live && setData(d),
      (e) => live && setError(e),
    );
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);
  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { data, error, reload, setData };
}

/* ------------------------------------------------------------------ drafts */

/** Unsaved edits, shared so the shell can warn before leaving the page. */
let dirtyNow = false;
export const hasUnsaved = () => dirtyNow;

/**
 * An editable copy of a record: `get`/`set` by path, field errors from a 422, and whether it
 * differs from what was saved.
 */
export function useDraft<T>(initial: T) {
  const [saved, setSaved] = useState(initial);
  const [value, setValue] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const dirty = useMemo(() => JSON.stringify(saved) !== JSON.stringify(value), [saved, value]);

  useEffect(() => {
    dirtyNow = dirty;
    const warn = (e: BeforeUnloadEvent) => {
      if (dirty) e.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => {
      window.removeEventListener('beforeunload', warn);
      dirtyNow = false;
    };
  }, [dirty]);

  const get = useCallback(<V = unknown>(p: string) => getPath(value, p) as V, [value]);
  const set = useCallback((p: string, v: unknown) => setValue((cur) => setPath(cur, p, v)), []);
  /** The error for a field (a list field also takes its items' errors, e.g. `stack[2]`). */
  const error = useCallback(
    (path: string) => {
      // Draft paths index arrays with dots (`shots.1.url`), the API with brackets (`shots[1].url`).
      const p = path.replace(/\.(\d+)(?=\.|$)/g, '[$1]');
      return (
        errors[p] ??
        Object.entries(errors).find(
          ([k]) => k.startsWith(`${p}[`) && !k.slice(p.length).includes('.'),
        )?.[1]
      );
    },
    [errors],
  );

  return {
    value,
    setValue,
    get,
    set,
    errors,
    error,
    dirty,
    /** Mark `v` as the saved version. */
    commit: (v: T) => {
      setSaved(v);
      setValue(v);
      setErrors({});
    },
    reset: () => {
      setValue(saved);
      setErrors({});
    },
    fail: (e: unknown) => setErrors(e instanceof ApiError ? e.fields : {}),
  };
}

export type Draft<T> = ReturnType<typeof useDraft<T>>;
