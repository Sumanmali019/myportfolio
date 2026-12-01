import { useEffect, useRef, useState } from 'react';
import { Clapperboard, Loader2, Play, RotateCcw, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Confirm, PageError, PageHeader, PageLoading } from '@/components/page';
import { api, errorMessage, getList, type Animation } from '@/lib/api';
import { chapterLabel } from '@/lib/content';
import { useLoad } from '@/lib/hooks';

const seconds = (a: Animation) =>
  a.info ? Math.round(((a.info.op - a.info.ip) / a.info.fr) * 10) / 10 : null;

/**
 * Only the slots a scene plays are listed: replacing one of those changes the site (the build
 * writes it over src/assets/lottie/<slot>.json). Slots no scene plays would change nothing.
 */
export function AnimationsPage() {
  const { data, error, reload } = useLoad(() => getList<Animation>('animations'));
  const [preview, setPreview] = useState<Animation | null>(null);
  const [resetting, setResetting] = useState<Animation | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const replace = async (a: Animation, file?: File) => {
    if (!file) return;
    setBusy(a.id);
    const fd = new FormData();
    fd.append('file', file);
    try {
      await api('POST', `animations/${encodeURIComponent(a.id)}/file`, fd);
      toast.success(`Replaced “${a.name}”`, { description: 'Publish to see it in the scene.' });
      reload();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(null);
    }
  };
  const reset = async (a: Animation) => {
    try {
      await api('DELETE', `animations/${encodeURIComponent(a.id)}/file`);
      toast.success(`“${a.name}” is back to the original`);
      reload();
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  const header = (
    <PageHeader
      title="Animations"
      description="The Lottie animations the scenes play. Upload a .json to replace one. Keep its layer names and timing: the scene’s sounds and code follow them."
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
  const slots = data.filter((a) => a.wired);

  return (
    <>
      {header}
      <div className="grid gap-4 sm:grid-cols-2">
        {slots.map((a) => (
          <Card key={a.id} className="gap-4">
            <CardContent className="flex flex-1 flex-col gap-4">
              <div className="flex items-start gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
                  <Clapperboard className="size-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{a.name}</p>
                  <p className="text-sm text-muted-foreground">{chapterLabel(a.scene)}</p>
                </div>
                {a.file ? <Badge>Replaced</Badge> : <Badge variant="outline">Original</Badge>}
              </div>
              {a.description && <p className="text-sm text-muted-foreground">{a.description}</p>}
              {a.file && a.info && (
                <p className="font-mono text-xs text-muted-foreground">
                  {seconds(a)}s · {a.info.w}×{a.info.h} · {a.info.fr} fps · {a.info.layers} layers
                </p>
              )}
              <div className="mt-auto flex flex-wrap gap-2">
                <Button size="sm" variant="secondary" onClick={() => setPreview(a)}>
                  <Play /> Preview
                </Button>
                <Button size="sm" variant="outline" asChild disabled={busy === a.id}>
                  <label className="cursor-pointer">
                    {busy === a.id ? <Loader2 className="animate-spin" /> : <Upload />}
                    {a.file ? 'Replace again' : 'Replace'}
                    <input
                      type="file"
                      hidden
                      accept="application/json,.json"
                      onChange={(e) => replace(a, e.target.files?.[0])}
                    />
                  </label>
                </Button>
                {a.file && (
                  <Button size="sm" variant="ghost" onClick={() => setResetting(a)}>
                    <RotateCcw /> Use original
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      <Dialog open={!!preview} onOpenChange={(o) => !o && setPreview(null)}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{preview?.name}</DialogTitle>
            <DialogDescription>
              {preview?.file
                ? 'Your uploaded animation'
                : 'The original animation bundled with the site'}
            </DialogDescription>
          </DialogHeader>
          {preview && (
            <LottiePlayer src={preview.file || `/site-assets/lottie/${preview.id}.json`} />
          )}
        </DialogContent>
      </Dialog>
      <Confirm
        open={!!resetting}
        onOpenChange={(o) => !o && setResetting(null)}
        title="Go back to the original?"
        description={`“${resetting?.name}” will play the animation bundled with the site again after the next publish.`}
        action="Use original"
        destructive={false}
        onConfirm={() => resetting && reset(resetting)}
      />
    </>
  );
}

function LottiePlayer({ src }: { src: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  useEffect(() => {
    let anim: { destroy(): void } | undefined;
    let live = true;
    (async () => {
      try {
        const [{ default: lottie }, res] = await Promise.all([
          import('lottie-web/build/player/lottie_light'),
          fetch(src),
        ]);
        if (!res.ok) throw new Error(String(res.status));
        const animationData = await res.json();
        if (!live || !box.current) return;
        anim = lottie.loadAnimation({
          container: box.current,
          animationData,
          loop: true,
          autoplay: true,
          renderer: 'svg',
        });
        setState('ready');
      } catch {
        if (live) setState('failed');
      }
    })();
    return () => {
      live = false;
      anim?.destroy();
    };
  }, [src]);
  return (
    <div className="relative grid aspect-video place-items-center overflow-hidden rounded-lg border bg-muted/40">
      <div ref={box} className="absolute inset-0" />
      {state === 'loading' && <Loader2 className="size-6 animate-spin text-muted-foreground" />}
      {state === 'failed' && (
        <p className="px-6 text-center text-sm text-muted-foreground">
          Preview isn’t available here (the site’s files aren’t mounted on this server).
        </p>
      )}
    </div>
  );
}
