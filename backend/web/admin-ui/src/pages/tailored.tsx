import { useMemo, useState } from 'react';
import { Check, Download, FileText, Loader2, Minus, PenLine, Plus, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { PdfPreview } from '@/components/cv-parts';
import { Confirm, PageError, PageHeader, PageLoading } from '@/components/page';
import {
  api,
  errorMessage,
  pdfName,
  resumePDF,
  saveBlob,
  type ResumeState,
  type TailoredResume,
} from '@/lib/api';
import { diffResume, plain, type Block, type Line } from '@/lib/diff';
import { navigate, useLoad } from '@/lib/hooks';
import { cn } from '@/lib/utils';

const scoreTone = (n: number) =>
  n >= 75 ? 'text-success' : n >= 50 ? 'text-warning' : 'text-destructive';

/** Text with its inline links. */
function Inline({ text }: { text: string }) {
  const parts: React.ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(/\[([^[\]]+)\]\(([^()\s]+)\)/g)) {
    if (m.index! > last) parts.push(text.slice(last, m.index));
    parts.push(
      <a
        key={m.index}
        href={m[2]}
        target="_blank"
        rel="noopener"
        className="text-primary underline underline-offset-2"
      >
        {m[1]}
      </a>,
    );
    last = m.index! + m[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return <>{parts}</>;
}

/** A list of requirements, each wrapping to as many lines as it needs. */
function Requirements({ items, tone }: { items: string[]; tone: 'ok' | 'missing' }) {
  return (
    <ul className="space-y-1.5">
      {items.map((m) => (
        <li key={m} className="flex items-start gap-2 text-sm leading-snug">
          {tone === 'ok' ? (
            <Check className="mt-0.5 size-4 shrink-0 text-success" />
          ) : (
            <X className="mt-0.5 size-4 shrink-0 text-warning" />
          )}
          <span className="min-w-0 break-words">{m}</span>
        </li>
      ))}
    </ul>
  );
}

export function TailoredPage({ id }: { id: string }) {
  const {
    data: t,
    error,
    reload,
  } = useLoad(() => api<TailoredResume>('GET', `resume/tailored/${encodeURIComponent(id)}`), [id]);
  // Tailorings made before the CV was kept with them compare with today's draft.
  const current = useLoad(() => api<ResumeState>('GET', 'resume'));
  const [busy, setBusy] = useState<'pdf' | 'apply' | null>(null);
  const [confirm, setConfirm] = useState(false);
  const base = t?.base ?? current.data?.draft;
  const diff = useMemo(() => (t && base ? diffResume(base, t.resume) : null), [t, base]);

  if (error) return <PageError error={error} retry={reload} />;
  if (!t) return <PageLoading />;

  const download = async () => {
    setBusy('pdf');
    try {
      saveBlob(
        await resumePDF(t.resume),
        pdfName(t.resume.name, t.title.split('—').at(-1)?.trim() || 'CV'),
      );
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(null);
    }
  };
  const apply = async () => {
    setBusy('apply');
    try {
      await api('PUT', 'resume', t.resume);
      toast.success('Your CV draft now uses this version', {
        description: 'Review it, then publish when ready.',
      });
      navigate('cv');
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <PageHeader
        back={
          <a
            href="#/cv/tailor"
            className="mb-2 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
          >
            ← Tailor to a job
          </a>
        }
        title={t.title}
        description={`Tailored ${new Date(t.createdAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })} with ${t.model}.`}
        actions={
          <>
            <Button variant="outline" onClick={() => setConfirm(true)} disabled={busy !== null}>
              {busy === 'apply' ? <Loader2 className="animate-spin" /> : <FileText />} Use as my CV
              draft
            </Button>
            <Button onClick={download} disabled={busy !== null}>
              {busy === 'pdf' ? <Loader2 className="animate-spin" /> : <Download />} Download PDF
            </Button>
          </>
        }
      />
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <div className="min-w-0 space-y-4">
          <Card>
            <CardContent className="space-y-3">
              <div className="flex items-end justify-between">
                <p className="text-sm text-muted-foreground">Match with the job</p>
                <p className={cn('text-3xl font-semibold tabular-nums', scoreTone(t.match.score))}>
                  {t.match.score}%
                </p>
              </div>
              <Progress value={t.match.score} />
              <p className="text-sm">{t.match.summary}</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Requirements</CardTitle>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="space-y-2">
                <p className="text-sm font-medium text-success">
                  Your CV shows ({t.match.matched.length})
                </p>
                <Requirements items={t.match.matched} tone="ok" />
              </div>
              {t.match.missing.length > 0 && (
                <div className="space-y-2">
                  <p className="text-sm font-medium text-warning">
                    Not shown in your CV ({t.match.missing.length})
                  </p>
                  <Requirements items={t.match.missing} tone="missing" />
                  <p className="text-xs text-muted-foreground">
                    Nothing was added for these. If you do have this experience, add it to your CV
                    and tailor again.
                  </p>
                </div>
              )}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Why it changed</CardTitle>
            </CardHeader>
            <CardContent>
              <ul className="list-disc space-y-1.5 pl-4 text-sm">
                {t.changes.map((c, i) => (
                  <li key={i}>{c}</li>
                ))}
              </ul>
            </CardContent>
          </Card>
          <details className="rounded-xl border bg-card p-4 text-sm">
            <summary className="cursor-pointer font-medium">Job description</summary>
            <p className="mt-3 whitespace-pre-wrap text-muted-foreground">{t.jobDescription}</p>
          </details>
        </div>

        <Tabs defaultValue="changes" className="min-w-0 xl:sticky xl:top-6">
          <TabsList className="w-full sm:w-auto">
            <TabsTrigger value="changes">
              <PenLine /> What changed {diff ? `(${diff.changed})` : ''}
            </TabsTrigger>
            <TabsTrigger value="pdf">
              <FileText /> PDF
            </TabsTrigger>
          </TabsList>
          <TabsContent value="changes">
            <Card className="gap-0 py-0 xl:max-h-[calc(100svh-6rem)] xl:overflow-y-auto">
              {diff ? <Changes diff={diff} fromDraft={!t.base} /> : <PageLoading />}
            </Card>
          </TabsContent>
          <TabsContent value="pdf" forceMount className="data-[state=inactive]:hidden">
            <PdfPreview cv={t.resume} className="h-[80vh] xl:h-[calc(100svh-6rem)]" />
          </TabsContent>
        </Tabs>
      </div>
      <Confirm
        open={confirm}
        onOpenChange={setConfirm}
        title="Replace your CV draft with this version?"
        description="Your saved draft is overwritten (the published CV stays live until you publish). You can edit it afterwards."
        action="Replace draft"
        destructive={false}
        onConfirm={apply}
      />
    </>
  );
}

/* ------------------------------------------------------------------ the changes */

function Legend() {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
      <span className="flex items-center gap-1.5">
        <span className="size-2.5 rounded-sm bg-warning/80" /> Reworded
      </span>
      <span className="flex items-center gap-1.5">
        <span className="size-2.5 rounded-sm bg-success/70" /> New wording
      </span>
      <span className="flex items-center gap-1.5">
        <span className="size-2.5 rounded-sm bg-destructive/60" /> Left out
      </span>
      <span className="flex items-center gap-1.5">
        <span className="size-2.5 rounded-sm border bg-background" /> Unchanged
      </span>
    </div>
  );
}

function Changes({ diff, fromDraft }: { diff: ReturnType<typeof diffResume>; fromDraft: boolean }) {
  return (
    <div className="divide-y">
      <div className="space-y-2 p-5">
        <p className="text-sm">
          <span className="font-semibold">{diff.changed}</span> line{diff.changed === 1 ? '' : 's'}{' '}
          changed for this job.
          {fromDraft && (
            <span className="text-muted-foreground"> Compared with your current CV draft.</span>
          )}
        </p>
        <Legend />
      </div>

      {(diff.headline || diff.summary) && (
        <div className="space-y-4 p-5">
          {diff.headline && (
            <TextChange label="Headline" was={diff.headline.was} now={diff.headline.now} />
          )}
          {diff.summary && (
            <TextChange label="Summary" was={diff.summary.was} now={diff.summary.now} />
          )}
        </div>
      )}

      <div className="space-y-2 p-5">
        <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
          Skills
        </p>
        {diff.skills.groups.map((g) => (
          <p key={g.name} className="text-sm">
            <span className="font-medium">{g.name}: </span>
            {g.items.join(', ')}
          </p>
        ))}
        {diff.skills.removed.length > 0 && (
          <p className="text-sm">
            <span className="text-muted-foreground">Left out: </span>
            <span className="text-muted-foreground line-through decoration-destructive/60">
              {diff.skills.removed.join(', ')}
            </span>
          </p>
        )}
      </div>

      {diff.experience.length > 0 && <Blocks title="Experience" blocks={diff.experience} />}
      {diff.projects.length > 0 && <Blocks title="Projects" blocks={diff.projects} />}
      {diff.projectsLeftOut.length > 0 && (
        <div className="p-5 text-sm">
          <span className="text-muted-foreground">Projects left out: </span>
          <span className="text-muted-foreground line-through decoration-destructive/60">
            {diff.projectsLeftOut.join(', ')}
          </span>
        </div>
      )}
    </div>
  );
}

function TextChange({ label, was, now }: { label: string; was?: string; now?: string }) {
  return (
    <div className="space-y-1.5">
      <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{label}</p>
      {now && (
        <p className="rounded-md border-l-2 border-warning bg-warning/15 px-3 py-2 text-sm">
          <Inline text={now} />
        </p>
      )}
      {was && plain(was).trim() && (
        <p className="px-3 text-xs text-muted-foreground">
          Was: <span className="line-through decoration-muted-foreground/50">{plain(was)}</span>
        </p>
      )}
    </div>
  );
}

function Blocks({ title, blocks }: { title: string; blocks: Block[] }) {
  return (
    <div className="space-y-5 p-5">
      <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{title}</p>
      {blocks.map((b, i) => (
        <div key={i} className="space-y-2">
          <div>
            <p className="text-sm font-semibold">{b.title}</p>
            {b.subtitle && <p className="text-xs text-muted-foreground">{b.subtitle}</p>}
          </div>
          <ul className="space-y-1.5">
            {b.diff.lines.map((l, j) => (
              <LineRow key={j} line={l} />
            ))}
            {b.diff.removed.map((r, j) => (
              <li
                key={`r${j}`}
                className="flex gap-2 rounded-md border-l-2 border-destructive/60 bg-destructive/5 px-3 py-1.5 text-sm text-muted-foreground"
              >
                <Minus className="mt-0.5 size-3.5 shrink-0 text-destructive" />
                <span className="line-through decoration-destructive/50">{plain(r)}</span>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

function LineRow({ line }: { line: Line }) {
  const [showWas, setShowWas] = useState(false);
  if (line.kind === 'same')
    return (
      <li className="flex gap-2 px-3 py-1.5 text-sm text-muted-foreground">
        <span className="mt-2 size-1 shrink-0 rounded-full bg-muted-foreground/60" />
        <span>
          <Inline text={line.text} />
        </span>
      </li>
    );
  const reworded = line.kind === 'reworded';
  return (
    <li
      className={cn(
        'rounded-md border-l-2 px-3 py-1.5 text-sm',
        reworded ? 'border-warning bg-warning/15' : 'border-success bg-success/10',
      )}
    >
      <div className="flex gap-2">
        {reworded ? (
          <PenLine className="mt-0.5 size-3.5 shrink-0 text-warning" />
        ) : (
          <Plus className="mt-0.5 size-3.5 shrink-0 text-success" />
        )}
        <span className="min-w-0 flex-1">
          <Inline text={line.text} />
        </span>
        {reworded && (
          <button
            type="button"
            onClick={() => setShowWas((s) => !s)}
            className="shrink-0 self-start text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
          >
            {showWas ? 'Hide original' : 'Original'}
          </button>
        )}
      </div>
      {reworded && showWas && line.was && (
        <p className="mt-1.5 ml-5.5 text-xs text-muted-foreground line-through decoration-muted-foreground/50">
          {plain(line.was)}
        </p>
      )}
    </li>
  );
}
