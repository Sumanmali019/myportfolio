import { useId, useState, type FormEvent, type ReactNode } from 'react';
import { AlertCircle, Loader2, RotateCcw, Save } from 'lucide-react';
import { toast } from 'sonner';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiError, errorMessage } from '@/lib/api';
import type { Draft } from '@/lib/hooks';
import { ShownOn, type Surface } from '@/lib/surfaces';
import { cn } from '@/lib/utils';
import { Field } from './fields';

export function PageHeader({
  title,
  description,
  actions,
  back,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  back?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0 space-y-1">
        {back}
        <h1 className="text-2xl font-semibold tracking-tight break-words sm:truncate">{title}</h1>
        {description && (
          <div className="max-w-2xl text-sm text-muted-foreground">{description}</div>
        )}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

/** A titled card holding a grid of fields. */
export function Section({
  title,
  description,
  action,
  shows,
  children,
  className,
}: {
  title: string;
  description?: ReactNode;
  /** Where everything in this section shows on the site. */
  shows?: Surface[];
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Card className={cn('gap-5', className)}>
      <CardHeader className="flex flex-row items-start justify-between gap-4">
        <div className="space-y-1.5">
          <CardTitle className="text-base">{title}</CardTitle>
          {description && <CardDescription>{description}</CardDescription>}
          {shows && <ShownOn where={shows} className="pt-1" />}
        </div>
        {action}
      </CardHeader>
      {children && <CardContent className="grid gap-5 sm:grid-cols-2">{children}</CardContent>}
    </Card>
  );
}

export function PageLoading() {
  return (
    <div className="space-y-4">
      <Skeleton className="h-8 w-48" />
      <Skeleton className="h-4 w-80" />
      <Skeleton className="mt-6 h-48 w-full" />
      <Skeleton className="h-32 w-full" />
    </div>
  );
}

export function PageError({ error, retry }: { error: Error; retry?: () => void }) {
  return (
    <Card className="border-destructive/40">
      <CardContent className="flex items-start gap-3">
        <AlertCircle className="mt-0.5 size-5 shrink-0 text-destructive" />
        <div className="space-y-2">
          <p className="font-medium">Couldn’t load this page</p>
          <p className="text-sm text-muted-foreground">{error.message}</p>
          {retry && (
            <Button size="sm" variant="outline" onClick={retry}>
              Try again
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

/**
 * A form for a draft: a sticky bar appears with Save / Discard once something changes, and a
 * 422 from the API lists every problem at the top.
 */
export function DraftForm<T>({
  d,
  save,
  saveLabel = 'Save changes',
  alwaysShowBar,
  children,
}: {
  d: Draft<T>;
  save: (v: T) => Promise<T | void>;
  saveLabel?: string;
  alwaysShowBar?: boolean;
  children: ReactNode;
}) {
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const saved = await save(d.value);
      d.commit((saved ?? d.value) as T);
      toast.success('Saved', { description: 'Publish when you’re ready for it to go live.' });
    } catch (err) {
      d.fail(err);
      toast.error(
        err instanceof ApiError && err.status === 422
          ? 'Some fields need fixing'
          : errorMessage(err),
      );
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      setBusy(false);
    }
  };
  const problems = Object.entries(d.errors);
  return (
    <form onSubmit={submit} noValidate className="space-y-6 pb-24">
      {problems.length > 0 && (
        <Card className="border-destructive/40 bg-destructive/5">
          <CardContent className="flex gap-3">
            <AlertCircle className="mt-0.5 size-5 shrink-0 text-destructive" />
            <div>
              <p className="font-medium">
                Fix {problems.length === 1 ? 'this' : `these ${problems.length}`} before saving
              </p>
              <ul className="mt-1 list-disc space-y-0.5 pl-4 text-sm text-muted-foreground">
                {problems.map(([k, m]) => (
                  <li key={k}>
                    <span className="font-mono text-xs">{k}</span>: {m}
                  </li>
                ))}
              </ul>
            </div>
          </CardContent>
        </Card>
      )}
      {children}
      {(d.dirty || alwaysShowBar) && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t bg-background/90 backdrop-blur md:left-64">
          <div className="mx-auto flex max-w-4xl items-center justify-between gap-3 px-4 py-3 sm:px-8">
            <p className="text-sm text-muted-foreground">
              {d.dirty ? (
                <>
                  <span className="mr-2 inline-block size-2 rounded-full bg-warning align-middle" />
                  Unsaved changes
                </>
              ) : (
                'No changes yet'
              )}
            </p>
            <div className="flex gap-2">
              {d.dirty && (
                <Button type="button" variant="ghost" onClick={d.reset} disabled={busy}>
                  <RotateCcw /> Discard
                </Button>
              )}
              <Button type="submit" disabled={busy || (!d.dirty && !alwaysShowBar)}>
                {busy ? <Loader2 className="animate-spin" /> : <Save />}
                {saveLabel}
              </Button>
            </div>
          </div>
        </div>
      )}
    </form>
  );
}

/* ------------------------------------------------------------------ select */

const NONE = '__none__';

export function SelectField({
  d,
  path,
  options,
  label,
  shows,
  hint,
  optional,
  placeholder = 'Choose…',
}: {
  d: Draft<any>;
  path: string;
  options: Array<{ value: string; label: ReactNode }>;
  label: string;
  shows?: Surface[];
  hint?: string;
  optional?: boolean;
  placeholder?: string;
}) {
  const id = useId();
  const err = d.error(path);
  const v = (d.get<string>(path) ?? '') as string;
  return (
    <Field label={label} shows={shows} hint={hint} error={err} optional={optional} htmlFor={id}>
      <Select
        value={v === '' ? NONE : v}
        onValueChange={(nv) => d.set(path, nv === NONE ? '' : nv)}
      >
        <SelectTrigger id={id} className="w-full" aria-invalid={!!err}>
          <SelectValue placeholder={placeholder} />
        </SelectTrigger>
        <SelectContent>
          {options.map((o) => (
            <SelectItem key={o.value || NONE} value={o.value || NONE}>
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  );
}

/* ------------------------------------------------------------------ confirm */

export function Confirm({
  open,
  onOpenChange,
  title,
  description,
  action = 'Delete',
  destructive = true,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  title: string;
  description?: ReactNode;
  action?: string;
  destructive?: boolean;
  onConfirm: () => void;
}) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          {description && <AlertDialogDescription>{description}</AlertDialogDescription>}
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction
            className={cn(destructive && 'bg-destructive text-white hover:bg-destructive/90')}
            onClick={onConfirm}
          >
            {action}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
