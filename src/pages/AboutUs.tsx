import { useState } from 'react'
import {
  CalendarClock,
  ChevronDown,
  Compass,
  FolderKanban,
  HelpCircle,
  Info,
  MessageSquare,
  Shield,
  ShieldCheck,
  Sparkles,
  Target,
  Users,
  UsersRound,
} from 'lucide-react'
import { Badge, BrandLogo, Card } from '../components/ui'
import { SplitReveal, LayeredParallax } from '../components/animations'
import { useTheme } from '../hooks/useTheme'

const platformFeatures = [
  {
    icon: Users,
    title: 'Member Management',
    description:
      'Maintain a central member directory with profiles, skills, approvals, and clear team assignments.',
    accent: 'from-cyan-400/30 to-blue-500/25 text-cyan-200 border-cyan-300/35',
  },
  {
    icon: UsersRound,
    title: 'Team Organization',
    description:
      'Organise members into dedicated teams with team leaders, shared goals, and structured collaboration.',
    accent: 'from-violet-500/30 to-indigo-500/25 text-violet-200 border-violet-300/35',
  },
  {
    icon: FolderKanban,
    title: 'Project Tracking',
    description:
      'Assign projects to teams, monitor progress in real time, and keep every milestone transparent.',
    accent: 'from-fuchsia-500/30 to-pink-500/25 text-pink-200 border-pink-300/35',
  },
  {
    icon: MessageSquare,
    title: 'Group Discussions',
    description:
      'Participate in real-time group discussions so teams stay connected, aligned, and informed.',
    accent: 'from-emerald-400/25 to-cyan-500/20 text-emerald-200 border-emerald-300/35',
  },
  {
    icon: Shield,
    title: 'Organizational Roles',
    description:
      'Define clear organizational roles and responsibilities so every member knows how they contribute.',
    accent: 'from-amber-400/25 to-orange-500/20 text-amber-200 border-amber-300/35',
  },
  {
    icon: ShieldCheck,
    title: 'Admin Control & Security',
    description:
      'Centralized administrative controls, role-based access protection, and activity oversight.',
    accent: 'from-blue-500/30 to-violet-500/25 text-blue-200 border-blue-300/35',
  },
]

const faqItems = [
  {
    q: 'How do Member IDs work in TeamConnect?',
    a: 'Every registered member chooses a unique TC### Member ID (for example, TC001) during signup and uses it on the Member Login tab to sign in.',
  },
  {
    q: 'How many members can belong to a team?',
    a: 'Teams are capped at 5 members maximum to keep collaboration focused and accountable. Each member belongs to one primary team at a time.',
  },
  {
    q: 'How do WhatsApp event and meeting notifications work?',
    a: 'Only approved members who explicitly opt in from Signup or Edit Personal Details receive automated WhatsApp updates for events and meetings. You can opt out anytime.',
  },
  {
    q: 'How is my private information protected?',
    a: 'TeamConnect enforces PostgreSQL Row-Level Security (RLS) so private contact details and audit logs remain restricted to the account owner and authorized administrators.',
  },
]

