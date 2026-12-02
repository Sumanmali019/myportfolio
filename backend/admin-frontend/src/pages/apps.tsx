import { ArrowDown, ArrowUp, Monitor, Smartphone, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Switch } from '@/components/ui/switch';
import { AiTextButton } from '@/components/bullet-ai';
import { CollectionEditor, CollectionList } from '@/components/collection';
import {
  AddButton,
  Field,
  MediaField,
  MediaPicker,
  NumberField,
  TextAreaField,
  TextField,
} from '@/components/fields';
import { PageHeader, SelectField, Section } from '@/components/page';
import type { App, LinkKey, Showcase } from '@/lib/api';
import { CHAPTERS, chapterLabel, formatCount, LINKS } from '@/lib/content';
import type { Draft } from '@/lib/hooks';
import { NameAndId, ProjectsList, Thumb } from './simple-collections';

/** Apps and projects, on one page. */
export function AppsAndProjects() {
  return (
    <>
      <PageHeader title="Apps & projects" />
      <AppsList />
      <ProjectsList />
    </>
  );
}

function AppsList() {
  return (
    <CollectionList<App>
      path="apps"
      title="Apps"
      section
      singular="app"
      empty="No apps yet."
      row={(a) => {
        const links = LINKS.filter((l) => a.links?.[l.key]);
        return {
          lead: <Thumb src={a.showcase?.logo} fallback={Smartphone} />,
          title: a.name,
          sub: `${a.company} · ${chapterLabel(a.scene)}`,
          side: (
            <>
              {a.downloads ? (
                <Badge variant="outline">{formatCount(a.downloads)} downloads</Badge>
              ) : null}
              {a.showcase && (
                <Badge variant="secondary">
                  <Monitor /> screens
                </Badge>
              )}
              {links.length === 0 && (
                <Badge variant="outline" className="border-warning/50 text-warning">
                  no link
                </Badge>
              )}
            </>
          ),
        };
      }}
    />
  );
}

const blankShowcase = (): Showcase => ({
  logo: '',
  about: '',
  stack: [],
  shots: [],
  accent: '#c8674a',
});

export function AppEditor({ id }: { id: string }) {
  return (
    <CollectionEditor<App>
      path="apps"
      plural="Apps & projects"
      singular="app"
      id={id}
      title={(a) => a.name}
      blank={() => ({
        id: '',
        name: '',
        company: '',
        scene: '09-neura-apps',
        summary: '',
        links: {},
        showcase: null,
      })}
      form={(d, isNew) => <AppForm d={d} isNew={isNew} />}
    />
  );
}

function AppForm({ d, isNew }: { d: Draft<App>; isNew: boolean }) {
  const a = d.value;
  return (
    <>
      <Section title="App">
        <NameAndId d={d} isNew={isNew} />
        <TextField d={d} path="company" label="Company" />
        <SelectField
          d={d}
          path="scene"
          label="Chapter"
          options={CHAPTERS.map((c) => ({
            value: c.id,
            label: (
              <span className="flex items-center gap-2">
                {c.label}
                {c.monitor && <Monitor className="size-3.5 text-muted-foreground" />}
              </span>
            ),
          }))}
        />
        <TextField d={d} path="role" label="Your role" optional />
        <TextAreaField
          d={d}
          path="summary"
          label="Summary"
          rows={3}
          action={
            <AiTextButton
              d={d}
              path="summary"
              kind="app-summary"
              context={() => ({
                name: d.value.name,
                company: d.value.company,
                role: d.value.role,
                badge: d.value.badge,
                about: d.value.showcase?.about,
              })}
            />
          }
        />
        <NumberField d={d} path="downloads" label="Downloads" nullable placeholder="Unknown" />
        <TextField d={d} path="badge" label="Badge" optional placeholder="e.g. 10K+ downloads" />
      </Section>

      <LinksSection d={d} />

      <Section
        title="On the monitor"
        action={
          <Switch
            checked={!!a.showcase}
            onCheckedChange={(on) => d.set('showcase', on ? (a.showcase ?? blankShowcase()) : null)}
            aria-label="Show on the desk monitor"
          />
        }
      >
        {a.showcase ? <ShowcaseFields d={d} /> : null}
      </Section>
    </>
  );
}

function LinksSection({ d }: { d: Draft<App> }) {
  const links = d.value.links ?? {};
  const filled = LINKS.filter((l) => links[l.key]);
  const primary = links.primary || filled[0]?.key || '';
  return (
    <Section title="Links">
      {LINKS.map((l) => (
        <TextField
          key={l.key}
          d={d}
          path={`links.${l.key}`}
          type="url"
          label={l.label}
          optional
          placeholder="https://…"
        />
      ))}
      {filled.length > 1 && (
        <Field label="Main link" error={d.error('links.primary')}>
          <RadioGroup
            value={primary}
            onValueChange={(v) => d.set('links.primary', v as LinkKey)}
            className="flex flex-wrap gap-4 pt-1"
          >
            {filled.map((l) => (
              <label key={l.key} className="flex cursor-pointer items-center gap-2 text-sm">
                <RadioGroupItem value={l.key} /> {l.label}
              </label>
            ))}
          </RadioGroup>
        </Field>
      )}
    </Section>
  );
}

