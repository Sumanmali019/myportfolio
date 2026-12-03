import { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  CircleAlert,
  Clapperboard,
  Copy,
  Download,
  FileText,
  FolderClosed,
  FolderGit2,
  FolderOpen,
  MessageSquareHeart,
  Loader2,
  Smartphone,
  Trash2,
  TriangleAlert,
  UploadCloud,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Confirm, PageError, PageHeader, PageLoading } from '@/components/page';
import { PublishButton } from '@/components/shell';
import {
  api,
  errorMessage,
  getList,
  upload,
  type Animation,
  type App,
  type Feedback,
  type Media,
  type Profile,
  type Project,
  type PublishRecord,
} from '@/lib/api';
import { formatCount } from '@/lib/content';
import { useLoad } from '@/lib/hooks';
import { averageRating, isNew, loadFeedback } from '@/lib/feedback';
import { FeedbackItem, Stars } from '@/pages/feedback';
import { cn } from '@/lib/utils';

/* ------------------------------------------------------------------ publish status */

const STATUS = {
  triggered: { label: 'Rebuild started', icon: CheckCircle2, cls: 'text-success' },
  skipped: { label: 'Skipped', icon: TriangleAlert, cls: 'text-warning' },
  failed: { label: 'Failed', icon: CircleAlert, cls: 'text-destructive' },
} as const;

function PublishStatus({ p }: { p: PublishRecord }) {
  const s = STATUS[p.status];
  return (
    <span className={cn('inline-flex items-center gap-1.5 font-medium', s.cls)}>
      <s.icon className="size-4" /> {s.label}
    </span>
  );
}

