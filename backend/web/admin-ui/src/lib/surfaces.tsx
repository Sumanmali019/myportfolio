// Where visitors see each piece of content on the live site. Every field in the admin names
// the places it appears, so it is clear what an edit changes (checked against the site's code:
// index.astro, SeoHead, SkipTheDay, live.ts, scenes and screens).
import {
  BadgeCheck,
  Download,
  FileText,
  Gauge,
  Link2,
  Mail,
  MonitorPlay,
  PanelTop,
  ScrollText,
  Search,
  Smartphone,
  Sparkles,
  type LucideIcon,
} from 'lucide-react';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';

export type Surface =
  | 'tab'
  | 'google'
  | 'cvMore'
  | 'departures'
  | 'download'
  | 'offer'
  | 'liveCards'
  | 'phones'
  | 'monitor'
  | 'odometer'
  | 'chapterLink'
  | 'cv';

export const SURFACES: Record<Surface, { label: string; icon: LucideIcon; detail: string }> = {
  tab: {
    label: 'Browser tab',
    icon: PanelTop,
    detail:
      'The page title in the browser tab, and the title of link previews when someone shares your site (WhatsApp, LinkedIn…).',
  },
  google: {
    label: 'Google & link previews',
    icon: Search,
    detail:
      'Not on screen: the description Google shows under your site in search results, link-preview text, and the hidden page text screen readers read.',
  },
  cvMore: {
    label: 'CV popup · More',
    icon: ScrollText,
    detail:
      'The “See my CV” popup over the journey: the folded “More” part under the CV (about you, apps, projects, learning). Also the page people see without JavaScript.',
  },
  cv: {
    label: 'CV (PDF & popup)',
    icon: FileText,
    detail:
      'Your CV: the downloadable PDF and the “See my CV” popup on the site. Edited in the CV builder.',
  },
  departures: {
    label: 'Departures board',
    icon: Mail,
    detail:
      'The last chapter: the airport departures board with your contact rows (email, LinkedIn, GitHub, Résumé).',
  },
  download: {
    label: '“Download CV” button',
    icon: Download,
    detail:
      'The file people get from “Download CV” in the CV popup and from the Résumé row on the departures board.',
  },
  offer: {
    label: 'Graduation · offer letter',
    icon: BadgeCheck,
    detail:
      'The Graduation chapter: the offer letter that rises into view (“the role of … in …”). Uses your earliest job only.',
  },
  liveCards: {
    label: '“See it live” cards',
    icon: Link2,
    detail:
      'The row of cards that slides up at the end of a chapter, each linking to the live app or site (name, short line, logo, button).',
  },
  phones: {
    label: 'Desk phone cards',
    icon: Smartphone,
    detail:
      'The app cards on the phones on your desk in the app chapters (name, summary, your role, the downloads badge).',
  },
  monitor: {
    label: 'Desk monitor',
    icon: MonitorPlay,
    detail:
      'The big monitor in the app chapters: the logo and about text, the screenshots one by one with captions, then the app going live.',
  },
  odometer: {
    label: 'Downloads counter',
    icon: Gauge,
    detail: 'The running downloads total in the corner, which counts up in the app’s chapter.',
  },
  chapterLink: {
    label: 'Chapter link button',
    icon: Sparkles,
    detail:
      'An “Open …” button shown over the project’s own chapter (Open source, The Quiet Shelf, Khyaati).',
  },
};

/** "Shown on" chips: what visitors see where. Hover (or focus) a chip for the details. */
export function ShownOn({ where, className }: { where: Surface[]; className?: string }) {
  return (
    <div className={cn('flex flex-wrap items-center gap-1', className)}>
      <span className="mr-0.5 text-[11px] text-muted-foreground">Shown on</span>
      {where.map((k) => {
        const s = SURFACES[k];
        return (
          <Tooltip key={k}>
            <TooltipTrigger asChild>
              <span
                tabIndex={0}
                className="inline-flex cursor-help items-center gap-1 rounded-full border border-primary/25 bg-primary/8 px-2 py-0.5 text-[11px] font-medium text-primary outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
              >
                <s.icon className="size-3" />
                {s.label}
              </span>
            </TooltipTrigger>
            <TooltipContent className="max-w-64 text-xs leading-relaxed">{s.detail}</TooltipContent>
          </Tooltip>
        );
      })}
    </div>
  );
}