function ShowcaseFields({ d }: { d: Draft<App> }) {
  const s = d.value.showcase!;
  const shots = s.shots ?? [];
  const setShots = (v: typeof shots) => d.set('showcase.shots', v);
  const after = s.store ? 'store' : s.site ? 'site' : 'none';

  return (
    <>
      <MediaField d={d} path="showcase.logo" label="Logo" folder="apps" />
      <TextAreaField
        d={d}
        path="showcase.about"
        label="About"
        rows={3}
        action={
          <AiTextButton
            d={d}
            path="showcase.about"
            kind="app-about"
            context={() => ({
              name: d.value.name,
              company: d.value.company,
              role: d.value.role,
              summary: d.value.summary,
            })}
          />
        }
      />

      <Field label="Screens" wide error={d.error('showcase.shots')}>
        <div className="flex flex-col gap-3">
          {shots.map((sh, i) => (
            <div
              key={i}
              className="flex flex-col gap-3 rounded-lg border bg-muted/30 p-3 sm:flex-row sm:items-start"
            >
              <span className="hidden w-5 pt-5 text-center font-mono text-xs text-muted-foreground sm:block">
                {i + 1}
              </span>
              <div className="min-w-0 sm:flex-1">
                <MediaPicker
                  compact
                  folder="apps"
                  value={sh.url}
                  invalid={!!d.error(`showcase.shots.${i}.url`)}
                  onChange={(v) => d.set(`showcase.shots.${i}.url`, v)}
                />
              </div>
              <div className="flex-1 space-y-1.5">
                <Label className="text-xs text-muted-foreground">Description</Label>
                <Input
                  value={sh.caption}
                  placeholder="e.g. Home feed"
                  aria-invalid={!!d.error(`showcase.shots.${i}.caption`)}
                  onChange={(e) => d.set(`showcase.shots.${i}.caption`, e.target.value)}
                />
              </div>
              <div className="flex gap-1 sm:flex-col">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  disabled={i === 0}
                  aria-label="Move up"
                  onClick={() => setShots(swap(shots, i, i - 1))}
                >
                  <ArrowUp />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  disabled={i === shots.length - 1}
                  aria-label="Move down"
                  onClick={() => setShots(swap(shots, i, i + 1))}
                >
                  <ArrowDown />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="text-muted-foreground hover:text-destructive"
                  aria-label="Remove screen"
                  onClick={() => setShots(shots.filter((_, j) => j !== i))}
                >
                  <Trash2 />
                </Button>
              </div>
            </div>
          ))}
          <AddButton onClick={() => setShots([...shots, { url: '', caption: '' }])}>
            Add screen
          </AddButton>
        </div>
      </Field>

      <Field label="Then show" wide>
        <RadioGroup
          value={after}
          className="flex flex-wrap gap-4 pt-1"
          onValueChange={(v) => {
            d.set(
              'showcase.store',
              v === 'store'
                ? (s.store ?? { title: d.value.name, publisher: '', downloads: '' })
                : null,
            );
            d.set(
              'showcase.site',
              v === 'site'
                ? (s.site ?? { url: d.value.links?.web ?? '', title: d.value.name })
                : null,
            );
          }}
        >
          {[
            ['none', 'Nothing'],
            ['store', 'Play Store listing'],
            ['site', 'Website'],
          ].map(([v, l]) => (
            <label key={v} className="flex cursor-pointer items-center gap-2 text-sm">
              <RadioGroupItem value={v!} /> {l}
            </label>
          ))}
        </RadioGroup>
      </Field>

      {s.store && (
        <>
          <TextField d={d} path="showcase.store.title" label="Listing title" />
          <TextField d={d} path="showcase.store.publisher" label="Publisher" />
          <TextField
            d={d}
            path="showcase.store.downloads"
            label="Downloads"
            placeholder="e.g. 10K+"
          />
          <TextField
            d={d}
            path="showcase.store.rating"
            label="Rating"
            optional
            placeholder="e.g. 4.3★"
          />
          <TextField
            d={d}
            path="showcase.store.reviews"
            label="Reviews"
            optional
            placeholder="e.g. 53 reviews"
          />
        </>
      )}
      {s.site && (
        <>
          <TextField d={d} path="showcase.site.url" label="Site address" placeholder="example.com" />
          <TextField d={d} path="showcase.site.title" label="Site title" />
        </>
      )}
    </>
  );
}

function swap<T>(a: T[], i: number, j: number): T[] {
  const n = [...a];
  [n[i], n[j]] = [n[j]!, n[i]!];
  return n;
}
