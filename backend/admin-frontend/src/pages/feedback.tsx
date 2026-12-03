import { useEffect, useState, type ReactNode } from 'react';
import { Mail, MessageSquareHeart, RefreshCw, Star, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Confirm, PageError, PageHeader, PageLoading } from '@/components/page';
import { api, errorMessage, getList, type Feedback } from '@/lib/api';
import { averageRating, isNew, markSeen, seenAt } from '@/lib/feedback';
import { useLoad } from '@/lib/hooks';
import { cn } from '@/lib/utils';

export const feedbackWhen = (iso: string) =>
  new Date(iso).toLocaleString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });

export function Stars({ n, className }: { n: number; className?: string }) {
  return (
    <span
      className={cn('inline-flex items-center gap-0.5', className)}
      role="img"
      aria-label={`${n} of 5 stars`}
    >
      {[1, 2, 3, 4, 5].map((i) => (
        <Star
          key={i}
          className={cn(
            'size-4',
            i <= n ? 'fill-amber-400 text-amber-400' : 'text-muted-foreground/40',
          )}
        />
      ))}
    </span>
  );
}

/** One visitor's note: stars, who, when, what they wrote. */
export function FeedbackItem({
  f,
  fresh,
  onDelete,
}: {
  f: Feedback;
  fresh?: boolean;
  onDelete?: () => void;
}) {
  return (
    <Card className={cn('gap-3 py-4', fresh && 'border-primary/50')}>
      <CardContent className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-3 text-sm">
            {f.rating ? <Stars n={f.rating} /> : null}
            <span className="font-medium">{f.name || 'Anonymous'}</span>
            {f.email && (
              <a
                href={`mailto:${f.email}?subject=${encodeURIComponent('Thanks for your feedback')}`}
                className="inline-flex items-center gap-1 text-muted-foreground underline-offset-2 hover:underline"
              >
                <Mail className="size-3.5" />
                {f.email}
              </a>
            )}
            {fresh && <Badge>New</Badge>}
          </div>
          <div className="flex items-center gap-1">
            <span className="text-xs text-muted-foreground">{feedbackWhen(f.at)}</span>
            {onDelete && (
              <Button
                variant="ghost"
                size="icon"
                aria-label="Delete this feedback"
                onClick={onDelete}
              >
                <Trash2 className="size-4" />
              </Button>
            )}
          </div>
        </div>
        {f.message ? (
          <p className="text-sm leading-relaxed whitespace-pre-wrap">{f.message}</p>
        ) : (
          <p className="text-sm text-muted-foreground italic">Rated without a note.</p>
        )}
      </CardContent>
    </Card>
  );
}

type Filter = 'all' | 'notes' | 1 | 2 | 3 | 4 | 5;

/** Notes visitors left with the feedback bubble at the end of the site's journey. */
export function FeedbackPage() {
  const { data, error, reload } = useLoad(() => getList<Feedback>('feedback'));
  const [removing, setRemoving] = useState<Feedback | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  // What was new when the page opened stays marked while you read; the menu badge clears.
  const [since] = useState(seenAt);
  useEffect(() => {
    if (data) markSeen();
  }, [data]);

  const header = (
    <PageHeader
      title="Feedback"
      description="What visitors said in the feedback bubble on the site's last screen (Let's connect)."
      actions={
        <Button variant="outline" size="sm" onClick={reload}>
          <RefreshCw /> Refresh
        </Button>
      }
    />
  );
  if (error)
    return (
      <>
        {header}
        <PageError error={error} retry={reload} />
      </>
    );
  if (!data) return <PageLoading />;

  const { average, rated } = averageRating(data);
  const fresh = data.filter((f) => isNew(f, since)).length;
  const count = (n: number) => data.filter((f) => f.rating === n).length;
  const shown = data.filter((f) =>
    filter === 'all' ? true : filter === 'notes' ? !!f.message : f.rating === filter,
  );

  const remove = async (f: Feedback) => {
    try {
      await api('DELETE', `feedback/${f.id}`);
      toast.success('Feedback deleted');
      reload();
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  const chip = (value: Filter, label: ReactNode, n: number) => (
    <Button
      key={String(value)}
      size="sm"
      variant={filter === value ? 'default' : 'outline'}
      onClick={() => setFilter(value)}
      aria-pressed={filter === value}
    >
      {label}
      <span className="tabular-nums opacity-70">{n}</span>
    </Button>
  );

  return (
    <>
      {header}
      {data.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-2 py-12 text-center text-sm text-muted-foreground">
            <MessageSquareHeart className="size-8 text-muted-foreground/60" />
            No feedback yet. It shows up here as soon as a visitor sends it.
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="mb-5 grid grid-cols-3 gap-4">
            <Card className="gap-1 py-4">
              <CardContent className="px-5">
                <p className="text-2xl font-semibold tracking-tight">{data.length}</p>
                <p className="text-sm text-muted-foreground">
                  {data.length === 1 ? 'note' : 'notes'} in all
                </p>
              </CardContent>
            </Card>
            <Card className="gap-1 py-4">
              <CardContent className="px-5">
                <p className="text-2xl font-semibold tracking-tight">
                  {rated ? average.toFixed(1) : '—'}
                </p>
                <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                  {rated ? <Stars n={Math.round(average)} /> : null}
                  average of {rated} {rated === 1 ? 'rating' : 'ratings'}
                </p>
              </CardContent>
            </Card>
            <Card className="gap-1 py-4">
              <CardContent className="px-5">
                <p className="text-2xl font-semibold tracking-tight">{fresh}</p>
                <p className="text-sm text-muted-foreground">new since your last visit</p>
              </CardContent>
            </Card>
          </div>

          <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Show">
            {chip('all', 'All', data.length)}
            {chip('notes', 'With a note', data.filter((f) => f.message).length)}
            {([5, 4, 3, 2, 1] as const).map((n) =>
              chip(
                n,
                <>
                  {n} <Star className="fill-current" />
                </>,
                count(n),
              ),
            )}
          </div>

          {shown.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              Nothing matches this filter.
            </p>
          ) : (
            <ul className="flex flex-col gap-3">
              {shown.map((f) => (
                <li key={f.id}>
                  <FeedbackItem f={f} fresh={isNew(f, since)} onDelete={() => setRemoving(f)} />
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      <Confirm
        open={!!removing}
        onOpenChange={(o) => !o && setRemoving(null)}
        title="Delete this feedback?"
        description="It's removed for good."
        onConfirm={() => removing && void remove(removing)}
      />
    </>
  );
}
