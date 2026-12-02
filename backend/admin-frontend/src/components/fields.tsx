import { useId, useRef, useState, type ReactNode } from 'react';
import { FileText, ImageOff, Link2, Loader2, Plus, Upload, X } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { errorMessage, isBundled, isImageRef, previewSrc, upload } from '@/lib/api';
import { ShownOn, type Surface } from '@/lib/surfaces';
import type { Draft } from '@/lib/hooks';
import { cn } from '@/lib/utils';

/* ------------------------------------------------------------------ field frame */

interface FrameProps {
  label: string;
  /** Where visitors see the value on the site. */
  shows?: Surface[];
  /** Shown at the right of the label (e.g. the AI writer). */
  action?: ReactNode;
  hint?: string;
  error?: string;
  optional?: boolean;
  wide?: boolean;
  htmlFor?: string;
  children: ReactNode;
}

export function Field({
  label,
  shows,
  action,
  hint,
  error,
  optional,
  wide,
  htmlFor,
  children,
}: FrameProps) {
  return (
    <div
      className={cn('flex min-w-0 flex-col gap-2', wide && 'sm:col-span-2')}
      data-invalid={!!error || undefined}
    >
      <div className="flex min-h-6 items-center justify-between gap-2">
        <Label htmlFor={htmlFor} className={cn(error && 'text-destructive')}>
          {label}
          {optional && <span className="font-normal text-muted-foreground">(optional)</span>}
        </Label>
        {action}
      </div>
      {shows && shows.length > 0 && <ShownOn where={shows} className="-mt-1" />}
      {children}
      {error ? (
        <p className="text-sm text-destructive">{error}</p>
      ) : (
        hint && <p className="text-xs text-muted-foreground">{hint}</p>
      )}
    </div>
  );
}

type Common = Omit<FrameProps, 'children' | 'htmlFor' | 'error'> & { d: Draft<any>; path: string };

export function TextField({
  d,
  path,
  type = 'text',
  placeholder,
  readOnly,
  ...frame
}: Common & { type?: string; placeholder?: string; readOnly?: boolean }) {
  const id = useId();
  const err = d.error(path);
  return (
    <Field {...frame} htmlFor={id} error={err}>
      <Input
        id={id}
        type={type}
        value={(d.get<string>(path) ?? '') as string}
        placeholder={placeholder}
        readOnly={readOnly}
        className={cn(readOnly && 'bg-muted text-muted-foreground')}
        aria-invalid={!!err}
        onChange={(e) => d.set(path, e.target.value)}
      />
    </Field>
  );
}

export function TextAreaField({
  d,
  path,
  rows = 3,
  placeholder,
  ...frame
}: Common & { rows?: number; placeholder?: string }) {
  const id = useId();
  const err = d.error(path);
  const v = (d.get<string>(path) ?? '') as string;
  return (
    <Field {...frame} htmlFor={id} error={err} wide={frame.wide ?? true}>
      <Textarea
        id={id}
        rows={rows}
        value={v}
        placeholder={placeholder}
        aria-invalid={!!err}
        onChange={(e) => d.set(path, e.target.value)}
      />
    </Field>
  );
}

export function NumberField({
  d,
  path,
  nullable,
  step = 1,
  placeholder,
  ...frame
}: Common & { nullable?: boolean; step?: number; placeholder?: string }) {
  const id = useId();
  const err = d.error(path);
  const v = d.get<number | null>(path);
  return (
    <Field {...frame} htmlFor={id} error={err}>
      <Input
        id={id}
        type="number"
        inputMode="decimal"
        step={step}
        min={0}
        value={v ?? ''}
        placeholder={placeholder}
        aria-invalid={!!err}
        onChange={(e) =>
          d.set(path, e.target.value === '' ? (nullable ? null : 0) : Number(e.target.value))
        }
      />
    </Field>
  );
}

/* ------------------------------------------------------------------ tags */

/** A list of short strings, edited as chips: type and press Enter (or paste a comma list). */
export function TagsField({
  d,
  path,
  placeholder = 'Type and press Enter',
  ...frame
}: Common & { placeholder?: string }) {
  const id = useId();
  const err = d.error(path);
  const items = (d.get<string[]>(path) ?? []) as string[];
  const [text, setText] = useState('');
  const add = (raw: string) => {
    const next = raw
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s && !items.includes(s));
    if (next.length) d.set(path, [...items, ...next]);
    setText('');
  };
  return (
    <Field {...frame} htmlFor={id} error={err} wide={frame.wide ?? true}>
      <div
        className={cn(
          'flex min-h-9 flex-wrap items-center gap-1.5 rounded-md border border-input bg-transparent px-2 py-1.5 shadow-xs transition-[color,box-shadow] focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50 dark:bg-input/30',
          err && 'border-destructive',
        )}
      >
        {items.map((t, i) => (
          <Badge key={`${t}-${i}`} variant="secondary" className="gap-1 pr-1 text-sm font-normal">
            {t}
            <button
              type="button"
              className="rounded-sm p-0.5 text-muted-foreground hover:bg-background hover:text-foreground"
              aria-label={`Remove ${t}`}
              onClick={() =>
                d.set(
                  path,
                  items.filter((_, j) => j !== i),
                )
              }
            >
              <X className="size-3" />
            </button>
          </Badge>
        ))}
        <input
          id={id}
          value={text}
          placeholder={items.length ? '' : placeholder}
          className="min-w-24 flex-1 bg-transparent px-1 text-sm outline-none placeholder:text-muted-foreground"
          onChange={(e) =>
            e.target.value.includes(',') ? add(e.target.value) : setText(e.target.value)
          }
          onBlur={() => text.trim() && add(text)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              add(text);
            } else if (e.key === 'Backspace' && !text && items.length) {
              d.set(path, items.slice(0, -1));
            }
          }}
        />
      </div>
    </Field>
  );
}