export default function AboutUs() {
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0)
  const { theme } = useTheme()
  const isLight = theme === 'light'

  return (
    <div className="space-y-6 lg:space-y-8">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <SplitReveal as="h1" className="section-title" text="About Us" />
            <Badge variant="info">
              <span className="inline-flex items-center gap-1">
                <Info className="w-3.5 h-3.5" />
                Team Connect
              </span>
            </Badge>
          </div>
          <p className="section-subtitle mt-1">
            Connecting People. Building Teams. Achieving Goals.
          </p>
        </div>
        <div
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs self-start sm:self-auto ${
            isLight
              ? 'bg-sky-200/75 border-sky-400/55 text-slate-900'
              : 'bg-white/10 border-white/15 text-slate-200'
          }`}
        >
          <CalendarClock className={`w-3.5 h-3.5 shrink-0 ${isLight ? 'text-sky-700' : 'text-cyan-300'}`} />
          <span>Last updated: Dec 10, 2026</span>
        </div>
      </div>

      {/* About Team Connect Hero Section with Layered Parallax */}
      <Card variant="iridescent" padding="lg" className="relative overflow-hidden">
        <LayeredParallax
          speedBg={-0.14}
          speedMid={-0.05}
          backgroundLayer={
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-24 -right-24 w-72 h-72 rounded-full bg-cyan-400/18 blur-3xl"
            />
          }
          midgroundLayer={
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -bottom-24 -left-24 w-72 h-72 rounded-full bg-violet-500/22 blur-3xl"
            />
          }
        >
          <div className="relative z-10 space-y-5">
            <div
              className={`flex flex-col sm:flex-row sm:items-center gap-4 pb-5 border-b ${
                isLight ? 'border-sky-400/40' : 'border-white/15'
              }`}
            >
              <div className="shrink-0">
                <BrandLogo
                  variant={isLight ? 'light' : 'dark'}
                  maxSize={48}
                  showTitle={false}
                />
              </div>
              <div>
                <SplitReveal
                  as="h2"
                  className={`text-xl sm:text-2xl font-bold tracking-tight ${
                    isLight ? 'text-slate-900' : 'text-white'
                  }`}
                  text="About Team Connect"
                />
                <p className={`text-sm sm:text-base font-medium mt-0.5 ${isLight ? 'text-sky-800' : 'text-cyan-200'}`}>
                  Connecting People. Building Teams. Achieving Goals.
                </p>
              </div>
            </div>

            <div
              className={`grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6 text-sm sm:text-base leading-relaxed ${
                isLight ? 'text-slate-800' : 'text-[#dbe6ff]'
              }`}
            >
              <div className="space-y-4">
                <p>
                  Team Connect is a team collaboration and management platform designed to bring
                  people together and make teamwork easier, smarter, and more organised.
                </p>
                <p>
                  Our goal is to provide a central place where members can connect, collaborate,
                  communicate, and work together towards shared goals.
                </p>
              </div>
              <div className="space-y-4">
                <p>
                  With Team Connect, administrators can manage members, organise teams, assign
                  projects, monitor progress, and keep everyone connected. Members can view their
                  teams, participate in group discussions, and stay updated on their activities.
                </p>
                <p>
                  We believe that great teamwork leads to great achievements. Team Connect is built to
                  make collaboration simple, transparent, and effective.
                </p>
              </div>
            </div>
          </div>
        </LayeredParallax>
      </Card>

      {/* Our Mission & Our Vision */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 md:gap-6">
        <Card padding="lg" className="flex flex-col justify-between">
          <div className="space-y-4">
            <div className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-gradient-to-br from-cyan-400/30 to-blue-500/25 border border-cyan-300/40 text-cyan-200 shadow-lg">
              <Target className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-white tracking-tight">Our Mission</h2>
              <p className={`mt-2.5 text-sm sm:text-base leading-relaxed ${isLight ? 'text-slate-800' : 'text-[#dbe6ff]'}`}>
                To make team management and collaboration easier by bringing people, projects, and
                communication together in one platform.
              </p>
            </div>
          </div>
        </Card>

        <Card padding="lg" className="flex flex-col justify-between">
          <div className="space-y-4">
            <div className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-gradient-to-br from-violet-500/30 to-fuchsia-500/25 border border-violet-300/40 text-violet-200 shadow-lg">
              <Compass className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-white tracking-tight">Our Vision</h2>
              <p className={`mt-2.5 text-sm sm:text-base leading-relaxed ${isLight ? 'text-slate-800' : 'text-[#dbe6ff]'}`}>
                To create a connected environment where every member can contribute, every team can
                grow, and every project can succeed.
              </p>
            </div>
          </div>
        </Card>
      </div>

      {/* Our Features */}
      <Card padding="lg">
        <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2 mb-6">
          <div>
            <h2 className="text-xl font-bold text-white tracking-tight">Our Features</h2>
            <p className={`text-sm mt-1 ${isLight ? 'text-slate-700' : 'text-[#c7d7ff]'}`}>
              Everything your organization needs to coordinate members, teams, and projects in one place.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {platformFeatures.map((feature) => (
            <div key={feature.title} className="glass-subcard p-5 space-y-3">
              <div
                className={`inline-flex items-center justify-center w-11 h-11 rounded-2xl bg-gradient-to-br border shadow-md ${feature.accent}`}
              >
                <feature.icon className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-semibold text-white">{feature.title}</h3>
                <p className={`text-sm leading-relaxed mt-1.5 ${isLight ? 'text-slate-700' : 'text-[#cbd9fb]'}`}>
                  {feature.description}
                </p>
              </div>
            </div>
          ))}
        </div>
      </Card>

      {/* Created By */}
      <Card variant="iridescent" padding="lg" className="relative overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-20 right-10 w-56 h-56 rounded-full bg-violet-500/20 blur-3xl"
        />

        <div className="relative z-10">
          <div className="flex items-center gap-2 mb-5">
            <Sparkles className="w-4 h-4 text-cyan-300" />
            <h2 className="text-lg font-bold text-white tracking-tight">Created By</h2>
          </div>

          <div className="glass-subcard p-5 sm:p-6 flex flex-col sm:flex-row items-center gap-5 sm:gap-7 text-center sm:text-left">
            {/* Creator Portrait Photo */}
            <div className="relative shrink-0">
              <div className="w-28 h-36 sm:w-32 sm:h-40 md:w-36 md:h-44 rounded-3xl p-1 bg-gradient-to-br from-white/40 via-cyan-300/30 to-violet-400/35 border border-white/30 backdrop-blur-md shadow-[0_16px_38px_-10px_rgba(34,211,238,0.45)]">
                <img
                  src="/images/kasinath-about.jpg"
                  alt="Kasinath, Founder and Creator of Team Connect"
                  className="w-full h-full rounded-[20px] object-cover object-center"
                />
              </div>
              <span
                aria-hidden="true"
                className="absolute -bottom-1.5 -right-1.5 w-7 h-7 rounded-full bg-gradient-to-br from-cyan-400 to-blue-600 border-2 border-[#0d1436] flex items-center justify-center shadow-md"
              >
                <Sparkles className="w-3.5 h-3.5 text-white" />
              </span>
            </div>

            {/* Creator Details */}
            <div className="flex-1 min-w-0 space-y-2.5">
              <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3">
                <h3 className="text-2xl font-bold text-white tracking-tight">Kasinath</h3>
                <Badge variant="info">Founder &amp; Creator of Team Connect</Badge>
              </div>

              <p className="text-sm sm:text-base font-medium text-cyan-200">
                Kasinath – Founder &amp; Creator of Team Connect
              </p>

              <p className={`text-sm sm:text-base italic pt-1 ${isLight ? 'text-slate-700' : 'text-[#dce7ff]'}`}>
                &ldquo;Designed with a vision to connect people and build stronger teams.&rdquo;
              </p>
            </div>
          </div>
        </div>
      </Card>

      {/* Expandable Frequently Asked Questions */}
      <Card id="faq" padding="lg">
        <div className="flex items-center justify-between gap-2 mb-5">
          <div className="flex items-center gap-2">
            <HelpCircle className="w-5 h-5 text-cyan-300 shrink-0" />
            <h2 className="text-xl font-bold text-white tracking-tight">
              Frequently Asked Questions
            </h2>
          </div>
          <span className="text-xs text-slate-300">Updated Dec 10, 2026</span>
        </div>

        <div className="space-y-2.5">
          {faqItems.map((item, idx) => {
            const isOpen = openFaqIdx === idx
            const panelId = `faq-panel-${idx}`
            return (
              <div
                key={item.q}
                className={`rounded-2xl border overflow-hidden transition-colors ${
                  isLight ? 'bg-sky-100/75 border-sky-400/45' : 'bg-white/[0.06] border-white/15'
                }`}
              >
                <button
                  type="button"
                  aria-expanded={isOpen}
                  aria-controls={panelId}
                  onClick={() => setOpenFaqIdx(isOpen ? null : idx)}
                  className={`w-full flex items-center justify-between gap-3 px-4 py-3.5 text-left text-sm sm:text-base font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                    isLight
                      ? 'text-slate-900 hover:bg-sky-200/55'
                      : 'text-white hover:bg-white/[0.06]'
                  }`}
                >
                  <span>{item.q}</span>
                  <ChevronDown
                    className={`w-4 h-4 shrink-0 transition-transform duration-200 motion-reduce:transition-none ${
                      isLight ? 'text-sky-700' : 'text-cyan-300'
                    } ${isOpen ? 'rotate-180' : ''}`}
                  />
                </button>
                {isOpen && (
                  <div
                    id={panelId}
                    className={`px-4 pb-4 pt-1 text-xs sm:text-sm leading-relaxed border-t ${
                      isLight
                        ? 'text-slate-800 border-sky-400/35'
                        : 'text-[#dbe6ff] border-white/10'
                    }`}
                  >
                    {item.a}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </Card>
    </div>
  )
}
