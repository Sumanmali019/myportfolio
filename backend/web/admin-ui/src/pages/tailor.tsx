import { useEffect, useState } from 'react';
import { ArrowLeft, CircleAlert, Loader2, Trash2, Wand2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Confirm, PageHeader } from '@/components/page';
import { api, errorMessage, getList, type ResumeState, type TailoredResume } from '@/lib/api';
import { navigate, useLoad } from '@/lib/hooks';
import { cn } from '@/lib/utils';

const back = (to: string, label: string) => (
  <a
    href={`#/${to}`}
    className="mb-2 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
  >
    <ArrowLeft className="size-4" /> {label}
  </a>
);

const scoreTone = (n: number) =>
  n >= 75 ? 'text-success' : n >= 50 ? 'text-warning' : 'text-destructive';

/* ------------------------------------------------------------------ new tailoring + history */

const STEPS = [
  'Reading the job description…',
  'Matching it against your CV…',
  'Rewriting your bullets…',
  'Checking nothing was invented…',
];

export function TailorPage() {
  const state = useLoad(() => api<ResumeState>('GET', 'resume'));
  const history = useLoad(() => getList<TailoredResume>('resume/tailored'));
  const [title, setTitle] = useState('');
  const [jd, setJd] = useState('');
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState(0);
  const [error, setError] = useState('');
  const [deleting, setDeleting] = useState<TailoredResume | null>(null);

  useEffect(() => {
    if (!busy) return;
    setStep(0);
    const t = setInterval(() => setStep((s) => Math.min(s + 1, STEPS.length - 1)), 6000);
    return () => clearInterval(t);
  }, [busy]);

  const run = async () => {
    setBusy(true);
    setError('');
    try {
      const t = await api<TailoredResume>('POST', 'resume/tailor', { jobDescription: jd, title });
      toast.success('Tailored CV ready', { description: `${t.match.score}% match` });
      navigate(`cv/tailor/${t.id}`);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  const remove = async (t: TailoredResume) => {
    try {
      await api('DELETE', `resume/tailored/${t.id}`);
      history.reload();
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  const ai = state.data?.aiEnabled;
  const tooShort = jd.trim().length < 80;

  return (
    <>
      <PageHeader
        back={back('cv', 'CV builder')}
        title="Tailor your CV to a job"
        description="Paste a job description. AI rewrites your CV’s wording and emphasis for it — using only what’s already in your CV — and scores the match. Your saved CV is not changed."
      />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Card className="min-w-0">
          <CardContent className="space-y-4">
            {state.data && !ai && (
              <p className="flex items-start gap-2 rounded-md border border-warning/40 bg-warning/10 p-3 text-sm">
                <CircleAlert className="mt-0.5 size-4 shrink-0 text-warning" /> AI tailoring is off:
                set OPENAI_API_KEY on the server.
              </p>
            )}
            <div className="space-y-2">
              <Label htmlFor="jt">
                Role and company{' '}
                <span className="font-normal text-muted-foreground">(optional)</span>
              </Label>
              <Input
                id="jt"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Senior Flutter Engineer — Acme"
              />
            </div>
            <div className="space-y-2">
              <div className="flex items-baseline justify-between">
                <Label htmlFor="jd">Job description</Label>
                <span className="text-xs text-muted-foreground">
                  {jd.length.toLocaleString()} / 20,000
                </span>
              </div>
              <Textarea
                id="jd"
                value={jd}
                onChange={(e) => setJd(e.target.value.slice(0, 20000))}
                placeholder="Paste the whole job post: responsibilities, requirements, nice-to-haves…"
                className="min-h-72 w-full resize-y [field-sizing:fixed]"
                style={{ fieldSizing: 'fixed' } as React.CSSProperties}
              />
            </div>
            {error && (
              <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
                {error}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-3">
              <Button onClick={run} disabled={busy || tooShort || !ai}>
                {busy ? <Loader2 className="animate-spin" /> : <Wand2 />}
                {busy ? 'Tailoring…' : 'Tailor my CV'}
              </Button>
              {busy && (
                <span className="text-sm text-muted-foreground">
                  {STEPS[step]} This takes 15–40 seconds.
                </span>
              )}
              {!busy && tooShort && jd && (
                <span className="text-sm text-muted-foreground">Paste the full description.</span>
              )}
            </div>
          </CardContent>
        </Card>

        <Card className="min-w-0 self-start">
          <CardHeader>
            <CardTitle className="text-base">Tailored CVs</CardTitle>
            <CardDescription>Each one is kept, so you can download it again later.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {history.error ? (
              <p className="text-sm text-destructive">{history.error.message}</p>
            ) : !history.data ? (
              <Loader2 className="size-4 animate-spin text-muted-foreground" />
            ) : history.data.length === 0 ? (
              <p className="text-sm text-muted-foreground">None yet.</p>
            ) : (
              history.data.map((t) => (
                <div
                  key={t.id}
                  className="group flex items-center gap-3 rounded-lg border p-3 hover:bg-muted/40"
                >
                  <a
                    href={`#/cv/tailor/${t.id}`}
                    className="flex min-w-0 flex-1 items-center gap-3"
                  >
                    <span
                      className={cn(
                        'w-10 shrink-0 text-center text-sm font-semibold tabular-nums',
                        scoreTone(t.match.score),
                      )}
                    >
                      {t.match.score}%
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium">{t.title}</span>
                      <span className="block text-xs text-muted-foreground">
                        {new Date(t.createdAt).toLocaleDateString(undefined, {
                          day: 'numeric',
                          month: 'short',
                          year: 'numeric',
                        })}
                      </span>
                    </span>
                  </a>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="size-8 opacity-60 group-hover:opacity-100 hover:text-destructive"
                    aria-label="Delete"
                    onClick={() => setDeleting(t)}
                  >
                    <Trash2 />
                  </Button>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
      <Confirm
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title="Delete this tailored CV?"
        description={`“${deleting?.title}” is removed. Your main CV is not affected.`}
        onConfirm={() => deleting && remove(deleting)}
      />
    </>
  );
}
