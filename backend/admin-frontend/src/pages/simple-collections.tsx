import { useState } from 'react';
import { Briefcase, ExternalLink, FolderGit2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { CollectionEditor, CollectionList } from '@/components/collection';
import { AiTextButton } from '@/components/bullet-ai';
import { MediaField, NumberField, TagsField, TextAreaField, TextField } from '@/components/fields';
import type { Surface } from '@/lib/surfaces';
import { Section } from '@/components/page';
import { isImageRef, previewSrc, type Company, type Project } from '@/lib/api';
import type { Draft } from '@/lib/hooks';

export const slug = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);

/**
 * The name field and, for a new item, its ID (filled in from the name until edited by hand).
 * The ID can’t change once created: the site refers to items by it.
 */
export function NameAndId({
  d,
  isNew,
  nameLabel = 'Name',
  namePath = 'name',
  shows,
}: {
  d: Draft<any>;
  isNew: boolean;
  nameLabel?: string;
  namePath?: string;
  shows?: Surface[];
}) {
  const [touched, setTouched] = useState(false);
  return (
    <>
      <TextField
        d={{
          ...d,
          set: (p: string, v: unknown) => {
            d.set(p, v);
            if (isNew && !touched) d.set('id', slug(String(v)));
          },
        }}
        path={namePath}
        label={nameLabel}
        shows={shows}
      />
      {isNew ? (
        <TextField
          d={{
            ...d,
            set: (p: string, v: unknown) => {
              setTouched(true);
              d.set(p, slug(String(v)) || String(v));
            },
          }}
          path="id"
          label="ID"
          hint="Lowercase letters, numbers and dashes. Can’t be changed later."
        />
      ) : (
        <TextField d={d} path="id" label="ID" readOnly hint="Set when it was created." />
      )}
    </>
  );
}

export function Thumb({ src, fallback: Icon }: { src?: string; fallback: typeof Briefcase }) {
  return (
    <span className="grid size-10 shrink-0 place-items-center overflow-hidden rounded-lg border bg-muted/50">
      {src && isImageRef(src) ? (
        <img src={previewSrc(src)} alt="" className="size-full object-contain" />
      ) : (
        <Icon className="size-4 text-muted-foreground" />
      )}
    </span>
  );
}

/* ------------------------------------------------------------------ experience */

const COMPANIES = {
  path: 'companies',
  plural: 'Experience',
  singular: 'job',
};

export function CompaniesList() {
  return (
    <CollectionList<Company>
      path="companies"
      title="Experience"
      description="Your jobs. The first one here is your current employer in search results; the earliest one writes the offer letter in the Graduation chapter."
      singular="job"
      empty="No jobs yet."
      row={(c) => ({
        lead: <Thumb fallback={Briefcase} />,
        title: c.company,
        sub: `${c.role} · ${c.location}`,
        side: <Badge variant="outline">since {c.start}</Badge>,
      })}
    />
  );
}

export function CompanyEditor({ id }: { id: string }) {
  return (
    <CollectionEditor<Company>
      {...COMPANIES}
      id={id}
      title={(c) => c.company}
      blank={() => ({
        id: '',
        company: '',
        role: '',
        start: new Date().getFullYear(),
        location: '',
        period: '',
        apps: [],
        stack: [],
        highlights: [],
      })}
      form={(d, isNew) => (
        <Section title="Job">
          <NameAndId
            d={d}
            isNew={isNew}
            nameLabel="Company"
            namePath="company"
            shows={['google']}
          />
          <TextField
            d={d}
            path="role"
            label="Role"
            shows={['offer']}
            placeholder="e.g. Software Engineer"
            hint="Only your earliest job’s role and location appear (in the offer letter)."
          />
          <TextField
            d={d}
            path="location"
            label="Location"
            shows={['offer']}
            placeholder="e.g. Kolkata"
          />
          <NumberField
            d={d}
            path="start"
            label="Start year"
            hint="Orders your jobs: the earliest is your first offer."
          />
        </Section>
      )}
    />
  );
}

/* ------------------------------------------------------------------ projects */

export function ProjectsList() {
  return (
    <CollectionList<Project>
      path="projects"
      title="Projects"
      description="Sites, repositories and contributions. Each gets a link on the shelf and a line in the CV."
      singular="project"
      empty="No projects yet."
      row={(p) => ({
        lead: <Thumb src={p.logo} fallback={FolderGit2} />,
        title: p.name,
        sub: p.url.replace(/^https?:\/\/(www\.)?/, ''),
        side: p.stack.slice(0, 3).map((s) => (
          <Badge key={s} variant="secondary">
            {s}
          </Badge>
        )),
      })}
    />
  );
}

export function ProjectEditor({ id }: { id: string }) {
  return (
    <CollectionEditor<Project>
      path="projects"
      plural="Projects"
      singular="project"
      id={id}
      title={(p) => p.name}
      blank={() => ({ id: '', name: '', url: '', summary: '', stack: [], logo: '' })}
      form={(d, isNew) => (
        <Section
          title="Project"
          action={
            d.value.url ? (
              <a
                href={d.value.url}
                target="_blank"
                rel="noopener"
                className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
              >
                Open <ExternalLink className="size-3.5" />
              </a>
            ) : undefined
          }
        >
          <NameAndId d={d} isNew={isNew} shows={['liveCards', 'cvMore', 'chapterLink']} />
          <TextField
            d={d}
            path="url"
            type="url"
            label="Link"
            shows={['liveCards', 'cvMore', 'chapterLink']}
            wide
            placeholder="https://…"
          />
          <TextAreaField
            d={d}
            path="summary"
            label="Summary"
            shows={['cvMore']}
            rows={3}
            action={
              <AiTextButton
                d={d}
                path="summary"
                kind="project-summary"
                context={() => ({
                  name: d.value.name,
                  link: d.value.url,
                  stack: (d.value.stack ?? []).join(', '),
                })}
              />
            }
          />
          <TagsField
            d={d}
            path="stack"
            label="Tech stack"
            shows={['liveCards']}
            hint="The first three appear under the name on its card."
            placeholder="Flutter, Firebase…"
          />
          <MediaField
            d={d}
            path="logo"
            label="Logo"
            shows={['liveCards']}
            folder="projects"
            optional
          />
        </Section>
      )}
    />
  );
}
