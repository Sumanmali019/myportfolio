import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, FileWarning, Loader2, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { errorMessage, resumePDF, type Resume } from '@/lib/api';
import type { Draft } from '@/lib/hooks';
import { cn } from '@/lib/utils';
import { BulletAI } from './bullet-ai';
import { RichText, type RichTextHandle } from './rich-text';

/* ------------------------------------------------------------------ PDF preview */

/** pdf.js, loaded on first use (it is large). */
let pdfjs: Promise<typeof import('pdfjs-dist')> | undefined;
const loadPdfjs = () =>
  (pdfjs ??= Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ]).then(([lib, worker]) => {
    lib.GlobalWorkerOptions.workerSrc = worker.default;
    return lib;
  }));

/**
 * Draw every page of a PDF as canvases, sized to `width` CSS pixels. Pages are drawn at least
 * at 2× (3× on high-density screens) so small CV text stays sharp at any zoom.
 */
async function renderPages(data: ArrayBuffer, width: number): Promise<HTMLCanvasElement[]> {
  const lib = await loadPdfjs();
  // pdf.js takes ownership of the buffer it is given: pass a copy, so it can be redrawn.
  const doc = await lib.getDocument({ data: data.slice(0) }).promise;
  const density = Math.min(3, Math.max(2, (window.devicePixelRatio || 1) * 1.5));
  const pages: HTMLCanvasElement[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    const base = page.getViewport({ scale: 1 });
    const vp = page.getViewport({ scale: (width / base.width) * density });
    const canvas = document.createElement('canvas');
    canvas.width = Math.floor(vp.width);
    canvas.height = Math.floor(vp.height);
    canvas.style.width = '100%';
    canvas.style.aspectRatio = `${base.width} / ${base.height}`;
    canvas.className = 'block rounded-sm bg-white shadow-sm ring-1 ring-black/5';
    canvas.setAttribute('aria-label', `Page ${n} of ${doc.numPages}`);
    const ctx = canvas.getContext('2d')!;
    ctx.imageSmoothingQuality = 'high';
    await page.render({ canvasContext: ctx, viewport: vp }).promise;
    pages.push(canvas);
  }
  await doc.destroy();
  return pages;
}

/**
 * The CV rendered by the server's PDF renderer (the same one as the download and the site's
 * /resume.pdf), refreshed shortly after edits stop, and drawn with pdf.js so it looks the same
 * in every browser. It is redrawn when the panel is resized, so it never shows a stretched
 * (blurry) image.
 */
