import { useId } from 'react';
import { ArrowDown, ArrowUp, Monitor, Smartphone, Trash2, TriangleAlert } from 'lucide-react';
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
  ColorField,
  Field,
  MediaField,
  MediaPicker,
  NumberField,
  TagsField,
  TextAreaField,
  TextField,
} from '@/components/fields';
import { SelectField, Section } from '@/components/page';
import type { App, LinkKey, Showcase } from '@/lib/api';
import { CHAPTERS, chapterLabel, formatCount, LINKS } from '@/lib/content';
import type { Draft } from '@/lib/hooks';
import { NameAndId, Thumb } from './simple-collections';

export function AppsList() {
  return (
    <CollectionList<App>
      path="apps"
      title="Apps"
      description="The apps in the journey: their cards on the shelf, their downloads on the odometer and their screens on the desk monitors."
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
      plural="Apps"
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
  const chapter = CHAPTERS.find((c) => c.id === a.scene);
  return (
    <>
      <Section title="App" description="What the app is, and where it sits in the journey.">
        <NameAndId d={d} isNew={isNew} shows={['phones', 'monitor', 'liveCards', 'cvMore']} />
        <TextField d={d} path="company" label="Company" shows={['cvMore']} />
        <SelectField
          d={d}
          path="scene"
          label="Chapter"
          hint="Where it appears in the journey and its downloads join the odometer."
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
        <TextAreaField
          d={d}
          path="summary"
          label="Summary"
          shows={['phones', 'cvMore', 'liveCards']}
          hint="On the “See it live” card, the badge is shown instead when there is one."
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
                stack: d.value.showcase?.stack?.join(', '),
              })}
            />
          }
        />
        <TextField
          d={d}
          path="role"
          label="Your role"
          shows={['phones', 'cvMore']}
          optional
          placeholder="e.g. Lead developer"
        />
      </Section>

      <Section title="Downloads" description="How many people installed it.">
        <NumberField
          d={d}
          path="downloads"
          label="Install count"
          shows={['odometer']}
          nullable
          placeholder="Unknown"
          hint="Added to the counter in the app’s chapter. Leave empty if you don’t know it."
        />
        <TextField
          d={d}
          path="badge"
          label="Badge"
          shows={['phones', 'liveCards', 'cvMore']}
          optional
          placeholder="e.g. 10K+ downloads"
        />
      </Section>

      <LinksSection d={d} />

      <Section
        title="Desk monitor"
        description="Plays the app’s screens on the monitor in its chapter, then shows it going live."
        shows={['monitor']}
        action={
          <Switch
            checked={!!a.showcase}
            onCheckedChange={(on) => d.set('showcase', on ? (a.showcase ?? blankShowcase()) : null)}
            aria-label="Show on the desk monitor"
          />
        }
      >
        {a.showcase ? (
          <ShowcaseFields d={d} hasMonitor={!!chapter?.monitor} />
        ) : (
          <p className="text-sm text-muted-foreground sm:col-span-2">
            Off: the app only appears on the shelf.
          </p>
        )}
      </Section>
    </>
  );
}

function LinksSection({ d }: { d: Draft<App> }) {
  const links = d.value.links ?? {};
  const filled = LINKS.filter((l) => links[l.key]);
  const primary = links.primary || filled[0]?.key || '';
  return (
    <Section
      title="Links"
      description="Where people can get the app. The main link is the button on its card; the others are listed under it."
      shows={['liveCards']}
    >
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
      {filled.length === 0 && (
        <p className="flex items-center gap-2 text-sm text-warning sm:col-span-2">
          <TriangleAlert className="size-4" /> Without a link the shelf falls back to a Google Play
          search.
        </p>
      )}
    </Section>
  );
}

function ShowcaseFields({ d, hasMonitor }: { d: Draft<App>; hasMonitor: boolean }) {
  const s = d.value.showcase!;
  const shots = s.shots ?? [];
  const setShots = (v: typeof shots) => d.set('showcase.shots', v);
  const after = s.store ? 'store' : s.site ? 'site' : 'none';
  const personalId = useId();

  return (
    <>
      {!hasMonitor && (
        <p className="flex items-start gap-2 rounded-md border border-warning/40 bg-warning/10 p-3 text-sm sm:col-span-2">
          <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning" />
          This app’s chapter has no desk monitor, so these screens won’t play. Pick a chapter marked
          with a monitor icon.
        </p>
      )}
      <MediaField d={d} path="showcase.logo" label="Logo" folder="apps" />
      <ColorField
        d={d}
        path="showcase.accent"
        label="Accent colour"
        hint="Tints the monitor while the app plays."
      />
      <TextAreaField
        d={d}
        path="showcase.about"
        label="About"
        rows={3}
        hint="Shown beside the screens."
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
              stack: d.value.showcase?.stack?.join(', '),
            })}
          />
        }
      />
      <TagsField d={d} path="showcase.stack" label="Tech stack" />

      <Field
        label="Screenshots"
        wide
        error={d.error('showcase.shots')}
        hint="Played in this order, one at a time, each with its caption."
      >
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
                <Label className="text-xs text-muted-foreground">Caption</Label>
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
                  aria-label="Remove screenshot"
                  onClick={() => setShots(shots.filter((_, j) => j !== i))}
                >
                  <Trash2 />
                </Button>
              </div>
            </div>
          ))}
          <AddButton onClick={() => setShots([...shots, { url: '', caption: '' }])}>
            Add screenshot
          </AddButton>
        </div>
      </Field>

      <NumberField
        d={d}
        path="showcase.shotSeconds"
        label="Seconds per screen"
        nullable
        step={0.1}
        placeholder="Default"
        optional
      />
      <NumberField
        d={d}
        path="showcase.liveSeconds"
        label="Seconds on the live page"
        nullable
        step={0.1}
        placeholder="Default"
        optional
      />
      <label
        htmlFor={personalId}
        className="flex cursor-pointer items-center justify-between gap-4 rounded-lg border p-3 sm:col-span-2"
      >
        <span>
          <span className="block text-sm font-medium">Personal project</span>
          <span className="block text-xs text-muted-foreground">
            Marks it as your own work rather than an employer’s.
          </span>
        </span>
        <Switch
          id={personalId}
          checked={!!s.personal}
          onCheckedChange={(v) => d.set('showcase.personal', v || undefined)}
        />
      </label>

      <Field label="After the screens, show" wide>
        <RadioGroup
          value={after}
          className="grid gap-2 sm:grid-cols-3"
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
            ['none', 'Nothing', 'Just the screens'],
            ['store', 'Play Store listing', 'For a mobile app'],
            ['site', 'Live website', 'For a web app'],
          ].map(([v, l, h]) => (
            <label
              key={v}
              className="flex cursor-pointer items-start gap-3 rounded-lg border p-3 has-[[data-state=checked]]:border-primary has-[[data-state=checked]]:bg-primary/5"
            >
              <RadioGroupItem value={v!} className="mt-0.5" />
              <span>
                <span className="block text-sm font-medium">{l}</span>
                <span className="block text-xs text-muted-foreground">{h}</span>
              </span>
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
            label="Downloads text"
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
          <TextField
            d={d}
            path="showcase.site.url"
            type="url"
            label="Site URL"
            placeholder="https://…"
          />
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
