import { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  CircleAlert,
  Clapperboard,
  Copy,
  Download,
  FileText,
  FolderGit2,
  Loader2,
  Smartphone,
  Trash2,
  TriangleAlert,
  UploadCloud,
} from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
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
  type Media,
  type Project,
  type PublishRecord,
} from '@/lib/api';
import { formatCount } from '@/lib/content';
import { useLoad } from '@/lib/hooks';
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
    ]),
  );
  useOnPublish(reload);
  if (error) return <PageError error={error} retry={reload} />;
  if (!data) return <PageLoading />;
  const [apps, projects, animations, publishes] = data;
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
    </>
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

export function MediaPage() {
  const { data, error, reload } = useLoad(() => getList<Media>('media'));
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

  const items = [...(data ?? [])].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return (
    <>
      <PageHeader
        title="Uploads"
        description="Every file you’ve uploaded. You can also upload straight from any image field; the same file uploaded twice is stored once."
      />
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
          'mb-6 flex w-full flex-col items-center gap-2 rounded-xl border-2 border-dashed p-8 text-sm text-muted-foreground transition-colors hover:border-primary/50 hover:bg-primary/5',
          over && 'border-primary bg-primary/5',
        )}
      >
        {busy ? <Loader2 className="size-6 animate-spin" /> : <UploadCloud className="size-6" />}
        <span>
          <span className="font-medium text-foreground">Click to upload</span> or drop files here
        </span>
        <span className="text-xs">PNG, JPG, WebP, SVG, GIF, PDF or Lottie JSON · up to 15 MB</span>
      </button>
      <input ref={input} type="file" multiple hidden onChange={(e) => send(e.target.files)} />

      {error ? (
        <PageError error={error} retry={reload} />
      ) : !data ? (
        <PageLoading />
      ) : items.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted-foreground">Nothing uploaded yet.</p>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {items.map((m) => (
            <Card key={m.id} className="group gap-0 overflow-hidden py-0">
              <div className="grid aspect-square place-items-center bg-muted/40">
                {m.contentType.startsWith('image/') ? (
                  <img src={m.url} alt="" loading="lazy" className="size-full object-contain p-2" />
                ) : (
                  <FileText className="size-8 text-muted-foreground" />
                )}
              </div>
              <div className="space-y-2 p-3">
                <p className="truncate text-sm font-medium" title={m.name}>
                  {m.name}
                </p>
                <div className="flex items-center justify-between">
                  <Badge variant="outline" className="font-mono text-[10px]">
                    {(m.size / 1024).toFixed(0)} KB
                  </Badge>
                  <div className="flex">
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
                </div>
              </div>
            </Card>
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
