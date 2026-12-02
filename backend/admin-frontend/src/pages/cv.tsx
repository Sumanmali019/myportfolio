import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  Eye,
  PenLine,
  ArrowUp,
  Briefcase,
  ListOrdered,
  PanelsTopLeft,
  CheckCircle2,
  Download,
  FolderGit2,
  GraduationCap,
  Layers,
  Loader2,
  Rocket,
  Save,
  Sparkles,
  Trophy,
  UserRound,
  Wand2,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { AiTextButton } from '@/components/bullet-ai';
import { BulletsField, ItemList, PdfPreview, RichField, swap } from '@/components/cv-parts';
import { ShownOn } from '@/lib/surfaces';
import { TagsField, TextAreaField, TextField } from '@/components/fields';
import { Confirm, PageError, PageHeader, PageLoading } from '@/components/page';
import {
  api,
  ApiError,
  errorMessage,
  pdfName,
  resumePDF,
  saveBlob,
  type PublishRecord,
  type Resume,
  type ResumeState,
} from '@/lib/api';
import { cvChanged, registerEditor } from '@/lib/cv-bus';
import { useDraft, useLoad, type Draft } from '@/lib/hooks';
import { cn } from '@/lib/utils';

const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });

const normalise = (r: Resume): Resume => ({
  ...r,
  links: r.links ?? [],
  skills: r.skills ?? [],
  experience: (r.experience ?? []).map((e) => ({ ...e, points: e.points ?? [] })),
  projects: (r.projects ?? []).map((p) => ({ ...p, points: p.points ?? [] })),
  education: r.education ?? [],
  achievements: r.achievements ?? [],
  sections: (r.sections ?? []).map((s) => ({ ...s, points: s.points ?? [] })),
  order: sectionOrder(r),
});

const STANDARD = ['summary', 'skills', 'experience', 'projects', 'education', 'achievements'];
const LABEL: Record<string, string> = {
  summary: 'Summary',
  skills: 'Skills',
  experience: 'Work experience',
  projects: 'Projects',
  education: 'Education',
  achievements: 'Achievements',
};

/** Every section key in display order (as the server's Resume.SectionOrder). */
export function sectionOrder(r: Resume): string[] {
  const all = [...STANDARD, ...(r.sections ?? []).map((_, i) => `custom:${i}`)];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const k of [...(r.order ?? []), ...all]) {
    if (all.includes(k) && !seen.has(k)) {
      seen.add(k);
      out.push(k);
    }
  }
  return out;
}

export function CvPage() {
  const { data, error, reload } = useLoad(() => api<ResumeState>('GET', 'resume'));
  if (error) return <PageError error={error} retry={reload} />;
  if (!data) return <PageLoading />;
  return <CvEditor initial={data} />;
}

