import { useState } from 'react';
import { Check, Loader2, RefreshCw, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { api, errorMessage } from '@/lib/api';
import { plain } from '@/lib/diff';
import type { Draft } from '@/lib/hooks';

const words = (s: string) => plain(s).trim().split(/\s+/).filter(Boolean).length;

/** Enough to write a bullet from: three words and a dozen characters (the server checks the same). */
export const enoughContext = (notes: string) =>
  plain(notes).trim().length >= 12 && words(notes) >= 3;

/**
 * The "✨ Write with AI" button and its popover: three suggestions to pick from. Disabled, with
 * a hint, until there is enough to write from.
 */
export function AiSuggest({
  ready,
  notReady,
  notes,
  title = 'Write with AI',
  label = 'Write with AI',
  showLabel,
  fetchOptions,
  onPick,
}: {
  ready: boolean;
  /** Why it is disabled (tooltip). */
  notReady: string;
  notes: string;
  title?: string;
  label?: string;
  showLabel?: boolean;
  fetchOptions: () => Promise<string[]>;
  onPick: (text: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [options, setOptions] = useState<string[]>([]);

  const run = async () => {
    setBusy(true);
    setError('');
    try {
      const out = await fetchOptions();
      setOptions(out);
      if (!out.length)
        setError('No usable suggestion this time. Try again, or add a little more detail.');
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const trigger = (
    <Button
      type="button"
      size={showLabel ? 'sm' : 'icon'}
      variant="ghost"
      className={
        showLabel
          ? 'h-7 gap-1 px-2 text-xs text-primary hover:text-primary disabled:text-muted-foreground'
          : 'size-8 text-primary hover:text-primary disabled:text-muted-foreground'
      }
      aria-label={label}
      disabled={!ready}
    >
      <Sparkles className={showLabel ? 'size-3.5' : undefined} />
      {showLabel && label}
    </Button>
  );

  if (!ready)
    return (
      <Tooltip>
        <TooltipTrigger asChild>
          <span tabIndex={0}>{trigger}</span>
        </TooltipTrigger>
        <TooltipContent className="max-w-60 text-xs leading-relaxed">{notReady}</TooltipContent>
      </Tooltip>
    );

  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) run();
        else setOptions([]);
      }}
    >
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent align="end" className="w-[min(32rem,calc(100vw-2rem))] p-0">
        <div className="flex items-center justify-between gap-2 border-b px-4 py-2.5">
          <p className="flex items-center gap-1.5 text-sm font-medium">
            <Sparkles className="size-4 text-primary" /> {title}
          </p>
          <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={run}>
            <RefreshCw className={busy ? 'animate-spin' : undefined} /> Try again
          </Button>
        </div>
        <div className="max-h-[60vh] space-y-2 overflow-y-auto p-3">
          {notes.trim() && (
            <p className="px-1 text-xs text-muted-foreground">
              From your notes:{' '}
              <span className="text-foreground">
                “{plain(notes).slice(0, 160)}
                {plain(notes).length > 160 ? '…' : ''}”
              </span>
            </p>
          )}
          {busy && !options.length && (
            <div className="flex items-center gap-2 px-1 py-6 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" /> Writing three options…
            </div>
          )}
          {error && (
            <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {error}
            </p>
          )}
          {options.map((o, k) => (
            <button
              key={k}
              type="button"
              disabled={busy}
              onClick={() => {
                onPick(o);
                setOpen(false);
                setOptions([]);
              }}
              className="group/opt flex w-full items-start gap-3 rounded-lg border p-3 text-left text-sm transition-colors hover:border-primary/50 hover:bg-primary/5 disabled:opacity-50"
            >
              <span className="flex-1 leading-relaxed">{plain(o)}</span>
              <span className="mt-0.5 inline-flex shrink-0 items-center gap-1 text-xs font-medium text-primary opacity-0 transition-opacity group-hover/opt:opacity-100">
                <Check className="size-3.5" /> Use
              </span>
            </button>
          ))}
          <p className="px-1 pt-1 text-[11px] text-muted-foreground">
            Uses only what you wrote here — it won’t add numbers you didn’t give. Check it reads
            true before saving.
          </p>
        </div>
      </PopoverContent>
    </Popover>
  );
}

/* ------------------------------------------------------------------ bullets */

/** Where a bullet sits (`experience.0.points` → the role and company), for the model. */
function context(d: Draft<any>, path: string) {
  const parentPath = path.replace(/\.points$/, '');
  const parent = (d.get<Record<string, string>>(parentPath) ?? {}) as Record<string, string>;
  const section = path.split('.')[0]!;
  if (section === 'experience')
    return { section, title: parent.title ?? '', organisation: parent.company ?? '' };
  if (section === 'projects')
    return { section, title: parent.name ?? '', organisation: parent.role ?? '' };
  return { section: 'custom', title: parent.title ?? '', organisation: '' };
}

/** ✨ on a CV bullet: rough notes become three finished bullets. */
export function BulletAI({
  d,
  path,
  index,
  onPick,
}: {
  d: Draft<any>;
  path: string;
  index: number;
  onPick: (text: string) => void;
}) {
  const items = (d.get<string[]>(path) ?? []) as string[];
  const notes = items[index] ?? '';
  return (
    <AiSuggest
      ready={enoughContext(notes)}
      notReady="Type a few words first — what you did, the tools, the result — and AI writes the bullet."
      notes={notes}
      label="Write this bullet with AI"
      fetchOptions={async () =>
        (
          await api<{ bullets: string[] }>('POST', 'resume/bullet', {
            notes,
            ...context(d, path),
            others: items.filter((x, j) => j !== index && x.trim()).map(plain),
          })
        ).bullets
      }
      onPick={onPick}
    />
  );
}

/* ------------------------------------------------------------------ descriptions */

export type TextKind =
  | 'app-summary'
  | 'app-about'
  | 'project-summary'
  | 'profile-intro'
  | 'profile-about'
  | 'cv-summary';

/**
 * ✨ on a description field: writes it from the field's notes and the other fields
 * (`context`: name, company, stack…). Ready once there are six words in all, with a name or
 * three words of notes — the server checks the same.
 */
export function AiTextButton({
  d,
  path,
  kind,
  context: ctx,
}: {
  d: Draft<any>;
  path: string;
  kind: TextKind;
  /** Facts about the same thing, read when the button is used. */
  context: () => Record<string, string | undefined>;
}) {
  const notes = ((d.get<string>(path) ?? '') as string).trim();
  const facts = Object.fromEntries(
    Object.entries(ctx()).filter(([, v]) => v && v.trim()),
  ) as Record<string, string>;
  const total = words(notes) + Object.values(facts).reduce((n, v) => n + words(v), 0);
  const ready = total >= 6 && (words(notes) >= 3 || !!facts.name);
  return (
    <AiSuggest
      ready={ready}
      notReady="Write a few words here (what it is, who it’s for, what you did), or fill in the other fields first — then AI writes it for you."
      notes={notes}
      showLabel
      label={notes ? 'Improve with AI' : 'Write with AI'}
      title={notes ? 'Improve with AI' : 'Write with AI'}
      fetchOptions={async () =>
        (
          await api<{ options: string[] }>('POST', '/api/v1/admin/ai/text', {
            kind,
            notes,
            context: facts,
          })
        ).options
      }
      onPick={(v) => d.set(path, v)}
    />
  );
}
