import { useState, type ReactNode } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  ChevronRight,
  MoreHorizontal,
  Plus,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { api, errorMessage, getList, tidy } from '@/lib/api';
import { navigate, useDraft, useLoad, type Draft } from '@/lib/hooks';
import { Confirm, DraftForm, PageError, PageHeader, PageLoading } from './page';

interface Item {
  id: string;
}

/* ------------------------------------------------------------------ list */

export function CollectionList<T extends Item>({
  path,
  title,
  description,
  singular,
  row,
  empty,
  section,
}: {
  path: string;
  title: string;
  description?: string;
  /** One of several lists on a page: a small heading instead of the page's title. */
  section?: boolean;
  singular: string;
  /** What each row shows: a leading visual, its title, a line under it, badges on the right. */
  row: (it: T) => { lead?: ReactNode; title: ReactNode; sub?: ReactNode; side?: ReactNode };
  empty: string;
}) {
  const { data, error, reload, setData } = useLoad(() => getList<T>(path), [path]);
  const [deleting, setDeleting] = useState<T | null>(null);

  const move = async (i: number, by: number) => {
    if (!data) return;
    const next = [...data];
    [next[i], next[i + by]] = [next[i + by]!, next[i]!];
    setData(next);
    try {
      await api('PUT', `${path}/order`, { ids: next.map((x) => x.id) });
    } catch (e) {
      toast.error(errorMessage(e));
      reload();
    }
  };
  const remove = async (it: T) => {
    try {
      await api('DELETE', `${path}/${encodeURIComponent(it.id)}`);
      toast.success(`Deleted ${it.id}`);
      reload();
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  const newButton = (
    <Button asChild size={section ? 'sm' : 'default'}>
      <a href={`#/${path}/new`}>
        <Plus /> New {singular}
      </a>
    </Button>
  );
  const header = section ? (
    <div className="mt-8 mb-3 flex items-center justify-between gap-4 first:mt-0">
      <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
      {newButton}
    </div>
  ) : (
    <PageHeader
      title={title}
      description={description}
      actions={newButton}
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
      {data.length === 0 ? (
        <Card className="items-center py-16 text-center text-sm text-muted-foreground">
          {empty}
        </Card>
      ) : (
        <Card className="gap-0 divide-y overflow-hidden py-0">
          {data.map((it, i) => {
            const r = row(it);
            return (
              <div
                key={it.id}
                className="group flex items-center gap-3 px-4 py-3 transition-colors hover:bg-muted/40"
              >
                <a
                  href={`#/${path}/${encodeURIComponent(it.id)}`}
                  className="flex min-w-0 flex-1 items-center gap-3"
                >
                  {r.lead}
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{r.title}</p>
                    {r.sub && <p className="truncate text-sm text-muted-foreground">{r.sub}</p>}
                  </div>
                  {r.side && (
                    <div className="hidden shrink-0 flex-wrap justify-end gap-1.5 sm:flex">
                      {r.side}
                    </div>
                  )}
                </a>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="icon" aria-label={`Actions for ${it.id}`}>
                      <MoreHorizontal />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem disabled={i === 0} onSelect={() => move(i, -1)}>
                      <ArrowUp /> Move up
                    </DropdownMenuItem>
                    <DropdownMenuItem disabled={i === data.length - 1} onSelect={() => move(i, 1)}>
                      <ArrowDown /> Move down
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem variant="destructive" onSelect={() => setDeleting(it)}>
                      <Trash2 /> Delete
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
                <ChevronRight className="hidden size-4 text-muted-foreground/60 sm:block" />
              </div>
            );
          })}
        </Card>
      )}
      <p className="mt-3 text-xs text-muted-foreground">The order here is the order on the site.</p>
      <Confirm
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={`Delete this ${singular}?`}
        description={`“${deleting?.id}” is removed from the site at the next publish. This can’t be undone.`}
        onConfirm={() => deleting && remove(deleting)}
      />
    </>
  );
}

/* ------------------------------------------------------------------ editor */

export function CollectionEditor<T extends Item>({
  path,
  id,
  plural,
  singular,
  blank,
  title,
  form,
}: {
  path: string;
  id: string;
  plural: string;
  singular: string;
  blank: () => T;
  title: (v: T) => string;
  form: (d: Draft<T>, isNew: boolean) => ReactNode;
}) {
  const isNew = id === 'new';
  const { data, error, reload } = useLoad(
    () => (isNew ? Promise.resolve(blank()) : api<T>('GET', `${path}/${encodeURIComponent(id)}`)),
    [path, id],
  );
  if (error) return <PageError error={error} retry={reload} />;
  if (!data) return <PageLoading />;
  return (
    <Editor
      key={`${path}/${id}`}
      {...{ path, id, isNew, plural, singular, title, form }}
      initial={data}
    />
  );
}

function Editor<T extends Item>({
  path,
  isNew,
  plural,
  singular,
  initial,
  title,
  form,
}: {
  path: string;
  id: string;
  isNew: boolean;
  plural: string;
  singular: string;
  initial: T;
  title: (v: T) => string;
  form: (d: Draft<T>, isNew: boolean) => ReactNode;
}) {
  const d = useDraft<T>(initial);
  const save = async (v: T) => {
    const body = tidy(v);
    if (isNew) {
      const saved = await api<T>('POST', path, body);
      navigate(`${path}/${encodeURIComponent(saved.id)}`);
      return saved;
    }
    return api<T>('PUT', `${path}/${encodeURIComponent(v.id)}`, body);
  };
  return (
    <>
      <PageHeader
        back={
          <a
            href={`#/${path}`}
            className="mb-2 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="size-4" /> {plural}
          </a>
        }
        title={isNew ? `New ${singular}` : title(d.value) || initial.id}
      />
      <DraftForm
        d={d}
        save={save}
        saveLabel={isNew ? `Create ${singular}` : 'Save changes'}
        alwaysShowBar={isNew}
      >
        {form(d, isNew)}
      </DraftForm>
    </>
  );
}
