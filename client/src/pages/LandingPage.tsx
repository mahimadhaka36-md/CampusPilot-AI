import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowRight,
  Bot,
  CalendarClock,
  CheckCircle2,
  Clock,
  GraduationCap,
  Inbox,
  Moon,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Sun,
  Upload,
  Users,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { Button } from '../components/ui/button';
import { Badge, Card, CardContent } from '../components/ui/primitives';

const DEMO_SNIPPETS = [
  {
    label: 'WhatsApp Class & Club Forward',
    text: 'Everyone must submit the DBMS assignment by Monday at 11:59 PM. IEEE management meeting is tomorrow at 4 PM. DSA quiz will be conducted on Wednesday.',
    extracted: [
      { title: 'DBMS Assignment Submission', tag: 'Academic • Critical', when: 'Mon 11:59 PM' },
      { title: 'IEEE Management Meeting', tag: 'Club • Medium', when: 'Tomorrow 4:00 PM' },
      { title: 'DSA Quiz', tag: 'Exam • High', when: 'Wednesday' },
    ],
  },
  {
    label: 'Conflict & Reschedule Simulation',
    text: 'CS304 ML Lab (15:00–16:30) overlaps with IEEE HackSprint Sync (15:30–16:30), plus an unfinished OS assignment from yesterday.',
    extracted: [
      { title: 'Conflict Detected: ML Lab vs IEEE Sync', tag: 'Auto-Resolution Ready', when: 'Move IEEE to 17:00' },
      { title: 'OS CPU Simulator (90m)', tag: 'Replan My Week', when: 'Slotted Thu 18:30' },
    ],
  },
];

