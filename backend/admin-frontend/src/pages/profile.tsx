import { GraduationCap, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { AiTextButton } from '@/components/bullet-ai';
import { AddButton, MediaField, TextAreaField, TextField } from '@/components/fields';
import { DraftForm, PageError, PageHeader, PageLoading, Section } from '@/components/page';
import { api, ApiError, tidy, type Education, type Profile } from '@/lib/api';
import { useDraft, useLoad } from '@/lib/hooks';

const EMPTY: Profile = {
  name: '',
  headline: '',
  city: '',
  intro: '',
  about: '',
  contact: { email: '', linkedin: '', github: '', resume: '' },
  education: [],
};

export function ProfilePage() {
  const { data, error, reload } = useLoad(() =>
    api<Profile>('GET', 'profile').catch((e) => {
      if (e instanceof ApiError && e.status === 404) return EMPTY;
      throw e;
    }),
  );
  if (error) return <PageError error={error} retry={reload} />;
  if (!data) return <PageLoading />;
  return <ProfileForm initial={data} />;
}

function ProfileForm({ initial }: { initial: Profile }) {
  const d = useDraft(initial);
  const education = d.value.education ?? [];
  const setEducation = (e: Education[]) => d.set('education', e);

  return (
    <>
      <PageHeader
        title="Profile"
        description="Who you are, as the site and Google present you. Each field says where visitors see it — hover a label for details. Your CV itself is edited in the CV builder."
      />
      <DraftForm
        d={d}
        save={(v) => api<Profile>('PUT', 'profile', tidy(v))}
        saveLabel="Save profile"
      >
        <Section title="About you">
          <TextField d={d} path="name" label="Full name" shows={['tab', 'google']} />
          <TextField d={d} path="city" label="City" shows={['google']} />
          <TextField
            d={d}
            path="headline"
            label="Headline"
            shows={['google']}
            wide
            placeholder="e.g. Tech Lead building mobile & web products"
          />
          <TextAreaField
            d={d}
            path="intro"
            label="Intro"
            shows={['google']}
            rows={2}
            hint="One or two sentences."
            action={
              <AiTextButton
                d={d}
                path="intro"
                kind="profile-intro"
                context={() => ({
                  name: d.value.name,
                  headline: d.value.headline,
                  city: d.value.city,
                  about: d.value.about,
                })}
              />
            }
          />
          <TextAreaField
            d={d}
            path="about"
            label="About"
            shows={['cvMore', 'google']}
            rows={5}
            action={
              <AiTextButton
                d={d}
                path="about"
                kind="profile-about"
                context={() => ({
                  name: d.value.name,
                  headline: d.value.headline,
                  city: d.value.city,
                  intro: d.value.intro,
                  education: (d.value.education ?? [])
                    .map((e) => `${e.course}, ${e.school}`)
                    .join('; '),
                })}
              />
            }
          />
        </Section>

        <Section title="Contact" description="Your contact rows at the end of the journey.">
          <TextField d={d} path="contact.email" type="email" label="Email" shows={['departures']} />
          <TextField
            d={d}
            path="contact.linkedin"
            type="url"
            label="LinkedIn"
            shows={['departures', 'google']}
            placeholder="https://www.linkedin.com/in/…"
          />
          <TextField
            d={d}
            path="contact.github"
            type="url"
            label="GitHub"
            shows={['departures', 'google']}
            placeholder="https://github.com/…"
          />
          <MediaField
            d={d}
            path="contact.resume"
            label="Résumé (PDF)"
            shows={['download']}
            hint="Once you publish a CV from the CV builder, its PDF is used instead."
            folder="resume"
            accept="application/pdf"
          />
        </Section>

        <Section
          title="Education"
          description="Each school with its course and years."
          shows={['cvMore', 'google']}
        >
          <div className="flex flex-col gap-3 sm:col-span-2">
            {education.map((_, i) => (
              <div key={i} className="flex gap-3 rounded-lg border bg-muted/30 p-4">
                <GraduationCap className="mt-8 hidden size-5 shrink-0 text-muted-foreground sm:block" />
                <div className="grid flex-1 gap-4 sm:grid-cols-3">
                  <div className="sm:col-span-3">
                    <TextField d={d} path={`education.${i}.school`} label="School" />
                  </div>
                  <div className="sm:col-span-2">
                    <TextField d={d} path={`education.${i}.course`} label="Course" />
                  </div>
                  <TextField
                    d={d}
                    path={`education.${i}.period`}
                    label="Years"
                    placeholder="2017 – 2021"
                  />
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="mt-6 text-muted-foreground hover:text-destructive"
                  aria-label="Remove school"
                  onClick={() => setEducation(education.filter((_, j) => j !== i))}
                >
                  <Trash2 />
                </Button>
              </div>
            ))}
            <AddButton
              onClick={() =>
                setEducation([...education, { school: '', course: '', period: '', short: '' }])
              }
            >
              Add school
            </AddButton>
          </div>
        </Section>
      </DraftForm>
    </>
  );
}