/* ------------------------------------------------------------------ media */

/** Upload a file (or paste a URL); images show a preview. */
export function MediaField({
  d,
  path,
  folder,
  accept = 'image/*',
  ...frame
}: Common & { folder: string; accept?: string }) {
  const err = d.error(path);
  const v = (d.get<string>(path) ?? '') as string;
  return (
    <Field {...frame} error={err}>
      <MediaPicker
        value={v}
        onChange={(nv) => d.set(path, nv)}
        folder={folder}
        accept={accept}
        invalid={!!err}
      />
    </Field>
  );
}

export function MediaPicker({
  value,
  onChange,
  folder,
  accept = 'image/*',
  invalid,
  compact,
}: {
  value: string;
  onChange: (v: string) => void;
  folder: string;
  accept?: string;
  invalid?: boolean;
  compact?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [showUrl, setShowUrl] = useState(false);
  const [broken, setBroken] = useState(false);
  const image = isImageRef(value) && !broken;

  const pick = async (file?: File) => {
    if (!file) return;
    setBusy(true);
    try {
      const m = await upload(file, folder);
      setBroken(false);
      onChange(m.url);
      toast.success(`Uploaded ${file.name}`);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  };

  return (
    <div
      className={cn(
        'flex items-center gap-3 rounded-lg border border-dashed p-2.5 transition-colors',
        invalid && 'border-destructive',
      )}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        pick(e.dataTransfer.files[0]);
      }}
    >
      <div
        className={cn(
          'grid shrink-0 place-items-center overflow-hidden rounded-md border bg-muted/60',
          compact ? 'size-14' : 'size-16',
        )}
      >
        {image ? (
          <img
            src={previewSrc(value)}
            alt=""
            className="size-full object-contain"
            onError={() => setBroken(true)}
          />
        ) : value ? (
          <FileText className="size-6 text-muted-foreground" />
        ) : (
          <ImageOff className="size-5 text-muted-foreground/60" />
        )}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        {showUrl ? (
          <Input
            autoFocus
            value={value}
            placeholder="https://… or /resume.pdf"
            onChange={(e) => {
              setBroken(false);
              onChange(e.target.value);
            }}
            onBlur={() => setShowUrl(false)}
          />
        ) : (
          <p className="truncate text-xs text-muted-foreground" title={value}>
            {value
              ? isBundled(value)
                ? 'Bundled with the site'
                : value.split('/').pop()
              : 'Drop a file here, or upload one'}
          </p>
        )}
        <div className="flex flex-wrap gap-1.5">
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={busy}
            onClick={() => input.current?.click()}
          >
            {busy ? <Loader2 className="animate-spin" /> : <Upload />}
            {busy ? 'Uploading…' : value ? 'Replace' : 'Upload'}
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => setShowUrl((s) => !s)}>
            <Link2 /> URL
          </Button>
          {value && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="text-muted-foreground"
              onClick={() => onChange('')}
            >
              <X /> Clear
            </Button>
          )}
        </div>
      </div>
      <input
        ref={input}
        type="file"
        hidden
        accept={accept}
        onChange={(e) => pick(e.target.files?.[0])}
      />
    </div>
  );
}

/* ------------------------------------------------------------------ colour */

export function ColorField({ d, path, ...frame }: Common) {
  const id = useId();
  const err = d.error(path);
  const v = (d.get<string>(path) ?? '') as string;
  return (
    <Field {...frame} htmlFor={id} error={err}>
      <div className="flex items-center gap-2">
        <label
          className="relative size-9 shrink-0 cursor-pointer overflow-hidden rounded-md border shadow-xs"
          style={{ background: /^#[0-9a-f]{6}$/i.test(v) ? v : 'transparent' }}
        >
          <input
            type="color"
            className="absolute inset-0 cursor-pointer opacity-0"
            value={/^#[0-9a-f]{6}$/i.test(v) ? v : '#c8674a'}
            onChange={(e) => d.set(path, e.target.value)}
            aria-label={frame.label}
          />
        </label>
        <Input
          id={id}
          value={v}
          className="font-mono"
          aria-invalid={!!err}
          onChange={(e) => d.set(path, e.target.value)}
        />
      </div>
    </Field>
  );
}

/* ------------------------------------------------------------------ add button */

export function AddButton({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className="self-start border-dashed"
      onClick={onClick}
    >
      <Plus /> {children}
    </Button>
  );
}