export function LandingPage() {
  const { enterDemoMode, user } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const [activeDemoIdx, setActiveDemoIdx] = useState(0);
  const [demoLoading, setDemoLoading] = useState(false);

  const handleLaunchDemo = async () => {
    setDemoLoading(true);
    try {
      await enterDemoMode();
      navigate('/dashboard');
    } finally {
      setDemoLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* Header */}
      <header className="sticky top-0 z-40 border-b border-border/70 bg-background/80 backdrop-blur-lg">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 flex items-center justify-center text-white shadow-md">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <span className="font-display font-bold text-lg tracking-tight">CampusPilot AI</span>
            </div>
          </div>

          <nav className="hidden md:flex items-center gap-6 text-sm text-muted-foreground">
            <a href="#problem" className="hover:text-foreground">Why CampusPilot</a>
            <a href="#features" className="hover:text-foreground">Features</a>
            <a href="#how-it-works" className="hover:text-foreground">How It Works</a>
            <a href="#interactive-demo" className="hover:text-foreground">Interactive Demo</a>
          </nav>

          <div className="flex items-center gap-2">
            <Button variant="ghost" size="icon" onClick={toggleTheme} aria-label="Toggle theme">
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </Button>
            {user ? (
              <Button onClick={() => navigate('/dashboard')}>
                Open App <ArrowRight className="h-4 w-4" />
              </Button>
            ) : (
              <>
                <Link to="/auth?mode=login">
                  <Button variant="ghost" size="sm">Log In</Button>
                </Link>
                <Link to="/auth?mode=signup">
                  <Button variant="outline" size="sm">Sign Up</Button>
                </Link>
                <Button size="sm" onClick={handleLaunchDemo} disabled={demoLoading}>
                  {demoLoading ? 'Launching...' : 'Try Demo'}
                </Button>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative overflow-hidden pt-16 pb-20 sm:pt-24 sm:pb-28">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,_rgba(99,102,241,0.16),_transparent_60%)]" />
        <div className="max-w-7xl mx-auto px-4 sm:px-6 relative">
          <div className="grid lg:grid-cols-12 gap-12 items-center">
            <motion.div
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5 }}
              className="lg:col-span-6 space-y-6"
            >
              <Badge className="px-3 py-1 text-xs bg-indigo-600/10 text-indigo-600 dark:text-indigo-300 border-indigo-500/20">
                OpenAI Buildathon • Your Campus. Your Schedule. Your AI Companion.
              </Badge>
              <h1 className="font-display text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight leading-[1.08]">
                Turn campus chaos into a{' '}
                <span className="bg-gradient-to-r from-indigo-600 via-violet-600 to-sky-500 bg-clip-text text-transparent">
                  conflict-free week.
                </span>
              </h1>
              <p className="text-base sm:text-lg text-muted-foreground leading-relaxed max-w-xl">
                CampusPilot AI unifies your university timetable, assignment deadlines, exam
                syllabi, club duties, and attendance thresholds—then builds and dynamically
                re-plans your week with deterministic overlap protection.
              </p>

              <div className="flex flex-wrap gap-3 pt-1">
                <Button size="lg" onClick={handleLaunchDemo} disabled={demoLoading}>
                  <Sparkles className="h-4 w-4" />
                  {demoLoading ? 'Loading Demo Workspace...' : 'Launch Interactive Demo'}
                </Button>
                <Link to="/auth?mode=signup">
                  <Button size="lg" variant="outline">
                    Create Student Account <ArrowRight className="h-4 w-4" />
                  </Button>
                </Link>
              </div>

              <div className="flex flex-wrap items-center gap-6 pt-3 text-xs text-muted-foreground">
                <span className="flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4 text-emerald-500" /> Zero-overlap deterministic validator
                </span>
                <span className="flex items-center gap-1.5">
                  <ShieldCheck className="h-4 w-4 text-indigo-500" /> Row-Level Security & ICS export
                </span>
              </div>
            </motion.div>

            {/* Animated Application Preview */}
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.55, delay: 0.1 }}
              className="lg:col-span-6"
            >
              <div className="rounded-3xl border border-border bg-card/90 shadow-2xl p-5 space-y-4 backdrop-blur-xl">
                <div className="flex items-center justify-between border-b border-border pb-3">
                  <div className="flex items-center gap-2">
                    <div className="h-3 w-3 rounded-full bg-rose-400" />
                    <div className="h-3 w-3 rounded-full bg-amber-400" />
                    <div className="h-3 w-3 rounded-full bg-emerald-400" />
                    <span className="text-xs font-medium text-muted-foreground ml-2">
                      CampusPilot Live Planner Preview
                    </span>
                  </div>
                  <Badge variant="outline" className="text-[11px]">Asia/Kolkata</Badge>
                </div>

                <div className="grid sm:grid-cols-2 gap-3">
                  <div className="rounded-xl border border-indigo-500/20 bg-indigo-500/5 p-3.5">
                    <div className="flex items-center justify-between text-xs text-indigo-600 dark:text-indigo-300 font-semibold">
                      <span>Weekly Productivity</span>
                      <span>86 / 100</span>
                    </div>
                    <div className="mt-2 h-2 rounded-full bg-secondary overflow-hidden">
                      <div className="h-full w-[86%] bg-gradient-to-r from-indigo-600 to-violet-600 rounded-full" />
                    </div>
                    <p className="text-[11px] text-muted-foreground mt-2">
                      4.5h free today • 1 conflict flagged
                    </p>
                  </div>

                  <div className="rounded-xl border border-rose-500/25 bg-rose-500/5 p-3.5">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-rose-600 dark:text-rose-400">
                      <AlertTriangle className="h-3.5 w-3.5" /> Smart Conflict Alert
                    </div>
                    <p className="text-xs mt-1.5 text-foreground/90">
                      IEEE Sync (15:30) clashes with ML Lab (15:00–16:30).
                    </p>
                    <p className="text-[11px] text-indigo-600 dark:text-indigo-400 font-medium mt-1">
                      Suggested: Move IEEE Sync → 17:00
                    </p>
                  </div>
                </div>

                <div className="space-y-2">
                  {[
                    { time: '09:00 – 10:00', title: 'CS301: Data Structures & Algorithms', tag: 'Class', color: 'bg-indigo-600' },
                    { time: '15:00 – 16:30', title: 'CS304: Machine Learning Lab', tag: 'Locked Lab', color: 'bg-indigo-500' },
                    { time: '18:00 – 19:30', title: 'Study: B+ Tree & Query Optimization', tag: 'AI Planned', color: 'bg-sky-500' },
                  ].map((row) => (
                    <div
                      key={row.title}
                      className="flex items-center justify-between rounded-xl border border-border px-3.5 py-2.5 bg-background/70"
                    >
                      <div className="flex items-center gap-3">
                        <span className={`h-2.5 w-2.5 rounded-full ${row.color}`} />
                        <div>
                          <p className="text-xs font-semibold">{row.title}</p>
                          <p className="text-[11px] text-muted-foreground">{row.time}</p>
                        </div>
                      </div>
                      <Badge variant="secondary" className="text-[10px]">{row.tag}</Badge>
                    </div>
                  ))}
                </div>
              </div>
            </motion.div>
          </div>
        </div>
      </section>

      {/* Problem Statement */}
      <section id="problem" className="py-16 border-t border-border bg-secondary/30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="max-w-2xl mb-10">
            <Badge variant="outline" className="mb-3">The Student Reality</Badge>
            <h2 className="font-display text-3xl font-bold tracking-tight">
              Generic to-do apps fail university life.
            </h2>
            <p className="text-muted-foreground mt-2">
              Students juggle fixed lecture timetables, WhatsApp deadline forwards, 75% attendance rules,
              mid-semester exams, and club responsibilities at the same time.
            </p>
          </div>
          <div className="grid md:grid-cols-3 gap-6">
            {[
              {
                title: 'Scattered Announcements',
                desc: 'Deadlines arrive buried inside club WhatsApp groups, faculty emails, and LMS PDFs.',
              },
              {
                title: 'Rigid Calendars Break Easily',
                desc: 'Missing one evening study session causes a domino effect with no automatic recovery.',
              },
              {
                title: 'Hidden Attendance & Burnout Risks',
                desc: 'Students lose track of safe lecture skips or stack 11-hour days before exams.',
              },
            ].map((item) => (
              <Card key={item.title} className="bg-card">
                <CardContent className="p-6">
                  <h3 className="font-semibold text-base">{item.title}</h3>
                  <p className="text-sm text-muted-foreground mt-2">{item.desc}</p>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* Key Features */}
      <section id="features" className="py-20 max-w-7xl mx-auto px-4 sm:px-6">
        <div className="text-center max-w-2xl mx-auto mb-12">
          <Badge className="mb-3">Built for Campus Execution</Badge>
          <h2 className="font-display text-3xl font-bold tracking-tight">
            Twelve integrated workflows in one student workspace
          </h2>
        </div>
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {[
            { icon: CalendarClock, title: 'AI Weekly Planner', desc: 'Slots assignments & exam prep around fixed classes, meals, and sleep.' },
            { icon: Inbox, title: 'Smart Inbox', desc: 'Paste WhatsApp or email announcements to extract deadlines & events.' },
            { icon: Upload, title: 'Timetable Scanner', desc: 'Upload screenshots or PDFs with OCR extraction & editable preview.' },
            { icon: RefreshCw, title: 'Replan My Week', desc: 'Recover missed study sessions with side-by-side schedule comparison.' },
            { icon: GraduationCap, title: 'Exam Prep Planner', desc: 'Distributes syllabus chapters, weak topics, and mock tests across days.' },
            { icon: Users, title: 'Clubs & Conflicts', desc: 'Spots class vs. club clashes and proposes conflict-free alternatives.' },
            { icon: Clock, title: 'Attendance Tracker', desc: 'Exact formulas for safe skips and mandatory recovery classes.' },
            { icon: Bot, title: 'AI Campus Assistant', desc: 'Answers schedule, priority, and attendance questions from live data.' },
          ].map((f) => {
            const Icon = f.icon;
            return (
              <Card key={f.title} className="hover:border-indigo-500/40 transition-colors">
                <CardContent className="p-5 space-y-2.5">
                  <div className="h-9 w-9 rounded-xl bg-indigo-600/10 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
                    <Icon className="h-4 w-4" />
                  </div>
                  <h3 className="font-semibold text-sm">{f.title}</h3>
                  <p className="text-xs text-muted-foreground leading-relaxed">{f.desc}</p>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </section>

      {/* How CampusPilot Works + Interactive Demo */}
      <section id="interactive-demo" className="py-16 border-t border-border bg-secondary/30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 grid lg:grid-cols-12 gap-10 items-start">
          <div id="how-it-works" className="lg:col-span-5 space-y-5">
            <Badge variant="outline">How CampusPilot Works</Badge>
            <h2 className="font-display text-3xl font-bold tracking-tight">
              From raw message to balanced week in 30 seconds
            </h2>
            <div className="space-y-4">
              {[
                { step: '01', title: 'Import Classes & Paste Updates', text: 'Scan your timetable once and paste any announcement into Smart Inbox.' },
                { step: '02', title: 'Deterministic AI Planning', text: 'Our scheduling engine respects sleep, meal breaks, and locked classes with zero overlaps.' },
                { step: '03', title: 'Track, Focus & Dynamically Replan', text: 'Complete Pomodoro focus sessions, guard attendance, and replan missed blocks in one click.' },
              ].map((s) => (
                <div key={s.step} className="flex gap-4 items-start">
                  <span className="h-8 w-8 rounded-lg bg-indigo-600 text-white text-xs font-bold flex items-center justify-center shrink-0">
                    {s.step}
                  </span>
                  <div>
                    <h3 className="font-semibold text-sm">{s.title}</h3>
                    <p className="text-xs text-muted-foreground mt-1">{s.text}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-7">
            <Card className="p-6 space-y-4">
              <div className="flex flex-wrap gap-2">
                {DEMO_SNIPPETS.map((s, idx) => (
                  <Button
                    key={s.label}
                    size="sm"
                    variant={activeDemoIdx === idx ? 'default' : 'outline'}
                    onClick={() => setActiveDemoIdx(idx)}
                  >
                    {s.label}
                  </Button>
                ))}
              </div>
              <div className="rounded-xl bg-secondary/70 p-4 text-sm font-mono text-foreground/90">
                "{DEMO_SNIPPETS[activeDemoIdx].text}"
              </div>
              <div className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  CampusPilot Extraction & Engine Output
                </p>
                {DEMO_SNIPPETS[activeDemoIdx].extracted.map((item) => (
                  <div
                    key={item.title}
                    className="flex items-center justify-between rounded-xl border border-border p-3 bg-background"
                  >
                    <div>
                      <p className="text-sm font-medium">{item.title}</p>
                      <p className="text-xs text-muted-foreground">{item.tag}</p>
                    </div>
                    <Badge>{item.when}</Badge>
                  </div>
                ))}
              </div>
              <div className="pt-2 flex justify-end">
                <Button onClick={handleLaunchDemo} disabled={demoLoading}>
                  Experience Full App in Demo Mode <ArrowRight className="h-4 w-4" />
                </Button>
              </div>
            </Card>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-border py-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-muted-foreground">
          <div className="flex items-center gap-2 font-medium text-foreground">
            <Sparkles className="h-4 w-4 text-indigo-600" />
            CampusPilot AI — "Your Campus. Your Schedule. Your AI Companion."
          </div>
          <div className="flex items-center gap-4">
            <Link to="/auth?mode=login" className="hover:text-foreground">Login</Link>
            <Link to="/auth?mode=signup" className="hover:text-foreground">Sign Up</Link>
            <button onClick={handleLaunchDemo} className="hover:text-foreground">
              Buildathon Demo Mode
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
