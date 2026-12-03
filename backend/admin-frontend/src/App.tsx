import { lazy, Suspense, useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Shell } from '@/components/shell';
import { PageHeader, PageLoading } from '@/components/page';
import { Toaster } from '@/components/ui/sonner';
import { TooltipProvider } from '@/components/ui/tooltip';
import { api } from '@/lib/api';
import { hasUnsaved, useRoute } from '@/lib/hooks';
import { AnimationsPage } from '@/pages/animations';
import { FeedbackPage } from '@/pages/feedback';
import { AppEditor, AppsAndProjects } from '@/pages/apps';
import { LoginPage, type Session } from '@/pages/login';
import { ProfilePage } from '@/pages/profile';
import {
  CompaniesList,
  CompanyEditor,
  ProjectEditor,
} from '@/pages/simple-collections';
import { MediaPage, OverviewPage, PublishPage } from '@/pages/site';

// The CV pages carry the rich-text editor and the PDF preview: load them when opened.
const CvPage = lazy(() => import('@/pages/cv').then((m) => ({ default: m.CvPage })));
const TailorPage = lazy(() => import('@/pages/tailor').then((m) => ({ default: m.TailorPage })));
const TailoredPage = lazy(() =>
  import('@/pages/tailored').then((m) => ({ default: m.TailoredPage })),
);

function Page({ route: [key = '', id, sub] }: { route: string[] }) {
  switch (key) {
    case '':
      return <OverviewPage />;
    case 'profile':
      return <ProfilePage />;
    case 'cv':
      if (id === 'tailor') return sub ? <TailoredPage id={sub} /> : <TailorPage />;
      return <CvPage />;
    case 'apps':
      return id ? <AppEditor id={id} /> : <AppsAndProjects />;
    case 'projects':
      return id ? <ProjectEditor id={id} /> : <AppsAndProjects />;
    case 'companies':
      return id ? <CompanyEditor id={id} /> : <CompaniesList />;
    case 'animations':
      return <AnimationsPage />;
    case 'media':
      return <MediaPage />;
    case 'publish':
      return <PublishPage />;
    case 'feedback':
      return <FeedbackPage />;
    default:
      return <PageHeader title="Not found" description="That page doesn’t exist." />;
  }
}

type Auth =
  { state: 'checking' } | { state: 'out'; expired?: boolean } | { state: 'in'; session: Session };

export default function App() {
  const route = useRoute();
  const [auth, setAuth] = useState<Auth>({ state: 'checking' });

  useEffect(() => {
    api<Session>('GET', '/api/v1/auth/me').then(
      (session) => setAuth({ state: 'in', session }),
      () => setAuth({ state: 'out' }),
    );
    // Any 401 from the API (session expired or signed out elsewhere) returns to sign-in.
    const out = () => setAuth((a) => (a.state === 'in' ? { state: 'out', expired: true } : a));
    window.addEventListener('signed-out', out);
    return () => window.removeEventListener('signed-out', out);
  }, []);

  // Leaving a form with unsaved edits asks first.
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const a = (e.target as Element).closest?.('a[href^="#/"]');
      if (a && hasUnsaved() && !confirm('You have unsaved changes. Leave without saving?'))
        e.preventDefault();
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, []);

  // Braces matter: scrollTo returns a Promise in newer browsers, and an effect must not.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [route.join('/')]);

  const signOut = async () => {
    await api('POST', '/api/v1/auth/logout').catch(() => {});
    setAuth({ state: 'out' });
  };

  return (
    <TooltipProvider>
      {auth.state === 'checking' ? (
        <div className="grid min-h-svh place-items-center">
          <Loader2 className="size-6 animate-spin text-muted-foreground" />
        </div>
      ) : auth.state === 'out' ? (
        <LoginPage
          expired={auth.expired}
          onSignedIn={(session) => setAuth({ state: 'in', session })}
        />
      ) : (
        <Shell
          route={route}
          wide={route[0] === 'cv'}
          email={auth.session.email}
          onSignOut={signOut}
        >
          <Suspense fallback={<PageLoading />}>
            <Page key={route.join('/')} route={route} />
          </Suspense>
        </Shell>
      )}
      <Toaster position="bottom-right" richColors closeButton />
    </TooltipProvider>
  );
}