export function PdfPreview({ cv, className }: { cv: Resume; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const pdf = useRef<ArrayBuffer | null>(null);
  const drawnWidth = useRef(0);
  const drawing = useRef(0);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [pages, setPages] = useState(0);
  const key = JSON.stringify(cv);

  /** Draw the current PDF at the panel's width (the latest call wins). */
  const draw = async () => {
    const el = box.current;
    if (!el || !pdf.current || el.clientWidth === 0) return;
    const id = ++drawing.current;
    const width = Math.max(320, el.clientWidth - 32);
    const canvases = await renderPages(pdf.current, width);
    if (id !== drawing.current) return;
    el.replaceChildren(...canvases);
    drawnWidth.current = width;
    setPages(canvases.length);
  };

  useEffect(() => {
    let live = true;
    setBusy(true);
    const t = setTimeout(async () => {
      try {
        const blob = await resumePDF(JSON.parse(key));
        if (!live) return;
        pdf.current = await blob.arrayBuffer();
        await draw();
        if (live) setError('');
      } catch (e) {
        if (live) setError(errorMessage(e));
      } finally {
        if (live) setBusy(false);
      }
    }, 600);
    return () => {
      live = false;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  // Redraw sharp when the panel's width changes (window resize, sidebar, zoom).
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    let t: ReturnType<typeof setTimeout>;
    const ro = new ResizeObserver(() => {
      clearTimeout(t);
      t = setTimeout(() => {
        if (Math.abs(el.clientWidth - 32 - drawnWidth.current) > 24) void draw().catch(() => {});
      }, 200);
    });
    ro.observe(el);
    return () => {
      clearTimeout(t);
      ro.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div
      className={cn(
        'relative flex flex-col overflow-hidden rounded-xl border bg-muted/60 shadow-xs',
        className,
      )}
    >
      <div className="flex items-center justify-between gap-2 border-b bg-background/60 px-4 py-2 text-xs text-muted-foreground">
        <span>PDF preview{pages > 0 && ` · ${pages} page${pages > 1 ? 's' : ''} · A4`}</span>
        {busy && (
          <span className="inline-flex items-center gap-1.5">
            <Loader2 className="size-3 animate-spin" /> Updating
          </span>
        )}
      </div>
      <div ref={box} className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4" />
      {error && (
        <div className="absolute inset-x-3 bottom-3 flex items-center gap-2 rounded-md bg-destructive/10 p-2 text-sm text-destructive">
          <FileWarning className="size-4 shrink-0" /> {error}
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ bullets */

/**
 * Bullet points, one box each, with inline links (select words, then the link button or
 * Ctrl+K). Enter adds the next bullet; Backspace in an empty one removes it.
 */
export function BulletsField({
  d,
  path,
  label = 'Bullet points',
  hint,
}: {
  d: Draft<any>;
  path: string;
  label?: string;
  hint?: string;
}) {
  const items = (d.get<string[]>(path) ?? []) as string[];
  const refs = useRef<Array<RichTextHandle | null>>([]);
  const focus = useRef<number | null>(null);
  useEffect(() => {
    if (focus.current != null) {
      refs.current[focus.current]?.focus();
      focus.current = null;
    }
  });
  const set = (v: string[]) => d.set(path, v);
  const err = d.error(path);

  return (
    <div className="flex flex-col gap-2 sm:col-span-2">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-sm font-medium">{label}</span>
        <span className="text-right text-xs text-muted-foreground">
          {hint ?? 'Enter adds a bullet · Ctrl+K adds a link · ✨ writes it from your notes'}
        </span>
      </div>
      {items.map((p, i) => (
        <div key={i} className="group flex items-start gap-2">
          <span className="mt-3.5 size-1.5 shrink-0 rounded-full bg-muted-foreground/60" />
          <RichText
            ref={(el) => {
              refs.current[i] = el;
            }}
            className="min-w-0 flex-1"
            value={p}
            ariaLabel={`Bullet ${i + 1}`}
            placeholder="Action verb + what you did + the result"
            invalid={!!d.error(`${path}.${i}`)}
            onChange={(v) => set(items.map((x, j) => (j === i ? v : x)))}
            onEnter={() => {
              focus.current = i + 1;
              set([...items.slice(0, i + 1), '', ...items.slice(i + 1)]);
            }}
            onEmptyBackspace={
              items.length > 1
                ? () => {
                    focus.current = Math.max(0, i - 1);
                    set(items.filter((_, j) => j !== i));
                  }
                : undefined
            }
          />
          <div className="flex shrink-0 opacity-60 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100">
            <BulletAI
              d={d}
              path={path}
              index={i}
              onPick={(v) => set(items.map((x, j) => (j === i ? v : x)))}
            />
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="size-8"
              disabled={i === 0}
              aria-label="Move up"
              onClick={() => set(swap(items, i, i - 1))}
            >
              <ArrowUp />
            </Button>
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="size-8"
              disabled={i === items.length - 1}
              aria-label="Move down"
              onClick={() => set(swap(items, i, i + 1))}
            >
              <ArrowDown />
            </Button>
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="size-8 hover:text-destructive"
              aria-label="Remove bullet"
              onClick={() => set(items.filter((_, j) => j !== i))}
            >
              <Trash2 />
            </Button>
          </div>
        </div>
      ))}
      {err && <p className="text-sm text-destructive">{err}</p>}
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="self-start text-muted-foreground"
        onClick={() => {
          focus.current = items.length;
          set([...items, '']);
        }}
      >
        <Plus /> Add bullet
      </Button>
    </div>
  );
}

/** One rich-text field (inline links) bound to a draft path. */
export function RichField({
  d,
  path,
  label,
  optional,
  hint,
  placeholder,
  multiline,
  wide = true,
  action,
}: {
  d: Draft<any>;
  path: string;
  label: string;
  action?: ReactNode;
  optional?: boolean;
  hint?: string;
  placeholder?: string;
  multiline?: boolean;
  wide?: boolean;
}) {
  const err = d.error(path);
  return (
    <div className={cn('flex min-w-0 flex-col gap-2', wide && 'sm:col-span-2')}>
      <div className="flex min-h-6 items-center justify-between gap-2">
        <span className={cn('text-sm font-medium', err && 'text-destructive')}>
          {label}{' '}
          {optional && <span className="font-normal text-muted-foreground">(optional)</span>}
        </span>
        {action}
      </div>
      <RichText
        value={(d.get<string>(path) ?? '') as string}
        onChange={(v) => d.set(path, v)}
        multiline={multiline}
        placeholder={placeholder}
        invalid={!!err}
        ariaLabel={label}
        className={multiline ? 'min-h-20' : undefined}
      />
      {err ? (
        <p className="text-sm text-destructive">{err}</p>
      ) : (
        hint && <p className="text-xs text-muted-foreground">{hint}</p>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ repeatable items */

/** A list of entries (roles, projects…), each a bordered card with move/remove controls. */
export function ItemList<T>({
  d,
  path,
  blank,
  addLabel,
  title,
  children,
  onIndexMap,
}: {
  d: Draft<any>;
  path: string;
  blank: () => T;
  addLabel: string;
  title: (item: T, i: number) => ReactNode;
  children: (i: number) => ReactNode;
  /** Called after a move or removal with each old index's new index (null: removed). */
  onIndexMap?: (map: Array<number | null>) => void;
}) {
  const items = (d.get<T[]>(path) ?? []) as T[];
  const [open, setOpen] = useState<number | null>(items.length ? null : 0);
  const set = (v: T[], map?: Array<number | null>) => {
    d.set(path, v);
    if (map) onIndexMap?.(map);
  };
  const moveMap = (i: number, j: number) => items.map((_, k) => (k === i ? j : k === j ? i : k));
  const removeMap = (i: number) => items.map((_, k) => (k === i ? null : k > i ? k - 1 : k));
  return (
    <div className="flex flex-col gap-3">
      {items.map((it, i) => {
        const hasError = Object.keys(d.errors).some((k) => k.startsWith(`${path}[${i}]`));
        const isOpen = open === i || hasError;
        return (
          <div
            key={i}
            className={cn('rounded-lg border bg-card', hasError && 'border-destructive/60')}
          >
            <div className="flex items-center gap-2 py-1.5 pr-1.5 pl-4">
              <button
                type="button"
                className="min-w-0 flex-1 py-1.5 text-left"
                onClick={() => setOpen(isOpen ? null : i)}
                aria-expanded={isOpen}
              >
                <span className="block truncate text-sm font-medium">{title(it, i)}</span>
              </button>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="size-8"
                disabled={i === 0}
                aria-label="Move up"
                onClick={() => set(swap(items, i, i - 1), moveMap(i, i - 1))}
              >
                <ArrowUp />
              </Button>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="size-8"
                disabled={i === items.length - 1}
                aria-label="Move down"
                onClick={() => set(swap(items, i, i + 1), moveMap(i, i + 1))}
              >
                <ArrowDown />
              </Button>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="size-8 hover:text-destructive"
                aria-label="Remove"
                onClick={() =>
                  set(
                    items.filter((_, j) => j !== i),
                    removeMap(i),
                  )
                }
              >
                <Trash2 />
              </Button>
            </div>
            {isOpen && <div className="grid gap-4 border-t p-4 sm:grid-cols-2">{children(i)}</div>}
          </div>
        );
      })}
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="self-start border-dashed"
        onClick={() => {
          set([...items, blank()]);
          setOpen(items.length);
        }}
      >
        <Plus /> {addLabel}
      </Button>
    </div>
  );
}

export function swap<T>(a: T[], i: number, j: number): T[] {
  const n = [...a];
  [n[i], n[j]] = [n[j]!, n[i]!];
  return n;
}
