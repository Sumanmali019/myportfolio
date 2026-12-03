import { useEffect, useState, type ReactNode } from 'react';
import {
  Briefcase,
  CheckCircle2,
  Clapperboard,
  Download,
  FileText,
  Globe,
  LogOut,
  Wand2,
  Images,
  LayoutDashboard,
  Loader2,
  Menu,
  MessageSquareHeart,
  Moon,
  Rocket,
  Smartphone,
  Sun,
  UserRound,
  type LucideIcon,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { api, errorMessage, type PublishRecord, type Resume, type ResumeState } from '@/lib/api';
import { cvChanged, publishFromEditor } from '@/lib/cv-bus';
import { useNewFeedback } from '@/lib/feedback';
import { cn } from '@/lib/utils';
import { Confirm } from './page';

interface NavItem {
  key: string;
  label: string;
  icon: LucideIcon;
}

const CONTENT: NavItem[] = [
  { key: 'profile', label: 'Profile', icon: UserRound },
  { key: 'apps', label: 'Apps & projects', icon: Smartphone },
  { key: 'companies', label: 'Experience', icon: Briefcase },
  { key: 'animations', label: 'Animations', icon: Clapperboard },
];
const SITE: NavItem[] = [
  { key: 'media', label: 'Uploads', icon: Images },
  { key: 'publish', label: 'Publish history', icon: Rocket },
  { key: 'feedback', label: 'Feedback', icon: MessageSquareHeart },
];

export type Workspace = 'site' | 'cv';
export const workspaceOf = (route: string[]): Workspace => (route[0] === 'cv' ? 'cv' : 'site');

/** Website | CV: two separate workspaces, each with its own menu and publish button. */
function WorkspaceSwitch({ ws, onNavigate }: { ws: Workspace; onNavigate?: () => void }) {
  const tab = (to: Workspace, href: string, label: string, Icon: LucideIcon) => (
    <a
      href={href}
      onClick={onNavigate}
      aria-current={ws === to ? 'page' : undefined}
      className={cn(
        'flex flex-1 items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground',
        ws === to && 'bg-background text-foreground shadow-xs ring-1 ring-border',
      )}
    >
      <Icon className="size-4" /> {label}
    </a>
  );
  return (
    <div className="flex gap-1 rounded-lg bg-muted p-1" role="tablist" aria-label="Workspace">
      {tab('site', '#/', 'Website', Globe)}
      {tab('cv', '#/cv', 'CV', FileText)}
    </div>
  );
}

function CvNav({ route, onNavigate }: { route: string[]; onNavigate?: () => void }) {
  const items = [
    { href: '#/cv', label: 'Edit CV', icon: FileText, on: route.length === 1 },
    { href: '#/cv/tailor', label: 'Tailor to a job', icon: Wand2, on: route[1] === 'tailor' },
  ];
  return (
    <nav className="flex flex-col gap-1" aria-label="CV">
      {items.map(({ href, label, icon: Icon, on }) => (
        <a
          key={href}
          href={href}
          onClick={onNavigate}
          aria-current={on ? 'page' : undefined}
          className={cn(
            'flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground',
            on && 'bg-background text-foreground shadow-xs ring-1 ring-border',
          )}
        >
          <Icon className="size-4" />
          {label}
        </a>
      ))}
      <p className="mt-4 px-3 text-xs leading-relaxed text-muted-foreground">
        Edit and preview your CV, tailor it to a job, then publish it to update the CV on your site
        and its “Download CV” file.
      </p>
    </nav>
  );
}

function NavLinks({
  current,
  onNavigate,
  badges = {},
}: {
  current: string;
  onNavigate?: () => void;
  /** A count shown beside an item (new feedback). */
  badges?: Record<string, number>;
}) {
  const link = ({ key, label, icon: Icon }: NavItem) => (
    <a
      key={key}
      href={`#/${key}`}
      onClick={onNavigate}
      aria-current={current === key ? 'page' : undefined}
      className={cn(
        'flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground',
        current === key && 'bg-background text-foreground shadow-xs ring-1 ring-border',
      )}
    >
      <Icon className="size-4" />
      {label}
      {badges[key] ? (
        <span
          className="ml-auto rounded-full bg-primary px-1.5 py-0.5 text-[0.7rem] leading-none font-semibold text-primary-foreground tabular-nums"
          aria-label={`${badges[key]} new`}
        >
          {badges[key]}
        </span>
      ) : null}
    </a>
  );
  return (
    <nav className="flex flex-col gap-1" aria-label="Sections">
      {link({ key: '', label: 'Overview', icon: LayoutDashboard })}
      <p className="mt-4 mb-1 px-3 text-xs font-medium tracking-wide text-muted-foreground/80 uppercase">
        Content
      </p>
      {CONTENT.map(link)}
      <p className="mt-4 mb-1 px-3 text-xs font-medium tracking-wide text-muted-foreground/80 uppercase">
        Site
      </p>
      {SITE.map(link)}
    </nav>
  );
}

function Brand({ ws }: { ws: Workspace }) {
  return (
    <div className="flex items-center gap-3 px-1">
      <span className="grid size-9 place-items-center rounded-lg bg-primary font-mono text-base font-bold text-primary-foreground">
        S
      </span>
      <div className="leading-tight">
        <p className="font-semibold">Portfolio</p>
        <p className="text-xs text-muted-foreground">
          {ws === 'cv' ? 'CV builder' : 'Website admin'}
        </p>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ theme */

type Theme = 'light' | 'dark';
const stored = (): Theme | null => {
  try {
    return (localStorage.getItem('admin-theme') as Theme) || null;
  } catch {
    return null;
  }
};

function useTheme() {
  const system = () => (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  const [theme, setTheme] = useState<Theme>(() => stored() ?? system());
  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);
  const toggle = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    try {
      localStorage.setItem('admin-theme', next);
    } catch {
      /* private mode */
    }
  };
  return { theme, toggle };
}

/* ------------------------------------------------------------------ publish */

export function usePublish() {
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try {
      const r = await api<PublishRecord>('POST', 'publish');
      if (r.status === 'triggered')
        toast.success('Site rebuild started', {
          description: 'Your changes will be live in about 1–2 minutes.',
        });
      else toast.warning('Not published', { description: r.message });
      window.dispatchEvent(new Event('published'));
    } catch (e) {
      toast.error('Publish failed', { description: errorMessage(e) });
    } finally {
      setBusy(false);
    }
  };
  return { busy, run };
}

export function PublishButton({
  className,
  size,
}: {
  className?: string;
  size?: 'sm' | 'default';
}) {
  const { busy, run } = usePublish();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button className={className} size={size} disabled={busy} onClick={() => setOpen(true)}>
        {busy ? <Loader2 className="animate-spin" /> : <Rocket />}
        Publish site
      </Button>
      <Confirm
        open={open}
        onOpenChange={setOpen}
        title="Publish your changes?"
        description="The live site rebuilds from everything you’ve saved here. It takes about 1–2 minutes, and a build fails safely if any content is invalid."
        action="Publish"
        destructive={false}
        onConfirm={run}
      />
    </>
  );
}