const when = (iso: string) => {
  const d = new Date(iso);
  const mins = Math.round((Date.now() - d.getTime()) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  if (mins < 60 * 24) return `${Math.round(mins / 60)} h ago`;
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
};

function useOnPublish(reload: () => void) {
  useEffect(() => {
    window.addEventListener('published', reload);
    return () => window.removeEventListener('published', reload);
  }, [reload]);
}

/* ------------------------------------------------------------------ overview */

export function OverviewPage() {
  const { data, error, reload } = useLoad(() =>
    Promise.all([
      getList<App>('apps'),
      getList<Project>('projects'),
      getList<Animation>('animations'),
      getList<PublishRecord>('publish'),
      loadFeedback(),
    ]),
  );
  useOnPublish(reload);
  if (error) return <PageError error={error} retry={reload} />;
  if (!data) return <PageLoading />;
  const [apps, projects, animations, publishes, feedback] = data;
  const downloads = apps.reduce((n, a) => n + (a.downloads ?? 0), 0);
  const last = publishes[0];
  const noLink = apps.filter((a) => !a.links?.playStore && !a.links?.appStore && !a.links?.web);
  const noDownloads = apps.filter((a) => a.downloads == null && !a.badge);

  const stats = [
    { label: 'Apps', value: apps.length, icon: Smartphone, href: '#/apps' },
    { label: 'Downloads counted', value: formatCount(downloads), icon: Download, href: '#/apps' },
    { label: 'Projects', value: projects.length, icon: FolderGit2, href: '#/projects' },
    {
      label: 'Animations replaced',
      value: `${animations.filter((a) => a.wired && a.file).length} / ${animations.filter((a) => a.wired).length}`,
      icon: Clapperboard,
      href: '#/animations',
    },
  ];

  return (
    <>
      <PageHeader
        title="Overview"
        description="Edit your content, save it, then publish: the site rebuilds with your changes in about 1–2 minutes."
      />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {stats.map((s) => (
          <a key={s.label} href={s.href} className="group">
            <Card className="h-full gap-2 py-5 transition-colors group-hover:border-primary/40">
              <CardContent className="space-y-3 px-5">
                <s.icon className="size-4 text-muted-foreground" />
                <p className="text-2xl font-semibold tracking-tight">{s.value}</p>
                <p className="text-sm text-muted-foreground">{s.label}</p>
              </CardContent>
            </Card>
          </a>
        ))}
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Last publish</CardTitle>
            <CardDescription>
              {last ? (
                <>
                  {when(last.at)}
                  {last.message && <> · {last.message}</>}
                </>
              ) : (
                'Never published from the admin.'
              )}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap items-center justify-between gap-3">
            {last ? <PublishStatus p={last} /> : <span />}
            <PublishButton size="sm" />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Worth a look</CardTitle>
            <CardDescription>Apps that could show more on the site.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            {noLink.length === 0 && noDownloads.length === 0 && (
              <p className="flex items-center gap-2 text-muted-foreground">
                <CheckCircle2 className="size-4 text-success" /> Every app has a link and a download
                figure.
              </p>
            )}
            {noLink.length > 0 && <Todo label="No store or website link" apps={noLink} />}
            {noDownloads.length > 0 && (
              <Todo label="No download count or badge" apps={noDownloads} />
            )}
          </CardContent>
        </Card>
      </div>

      <FeedbackSummary items={feedback} />
    </>
  );
}

/** Overview: what visitors said lately in the site's feedback bubble. */
function FeedbackSummary({ items }: { items: Feedback[] }) {
  const { average, rated } = averageRating(items);
  const fresh = items.filter((f) => isNew(f)).length;
  return (
    <Card className="mt-6">
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
        <div className="space-y-1.5">
          <CardTitle className="flex items-center gap-2 text-base">
            <MessageSquareHeart className="size-4" /> Visitor feedback
          </CardTitle>
          <CardDescription className="flex flex-wrap items-center gap-x-3 gap-y-1">
            {items.length === 0 ? (
              'No feedback yet: it comes from the bubble on the site’s last screen.'
            ) : (
              <>
                <span>
                  {items.length} {items.length === 1 ? 'note' : 'notes'}
                  {fresh > 0 && <> · {fresh} new</>}
                </span>
                {rated > 0 && (
                  <span className="inline-flex items-center gap-1.5">
                    <Stars n={Math.round(average)} /> {average.toFixed(1)} average
                  </span>
                )}
              </>
            )}
          </CardDescription>
        </div>
        {items.length > 0 && (
          <Button size="sm" variant="outline" asChild>
            <a href="#/feedback">
              See all <ArrowRight />
            </a>
          </Button>
        )}
      </CardHeader>
      {items.length > 0 && (
        <CardContent>
          <ul className="flex flex-col gap-3">
            {items.slice(0, 3).map((f) => (
              <li key={f.id}>
                <FeedbackItem f={f} fresh={isNew(f)} />
              </li>
            ))}
          </ul>
        </CardContent>
      )}
    </Card>
  );
}

function Todo({ label, apps }: { label: string; apps: App[] }) {
  return (
    <div className="space-y-2">
      <p className="text-muted-foreground">{label}</p>
      <div className="flex flex-wrap gap-1.5">
        {apps.map((a) => (
          <Button key={a.id} size="sm" variant="outline" asChild>
            <a href={`#/apps/${encodeURIComponent(a.id)}`}>
              {a.name} <ArrowRight />
            </a>
          </Button>
        ))}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ publish history */

export function PublishPage() {
  const { data, error, reload } = useLoad(() => getList<PublishRecord>('publish'));
  useOnPublish(reload);
  const header = (
    <PageHeader
      title="Publish history"
      description="Each publish checks your content and asks the host to rebuild the site from it."
      actions={<PublishButton />}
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
  return (
    <>
      {header}
      <Card className="py-0">
        {data.length === 0 ? (
          <CardContent className="py-12 text-center text-sm text-muted-foreground">
            No publishes yet.
          </CardContent>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-6">Status</TableHead>
                <TableHead>When</TableHead>
                <TableHead className="pr-6">Details</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.map((p) => (
                <TableRow key={p.id}>
                  <TableCell className="pl-6">
                    <PublishStatus p={p} />
                  </TableCell>
                  <TableCell title={new Date(p.at).toLocaleString()}>{when(p.at)}</TableCell>
                  <TableCell className="pr-6 whitespace-normal text-muted-foreground">
                    {p.message || '—'}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>
      <p className="mt-3 text-xs text-muted-foreground">
        The site builds from{' '}
        <a
          className="underline underline-offset-2"
          href="/api/v1/content"
          target="_blank"
          rel="noopener"
        >
          /api/v1/content
        </a>
        .
      </p>
    </>
  );
}

/* ------------------------------------------------------------------ uploads */

/** A folder on the Uploads page: an app or project (with Logo and Screens), or a catch-all. */
interface MediaFolder {
  key: string;
  name: string;
  subs: Array<{ name: string; files: Media[] }>;
}

const baseName = (v: string) => decodeURIComponent(v.split(/[?#]/)[0]!.split('/').pop() ?? '');

/** Whether a stored reference (an upload's URL, or a bundled `asset:apps/<file>`) is this file. */
const isFile = (ref: string | undefined, m: Media) =>
  !!ref && (ref === m.url || ref.endsWith(`/${m.path}`) || baseName(ref) === m.name);

/**
 * Sorts the uploads into folders by what uses them: each app and project (its logo, its
 * screens), the animations, the résumé, and whatever nothing uses yet.
 */
function foldersOf(
  media: Media[],
  apps: App[],
  projects: Project[],
  resume: string | undefined,
): MediaFolder[] {
  const used = new Set<string>();
  const pick = (refs: Array<string | undefined>) =>
    media.filter((m) => refs.some((r) => isFile(r, m)) && !used.has(m.id) && used.add(m.id));
  const folders: MediaFolder[] = [];
  const add = (key: string, name: string, subs: MediaFolder['subs']) => {
    const kept = subs.filter((s) => s.files.length > 0);
    if (kept.length) folders.push({ key, name, subs: kept });
  };
  for (const a of apps)
    add(`app-${a.id}`, a.name, [
      { name: 'Logo', files: pick([a.showcase?.logo]) },
      { name: 'Screens', files: pick((a.showcase?.shots ?? []).map((s) => s.url)) },
    ]);
  for (const p of projects) add(`project-${p.id}`, p.name, [{ name: 'Logo', files: pick([p.logo]) }]);
  add('animations', 'Animations', [
    { name: '', files: media.filter((m) => !used.has(m.id) && m.contentType === 'application/json' && used.add(m.id)) },
  ]);
  add('resume', 'Résumé', [{ name: '', files: pick([resume]) }]);
  add('other', 'Not used', [{ name: '', files: media.filter((m) => !used.has(m.id)) }]);
  return folders;
}

export function MediaPage() {
  const { data, error, reload } = useLoad(() =>
    Promise.all([
      getList<Media>('media'),
      getList<App>('apps').catch(() => [] as App[]),
      getList<Project>('projects').catch(() => [] as Project[]),
      api<Profile>('GET', 'profile').catch(() => null),
    ]),
  );
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState<Media | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const send = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    for (const f of Array.from(files)) {
      try {
        await upload(f, f.type === 'application/json' ? 'animations' : 'uploads');
        toast.success(`Uploaded ${f.name}`);
      } catch (e) {
        toast.error(`${f.name}: ${errorMessage(e)}`);
      }
    }
    setBusy(false);
    reload();
  };
  const remove = async (m: Media) => {
    try {
      await api('DELETE', `media/${encodeURIComponent(m.id)}`);
      toast.success('Deleted');
      reload();
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  const [media, apps, projects, profile] = data ?? [[], [], [], null];
  const folders = foldersOf(media, apps, projects, profile?.contact?.resume);

  const card = (m: Media) => (
    <Card key={m.id} className="group gap-0 overflow-hidden py-0">
      <div className="grid aspect-square place-items-center bg-muted/40">
        {m.contentType.startsWith('image/') ? (
          <img src={m.url} alt="" loading="lazy" className="size-full object-contain p-2" />
        ) : (
          <FileText className="size-8 text-muted-foreground" />
        )}
      </div>
      <div className="flex items-center gap-1 p-2">
        <p className="min-w-0 flex-1 truncate text-xs font-medium" title={m.name}>
          {m.name}
        </p>
        <Button
          size="icon"
          variant="ghost"
          className="size-7"
          aria-label="Copy URL"
          onClick={async () => {
            await navigator.clipboard.writeText(m.url);
            toast.success('URL copied');
          }}
        >
          <Copy />
        </Button>
        <Button
          size="icon"
          variant="ghost"
          className="size-7 hover:text-destructive"
          aria-label="Delete"
          onClick={() => setDeleting(m)}
        >
          <Trash2 />
        </Button>
      </div>
    </Card>
  );

  return (
    <>
      <PageHeader title="Uploads" />
      <button
        type="button"
        onClick={() => input.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          send(e.dataTransfer.files);
        }}
        className={cn(
          'mb-6 flex w-full items-center justify-center gap-2 rounded-xl border-2 border-dashed p-5 text-sm text-muted-foreground transition-colors hover:border-primary/50 hover:bg-primary/5',
          over && 'border-primary bg-primary/5',
        )}
      >
        {busy ? <Loader2 className="size-5 animate-spin" /> : <UploadCloud className="size-5" />}
        <span>
          <span className="font-medium text-foreground">Click to upload</span> or drop files here
        </span>
      </button>
      <input ref={input} type="file" multiple hidden onChange={(e) => send(e.target.files)} />

      {error ? (
        <PageError error={error} retry={reload} />
      ) : !data ? (
        <PageLoading />
      ) : folders.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted-foreground">Nothing uploaded yet.</p>
      ) : (
        <div className="flex flex-col gap-3">
          {folders.map((f) => (
            <details key={f.key} open className="group/folder rounded-xl border">
              <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 font-medium select-none">
                <FolderClosed className="size-4 text-muted-foreground group-open/folder:hidden" />
                <FolderOpen className="hidden size-4 text-muted-foreground group-open/folder:block" />
                {f.name}
                <span className="text-xs font-normal text-muted-foreground">
                  {f.subs.reduce((n, s) => n + s.files.length, 0)}
                </span>
              </summary>
              <div className="flex flex-col gap-4 border-t p-4">
                {f.subs.map((s) => (
                  <div key={s.name} className="space-y-2">
                    {s.name && (
                      <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                        <FolderClosed className="size-3.5" /> {s.name}
                      </p>
                    )}
                    <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-6">
                      {s.files.map(card)}
                    </div>
                  </div>
                ))}
              </div>
            </details>
          ))}
        </div>
      )}
      <Confirm
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title="Delete this file?"
        description={`Anything still using “${deleting?.name}” will show a broken image.`}
        onConfirm={() => deleting && remove(deleting)}
      />
    </>
  );
}