function CvEditor({ initial }: { initial: ResumeState }) {
  const d = useDraft<Resume>(normalise(initial.draft));
  const [state, setState] = useState(initial);
  const [busy, setBusy] = useState<'save' | 'publish' | 'pdf' | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [view, setView] = useState<'edit' | 'preview'>('edit');
  // The sidebar's "Publish CV" goes through this editor, so unsaved edits are saved first.
  const openConfirm = useRef(() => setConfirm(true));
  useEffect(() => {
    registerEditor({ publish: () => openConfirm.current() });
    return () => registerEditor(null);
  }, []);

  const save = async (quiet = false) => {
    setBusy('save');
    try {
      const st = await api<ResumeState>('PUT', 'resume', d.value);
      setState(st);
      d.commit(normalise(st.draft));
      cvChanged();
      if (!quiet)
        toast.success('CV saved', {
          description: st.unpublished ? 'Publish it to update the site.' : undefined,
        });
      return true;
    } catch (e) {
      d.fail(e);
      toast.error(
        e instanceof ApiError && e.status === 422 ? 'Some fields need fixing' : errorMessage(e),
      );
      return false;
    } finally {
      setBusy(null);
    }
  };

  const publish = async () => {
    if (d.dirty && !(await save(true))) return;
    setBusy('publish');
    try {
      const r = await api<{ resume: Resume; publish: PublishRecord | null }>(
        'POST',
        'resume/publish',
      );
      setState((s) => ({
        ...s,
        unpublished: false,
        publishedAt: r.resume.publishedAt ?? new Date().toISOString(),
      }));
      cvChanged();
      if (r.publish?.status === 'triggered')
        toast.success('CV published', {
          description: 'The site is rebuilding with your new CV (about 1–2 minutes).',
        });
      else
        toast.warning('CV published, site not rebuilt', {
          description: r.publish?.message ?? 'The site picks it up on its next build.',
        });
    } catch (e) {
      d.fail(e);
      toast.error(errorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  const download = async () => {
    setBusy('pdf');
    try {
      saveBlob(await resumePDF(d.value), pdfName(d.value.name));
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  const errorCount = Object.keys(d.errors).length;
  const status = d.dirty ? (
    <Badge variant="outline" className="border-warning/50 text-warning">
      Unsaved changes
    </Badge>
  ) : state.unpublished ? (
    <Badge variant="outline" className="border-warning/50 text-warning">
      Saved · not published
    </Badge>
  ) : (
    <Badge variant="outline" className="border-success/40 text-success">
      <CheckCircle2 /> Live{state.publishedAt ? ` · ${when(state.publishedAt)}` : ''}
    </Badge>
  );

  return (
    <>
      <PageHeader
        title={<span className="flex flex-wrap items-center gap-3">CV builder {status}</span>}
        description={
          <>
            Edit your CV and watch the PDF update. Publish to replace the CV on your site and its
            “Download CV” file.
            <ShownOn where={['cv', 'download']} className="mt-2" />
          </>
        }
        actions={
          <>
            <Button variant="outline" asChild>
              <a href="#/cv/tailor">
                <Wand2 /> Tailor to a job
              </a>
            </Button>
            <Button variant="outline" onClick={download} disabled={busy !== null}>
              {busy === 'pdf' ? <Loader2 className="animate-spin" /> : <Download />} Draft PDF
            </Button>
            <Button variant="secondary" onClick={() => save()} disabled={busy !== null || !d.dirty}>
              {busy === 'save' ? <Loader2 className="animate-spin" /> : <Save />} Save
            </Button>
            {/* On phones the top bar has "Publish CV". */}
            <Button
              className="hidden md:inline-flex"
              onClick={() => setConfirm(true)}
              disabled={busy !== null || (!d.dirty && !state.unpublished)}
            >
              {busy === 'publish' ? <Loader2 className="animate-spin" /> : <Rocket />} Publish CV
            </Button>
          </>
        }
      />

      {errorCount > 0 && (
        <Card className="mb-4 border-destructive/40 bg-destructive/5 py-4">
          <CardContent className="flex items-center gap-2 text-sm">
            <AlertCircle className="size-4 text-destructive" /> {errorCount} field
            {errorCount > 1 ? 's need' : ' needs'} fixing — they’re highlighted below.
          </CardContent>
        </Card>
      )}

      {/* Below xl the editor and the preview don't fit side by side: switch between them. */}
      <div className="sticky top-14 z-20 -mx-4 mb-4 bg-background/90 px-4 py-2 backdrop-blur md:top-0 xl:hidden">
        <div className="flex gap-1 rounded-lg bg-muted p-1" role="tablist" aria-label="View">
          {(['edit', 'preview'] as const).map((v) => (
            <button
              key={v}
              type="button"
              role="tab"
              aria-selected={view === v}
              onClick={() => {
                setView(v);
                window.scrollTo({ top: 0 });
              }}
              className={cn(
                'flex flex-1 items-center justify-center gap-1.5 rounded-md py-1.5 text-sm font-medium text-muted-foreground transition-colors',
                view === v && 'bg-background text-foreground shadow-xs ring-1 ring-border',
              )}
            >
              {v === 'edit' ? <PenLine className="size-4" /> : <Eye className="size-4" />}
              {v === 'edit' ? 'Edit' : 'Preview'}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className={cn('min-w-0', view === 'preview' && 'hidden xl:block')}>
          <CvForm d={d} />
        </div>
        <div className={cn('min-w-0 xl:sticky xl:top-6', view === 'edit' && 'hidden xl:block')}>
          <PdfPreview cv={d.value} className="h-[calc(100svh-9rem)] xl:h-[calc(100svh-3rem)]" />
        </div>
      </div>

      <Confirm
        open={confirm}
        onOpenChange={setConfirm}
        title="Publish this CV?"
        description={`${d.dirty ? 'Your changes are saved first. ' : ''}The site’s CV and its “Download CV” PDF are replaced on the next build, which starts now if a deploy hook is set.`}
        action="Publish CV"
        destructive={false}
        onConfirm={publish}
      />
    </>
  );
}

const sectionTitle = (icon: typeof UserRound, title: string, sub: string) => {
  const Icon = icon;
  return (
    <span className="flex items-center gap-3">
      <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground">
        <Icon className="size-4" />
      </span>
      <span>
        <span className="block font-medium">{title}</span>
        <span className="block text-xs font-normal text-muted-foreground">{sub}</span>
      </span>
    </span>
  );
};

export function CvForm({ d }: { d: Draft<Resume> }) {
  const cv = d.value;
  return (
    <Accordion type="multiple" defaultValue={['personal']} className="flex flex-col gap-3">
      <Section
        value="layout"
        title={sectionTitle(
          ListOrdered,
          'Section order',
          'Choose the order of sections on your CV',
        )}
      >
        <OrderEditor d={d} />
      </Section>

      <Section
        value="personal"
        title={sectionTitle(
          UserRound,
          'Personal info & links',
          `${cv.name || 'Your name'} · ${cv.links.length} links`,
        )}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField d={d} path="name" label="Full name" />
          <TextField
            d={d}
            path="headline"
            label="Headline"
            optional
            placeholder="e.g. Technical Lead · Full-stack Developer"
          />
          <TextField d={d} path="phone" label="Phone" type="tel" />
          <TextField d={d} path="email" label="Email" type="email" />
          <TextField
            d={d}
            path="location"
            label="Location"
            optional
            placeholder="e.g. Kolkata, India"
          />
        </div>
        <div className="mt-5 space-y-2">
          <p className="text-sm font-medium">Links</p>
          {cv.links.map((_, i) => (
            <div key={i} className="flex items-start gap-2">
              <Input
                className="w-32 shrink-0"
                placeholder="LinkedIn"
                value={cv.links[i]!.label}
                aria-invalid={!!d.error(`links.${i}.label`)}
                onChange={(e) => d.set(`links.${i}.label`, e.target.value)}
              />
              <div className="flex-1">
                <Input
                  placeholder="https://…"
                  type="url"
                  value={cv.links[i]!.url}
                  aria-invalid={!!d.error(`links.${i}.url`)}
                  onChange={(e) => d.set(`links.${i}.url`, e.target.value)}
                />
                {d.error(`links.${i}.url`) && (
                  <p className="mt-1 text-xs text-destructive">{d.error(`links.${i}.url`)}</p>
                )}
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Remove link"
                onClick={() =>
                  d.set(
                    'links',
                    cv.links.filter((_, j) => j !== i),
                  )
                }
              >
                ×
              </Button>
            </div>
          ))}
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="border-dashed"
            onClick={() => d.set('links', [...cv.links, { label: '', url: '' }])}
          >
            + Add link
          </Button>
        </div>
      </Section>

      <Section
        value="summary"
        title={sectionTitle(
          Sparkles,
          'Summary',
          cv.summary ? `${cv.summary.slice(0, 60)}…` : 'Optional — 2–3 sentences',
        )}
      >
        <RichField
          d={d}
          path="summary"
          label="Professional summary"
          optional
          multiline
          placeholder="Who you are, what you’re great at, and the impact you’ve had."
          hint="Select words, then Ctrl+K (or the link button) to link them."
          action={
            <AiTextButton
              d={d}
              path="summary"
              kind="cv-summary"
              context={() => ({
                name: d.value.name,
                headline: d.value.headline,
                roles: d.value.experience
                  .map((e) => `${e.title} at ${e.company} (${e.period})`)
                  .join('; '),
                skills: d.value.skills
                  .flatMap((g) => g.items)
                  .slice(0, 25)
                  .join(', '),
              })}
            />
          }
        />
      </Section>

      <Section
        value="skills"
        title={sectionTitle(
          Layers,
          'Skills',
          `${cv.skills.reduce((n, g) => n + g.items.length, 0)} skills in ${cv.skills.length} groups`,
        )}
      >
        <ItemList
          d={d}
          path="skills"
          addLabel="Add skill group"
          blank={() => ({ name: '', items: [] })}
          title={(g) => `${g.name || 'Untitled group'} · ${g.items.length}`}
        >
          {(i) => (
            <>
              <TextField
                d={d}
                path={`skills.${i}.name`}
                label="Group"
                placeholder="e.g. Programming Languages"
                wide
              />
              <TagsField
                d={d}
                path={`skills.${i}.items`}
                label="Skills"
                placeholder="Type a skill and press Enter"
              />
            </>
          )}
        </ItemList>
      </Section>

      <Section
        value="experience"
        title={sectionTitle(Briefcase, 'Work experience', `${cv.experience.length} roles`)}
      >
        <ItemList
          d={d}
          path="experience"
          addLabel="Add role"
          blank={() => ({ title: '', company: '', period: '', points: [''] })}
          title={(e) =>
            e.title || e.company ? `${e.title || 'Role'} · ${e.company || 'Company'}` : 'New role'
          }
        >
          {(i) => (
            <>
              <TextField d={d} path={`experience.${i}.title`} label="Job title" />
              <TextField d={d} path={`experience.${i}.company`} label="Company" />
              <TextField
                d={d}
                path={`experience.${i}.period`}
                label="Dates"
                placeholder="May 2024 – Present"
              />
              <TextField d={d} path={`experience.${i}.location`} label="Location" optional />
              <BulletsField d={d} path={`experience.${i}.points`} />
            </>
          )}
        </ItemList>
      </Section>

      <Section
        value="projects"
        title={sectionTitle(FolderGit2, 'Projects', `${cv.projects.length} projects`)}
      >
        <ItemList
          d={d}
          path="projects"
          addLabel="Add project"
          blank={() => ({ name: '', link: '', role: '', points: [''] })}
          title={(p) => p.name || 'New project'}
        >
          {(i) => (
            <>
              <TextField d={d} path={`projects.${i}.name`} label="Project name" wide />
              <TextField d={d} path={`projects.${i}.role`} label="Your role" optional />
              <TextField
                d={d}
                path={`projects.${i}.link`}
                label="Link"
                type="url"
                optional
                placeholder="https://…"
              />
              <BulletsField
                d={d}
                path={`projects.${i}.points`}
                hint="3–4 bullets read best · ✨ writes one from your notes"
              />
            </>
          )}
        </ItemList>
      </Section>

      <Section
        value="education"
        title={sectionTitle(GraduationCap, 'Education', `${cv.education.length} entries`)}
      >
        <ItemList
          d={d}
          path="education"
          addLabel="Add education"
          blank={() => ({ school: '', degree: '', period: '' })}
          title={(e) => e.school || 'New entry'}
        >
          {(i) => (
            <>
              <TextField d={d} path={`education.${i}.school`} label="School / university" wide />
              <TextField d={d} path={`education.${i}.degree`} label="Degree / course" />
              <TextField
                d={d}
                path={`education.${i}.period`}
                label="Years"
                placeholder="2017 – 2021"
              />
              <TextAreaField
                d={d}
                path={`education.${i}.details`}
                label="Details"
                optional
                rows={2}
              />
            </>
          )}
        </ItemList>
      </Section>

      <Section
        value="achievements"
        title={sectionTitle(
          Trophy,
          'Achievements & certifications',
          `${cv.achievements.length} entries`,
        )}
      >
        <ItemList
          d={d}
          path="achievements"
          addLabel="Add achievement"
          blank={() => ({ title: '', detail: '', link: '' })}
          title={(a) => a.title || 'New achievement'}
        >
          {(i) => (
            <>
              <TextField
                d={d}
                path={`achievements.${i}.title`}
                label="Title"
                placeholder="e.g. Open Source Contribution"
              />
              <TextField
                d={d}
                path={`achievements.${i}.link`}
                label="Link"
                type="url"
                optional
                placeholder="https://…"
              />
              <RichField
                d={d}
                path={`achievements.${i}.detail`}
                label="Detail"
                optional
                placeholder="e.g. Flutter (Google) · 2024"
              />
            </>
          )}
        </ItemList>
      </Section>

      <Section
        value="custom"
        title={sectionTitle(
          PanelsTopLeft,
          'Your own sections',
          cv.sections?.length
            ? (cv.sections ?? []).map((s) => s.title || 'Untitled').join(', ')
            : 'Certifications, publications, talks, languages…',
        )}
      >
        <ItemList
          d={d}
          path="sections"
          addLabel="Add section"
          blank={() => ({ title: '', points: [''] })}
          title={(s) => s.title || 'New section'}
          onIndexMap={(map) =>
            d.set(
              'order',
              sectionOrder(d.value).flatMap((k) => {
                if (!k.startsWith('custom:')) return [k];
                const to = map[Number(k.slice(7))];
                return to == null ? [] : [`custom:${to}`];
              }),
            )
          }
        >
          {(i) => (
            <>
              <TextField
                d={d}
                path={`sections.${i}.title`}
                label="Section title"
                placeholder="e.g. Certifications"
                wide
              />
              <BulletsField d={d} path={`sections.${i}.points`} label="Entries" />
            </>
          )}
        </ItemList>
      </Section>
    </Accordion>
  );
}

function OrderEditor({ d }: { d: Draft<Resume> }) {
  const order = sectionOrder(d.value);
  const label = (k: string) =>
    k.startsWith('custom:')
      ? d.value.sections?.[Number(k.slice(7))]?.title || 'Untitled section'
      : LABEL[k];
  return (
    <div className="flex flex-col gap-1.5">
      <p className="mb-1 text-xs text-muted-foreground">
        Your name, contact details and links always come first.
      </p>
      {order.map((k, i) => (
        <div
          key={k}
          className="flex items-center gap-2 rounded-md border bg-muted/30 py-1 pr-1 pl-3"
        >
          <span className="w-5 font-mono text-xs text-muted-foreground">{i + 1}</span>
          <span className="flex-1 truncate text-sm">{label(k)}</span>
          {k.startsWith('custom:') && (
            <span className="text-xs text-muted-foreground">your section</span>
          )}
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="size-8"
            disabled={i === 0}
            aria-label={`Move ${label(k)} up`}
            onClick={() => d.set('order', swap(order, i, i - 1))}
          >
            <ArrowUp />
          </Button>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="size-8"
            disabled={i === order.length - 1}
            aria-label={`Move ${label(k)} down`}
            onClick={() => d.set('order', swap(order, i, i + 1))}
          >
            <ArrowDown />
          </Button>
        </div>
      ))}
    </div>
  );
}

function Section({
  value,
  title,
  children,
}: {
  value: string;
  title: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <AccordionItem value={value} className="rounded-xl border bg-card px-4 shadow-xs last:border-b">
      <AccordionTrigger className="py-4 hover:no-underline">{title}</AccordionTrigger>
      <AccordionContent className="pb-5">{children}</AccordionContent>
    </AccordionItem>
  );
}
