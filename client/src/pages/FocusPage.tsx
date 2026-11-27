import React, { useEffect, useState } from 'react';
import { CheckCircle2, Pause, Play, RotateCcw, Timer } from 'lucide-react';
import { Assignment, FocusSession } from '@campuspilot/shared';
import { apiRequest } from '../lib/api';
import { Button } from '../components/ui/button';
import {
  Badge,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Label,
} from '../components/ui/primitives';

export function FocusPage() {
  const [mode, setMode] = useState<'focus' | 'short_break' | 'long_break'>('focus');
  const [durations, setDurations] = useState({ focus: 25, short_break: 5, long_break: 15 });
  const [secondsLeft, setSecondsLeft] = useState(25 * 60);
  const [running, setRunning] = useState(false);
  const [taskTitle, setTaskTitle] = useState('DBMS B+ Tree Implementation');
  const [subjectName, setSubjectName] = useState('Database Management Systems');
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [sessions, setSessions] = useState<FocusSession[]>([]);

  const load = async () => {
    const [focusRes, asgnRes] = await Promise.all([
      apiRequest<{ sessions: FocusSession[] }>('/api/focus'),
      apiRequest<{ assignments: Assignment[] }>('/api/assignments'),
    ]);
    setSessions(focusRes.sessions);
    setAssignments(asgnRes.assignments.filter((a) => a.status !== 'completed'));
  };

  useEffect(() => {
    load();
  }, []);

  useEffect(() => {
    if (!running) return;
    const interval = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setRunning(false);
          recordSession(durations[mode]);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [running, mode, durations]);

  const switchMode = (nextMode: 'focus' | 'short_break' | 'long_break') => {
    setRunning(false);
    setMode(nextMode);
    setSecondsLeft(durations[nextMode] * 60);
  };

  const recordSession = async (minutes: number) => {
    const now = new Date();
    const started = new Date(now.getTime() - minutes * 60000);
    const res = await apiRequest<{ sessions: FocusSession[] }>('/api/focus', {
      method: 'POST',
      body: JSON.stringify({
        task_title: taskTitle || 'Focused Study',
        subject_name: subjectName || 'General',
        duration_minutes: Math.max(1, minutes),
        mode,
        completed: true,
        started_at: started.toISOString(),
        ended_at: now.toISOString(),
      }),
    });
    setSessions(res.sessions);
  };

  const mins = Math.floor(secondsLeft / 60);
  const secs = secondsLeft % 60;
  const totalSecs = Math.max(1, durations[mode] * 60);
  const progress = Math.max(0, Math.min(1, secondsLeft / totalSecs));
  const ringRadius = 88;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const todayFocusMins = sessions
    .filter(
      (s) =>
        s.mode === 'focus' &&
        new Date(s.started_at).toDateString() === new Date().toDateString()
    )
    .reduce((acc, s) => acc + s.duration_minutes, 0);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold flex items-center gap-2">
          <Timer className="h-6 w-6 text-indigo-600" />
          Focus Mode (Pomodoro Timer)
        </h1>
        <p className="text-sm text-muted-foreground mt-1">
          Link your deep-work timer directly to pending assignments and persist study history.
        </p>
      </div>

      <div className="grid lg:grid-cols-12 gap-6">
        <Card className="lg:col-span-7 p-6 flex flex-col items-center justify-center text-center space-y-6">
          <div className="flex gap-2">
            {(
              [
                ['focus', 'Focus'],
                ['short_break', 'Short Break'],
                ['long_break', 'Long Break'],
              ] as const
            ).map(([k, label]) => (
              <Button
                key={k}
                size="sm"
                variant={mode === k ? 'default' : 'outline'}
                onClick={() => switchMode(k)}
              >
                {label}
              </Button>
            ))}
          </div>

          <div className="relative h-52 w-52">
            <svg viewBox="0 0 200 200" className="h-full w-full -rotate-90">
              <defs>
                <linearGradient id="focus-ring" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#6366f1" />
                  <stop offset="100%" stopColor="#a855f7" />
                </linearGradient>
              </defs>
              <circle
                cx="100"
                cy="100"
                r={ringRadius}
                fill="none"
                stroke="rgba(99,102,241,0.12)"
                strokeWidth="12"
              />
              <circle
                cx="100"
                cy="100"
                r={ringRadius}
                fill="none"
                stroke="url(#focus-ring)"
                strokeWidth="12"
                strokeLinecap="round"
                strokeDasharray={ringCircumference}
                strokeDashoffset={ringCircumference * (1 - progress)}
                className="transition-all duration-1000 ease-linear"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="font-display text-5xl font-extrabold tabular-nums">
                {String(mins).padStart(2, '0')}:{String(secs).padStart(2, '0')}
              </span>
              <span className="text-xs text-muted-foreground mt-1 uppercase tracking-wider">
                {mode.replace('_', ' ')}
              </span>
            </div>
          </div>

          <div className="w-full max-w-md space-y-3 text-left">
            <div className="space-y-1">
              <Label>Active Task</Label>
              <select
                className="flex h-9 w-full rounded-lg border border-input bg-background px-3 text-sm"
                value={taskTitle}
                onChange={(e) => {
                  const found = assignments.find((a) => a.title === e.target.value);
                  setTaskTitle(e.target.value);
                  if (found) setSubjectName(found.subject_name);
                }}
              >
                <option value={taskTitle}>{taskTitle}</option>
                {assignments.map((a) => (
                  <option key={a.id} value={a.title}>
                    {a.title} ({a.subject_name})
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <Label>Focus (m)</Label>
                <Input
                  type="number"
                  min={5}
                  max={120}
                  value={durations.focus}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setDurations((d) => ({ ...d, focus: v }));
                    if (mode === 'focus' && !running) setSecondsLeft(v * 60);
                  }}
                />
              </div>
              <div>
                <Label>Short (m)</Label>
                <Input
                  type="number"
                  min={1}
                  max={30}
                  value={durations.short_break}
                  onChange={(e) => setDurations((d) => ({ ...d, short_break: Number(e.target.value) }))}
                />
              </div>
              <div>
                <Label>Long (m)</Label>
                <Input
                  type="number"
                  min={5}
                  max={45}
                  value={durations.long_break}
                  onChange={(e) => setDurations((d) => ({ ...d, long_break: Number(e.target.value) }))}
                />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button size="lg" onClick={() => setRunning((r) => !r)}>
              {running ? (
                <>
                  <Pause className="h-4 w-4" /> Pause
                </>
              ) : (
                <>
                  <Play className="h-4 w-4" /> Start Timer
                </>
              )}
            </Button>
            <Button
              size="lg"
              variant="outline"
              onClick={() => {
                setRunning(false);
                setSecondsLeft(durations[mode] * 60);
              }}
            >
              <RotateCcw className="h-4 w-4" /> Reset
            </Button>
            <Button
              size="lg"
              variant="secondary"
              onClick={() => {
                setRunning(false);
                recordSession(durations[mode]);
              }}
            >
              <CheckCircle2 className="h-4 w-4" /> Log Completed Session
            </Button>
          </div>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle>Focus History</CardTitle>
            <CardDescription>
              Daily study duration today: <strong>{todayFocusMins} minutes</strong>
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5 max-h-[440px] overflow-y-auto">
            {sessions.map((s) => (
              <div key={s.id} className="flex items-center justify-between rounded-xl border border-border p-3 text-xs">
                <div className="min-w-0">
                  <p className="font-semibold truncate">{s.task_title}</p>
                  <p className="text-muted-foreground">
                    {s.subject_name} • {new Date(s.started_at).toLocaleString()}
                  </p>
                </div>
                <Badge>{s.duration_minutes}m</Badge>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