/* ------------------------------------------------------------------ CV status & publish */

function useCvState() {
  const [st, setSt] = useState<ResumeState | null>(null);
  useEffect(() => {
    const load = () => api<ResumeState>('GET', 'resume').then(setSt, () => {});
    load();
    window.addEventListener('cv-changed', load);
    return () => window.removeEventListener('cv-changed', load);
  }, []);
  return st;
}

/** Publish CV: through the open editor (it saves its edits first), else the saved draft. */
export function PublishCvButton({
  className,
  size,
}: {
  className?: string;
  size?: 'sm' | 'default';
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try {
      const r = await api<{ resume: Resume; publish: PublishRecord | null }>(
        'POST',
        'resume/publish',
      );
      if (r.publish?.status === 'triggered')
        toast.success('CV published', { description: 'The site is rebuilding with your new CV.' });
      else
        toast.warning('CV published, site not rebuilt', {
          description: r.publish?.message ?? 'The site picks it up on its next build.',
        });
      cvChanged();
    } catch (e) {
      toast.error('Publish failed', { description: errorMessage(e) });
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <Button
        className={className}
        size={size}
        disabled={busy}
        onClick={() => publishFromEditor() || setOpen(true)}
      >
        {busy ? <Loader2 className="animate-spin" /> : <Rocket />}
        Publish CV
      </Button>
      <Confirm
        open={open}
        onOpenChange={setOpen}
        title="Publish your saved CV?"
        description="Your saved CV replaces the one on your site and its “Download CV” PDF."
        action="Publish CV"
        destructive={false}
        onConfirm={run}
      />
    </>
  );
}

function CvFooter() {
  const st = useCvState();
  const live = st?.publishedAt;
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2 text-xs">
        {!st ? (
          <span className="text-muted-foreground">Checking…</span>
        ) : st.unpublished ? (
          <span className="text-warning">● Saved changes not published yet</span>
        ) : (
          <span className="flex items-center gap-1 text-success">
            <CheckCircle2 className="size-3.5" /> Live CV is up to date
          </span>
        )}
      </div>
      <PublishCvButton className="w-full" />
      <Button variant="outline" className="w-full" asChild disabled={!live}>
        <a
          href="/api/v1/resume.pdf"
          download={`${(st?.draft.name || 'CV').replace(/\s+/g, '_')}_CV.pdf`}
          aria-disabled={!live}
        >
          <Download /> Download live CV
        </a>
      </Button>
      {live && (
        <p className="text-center text-[11px] text-muted-foreground">
          Live since{' '}
          {new Date(live).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}
        </p>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ shell */

export function Shell({
  route,
  wide,
  email,
  onSignOut,
  children,
}: {
  route: string[];
  wide?: boolean;
  email: string;
  onSignOut: () => void;
  children: ReactNode;
}) {
  const { theme, toggle } = useTheme();
  const [open, setOpen] = useState(false);
  // Projects live on the Apps & projects page.
  const current = route[0] === 'projects' ? 'apps' : (route[0] ?? '');
  const ws = workspaceOf(route);
  const newFeedback = useNewFeedback();
  const nav = (close?: () => void) =>
    ws === 'cv' ? (
      <CvNav route={route} onNavigate={close} />
    ) : (
      <NavLinks current={current} onNavigate={close} badges={{ feedback: newFeedback }} />
    );
  const themeButton = (
    <Button variant="ghost" size="icon" onClick={toggle} aria-label="Toggle dark mode">
      {theme === 'dark' ? <Sun /> : <Moon />}
    </Button>
  );

  return (
    <div className="min-h-svh">
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-64 flex-col gap-6 border-r bg-sidebar p-4 md:flex">
        <Brand ws={ws} />
        <WorkspaceSwitch ws={ws} />
        <div className="-mt-2 flex-1 overflow-y-auto">{nav()}</div>
        <div className="space-y-3">
          <Separator />
          {ws === 'cv' ? <CvFooter /> : <PublishButton className="w-full" />}
          <div className="flex items-center gap-1">
            <p className="min-w-0 flex-1 truncate text-xs text-muted-foreground" title={email}>
              {email}
            </p>
            {themeButton}
            <Button
              variant="ghost"
              size="icon"
              onClick={onSignOut}
              aria-label="Sign out"
              title="Sign out"
            >
              <LogOut />
            </Button>
          </div>
        </div>
      </aside>

      <header className="sticky top-0 z-30 flex items-center justify-between gap-2 border-b bg-background/90 px-4 py-2.5 backdrop-blur md:hidden">
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetTrigger asChild>
            <Button variant="ghost" size="icon" aria-label="Open menu">
              <Menu />
            </Button>
          </SheetTrigger>
          <SheetContent side="left" className="w-72 gap-6 bg-sidebar p-4">
            <SheetTitle className="sr-only">Menu</SheetTitle>
            <Brand ws={ws} />
            <WorkspaceSwitch ws={ws} onNavigate={() => setOpen(false)} />
            {nav(() => setOpen(false))}
            {ws === 'cv' && <CvFooter />}
            <div className="mt-auto flex items-center gap-2 border-t pt-3">
              <p className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{email}</p>
              <Button variant="ghost" size="sm" onClick={onSignOut}>
                <LogOut /> Sign out
              </Button>
            </div>
          </SheetContent>
        </Sheet>
        <p className="font-semibold">{ws === 'cv' ? 'CV builder' : 'Website'}</p>
        <div className="flex items-center gap-1">
          {themeButton}
          {ws === 'cv' ? <PublishCvButton size="sm" /> : <PublishButton size="sm" />}
        </div>
      </header>

      <main className="md:pl-64" tabIndex={-1}>
        <div className={cn('mx-auto px-4 py-8 sm:px-8', wide ? 'max-w-[1500px]' : 'max-w-4xl')}>
          {children}
        </div>
      </main>
    </div>
  );
}
