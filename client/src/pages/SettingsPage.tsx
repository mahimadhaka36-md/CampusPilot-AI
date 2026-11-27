import React, { useState } from 'react';
import { CheckCircle2, Settings } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { apiRequest } from '../lib/api';
import { Button } from '../components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Label,
  Textarea,
} from '../components/ui/primitives';

export function SettingsPage() {
  const { user, preferences, refreshUser } = useAuth();
  const { theme, toggleTheme } = useTheme();

  const [fullName, setFullName] = useState(user?.full_name || '');
  const [university, setUniversity] = useState(user?.university || '');
  const [degree, setDegree] = useState(user?.degree || '');
  const [semester, setSemester] = useState(user?.semester || '');
  const [goals, setGoals] = useState(user?.academic_goals || '');

  const [timezone, setTimezone] = useState(preferences?.timezone || 'Asia/Kolkata');
  const [wakeTime, setWakeTime] = useState(preferences?.wake_time || '07:00');
  const [sleepTime, setSleepTime] = useState(preferences?.sleep_time || '23:30');
  const [studyStart, setStudyStart] = useState(preferences?.preferred_study_start || '18:00');
  const [studyEnd, setStudyEnd] = useState(preferences?.preferred_study_end || '22:30');
  const [dailyHours, setDailyHours] = useState(preferences?.daily_study_hours_target || 4);
  const [sessionMin, setSessionMin] = useState(preferences?.study_session_duration_min || 50);
  const [saved, setSaved] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaved(false);
    await Promise.all([
      apiRequest('/api/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          full_name: fullName,
          university,
          degree,
          semester,
          academic_goals: goals,
        }),
      }),
      apiRequest('/api/preferences', {
        method: 'PATCH',
        body: JSON.stringify({
          timezone,
          wake_time: wakeTime,
          sleep_time: sleepTime,
          preferred_study_start: studyStart,
          preferred_study_end: studyEnd,
          daily_study_hours_target: Number(dailyHours),
          study_session_duration_min: Number(sessionMin),
        }),
      }),
    ]);
    await refreshUser();
    setSaved(true);
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold flex items-center gap-2">
            <Settings className="h-6 w-6 text-indigo-600" />
            Settings & Schedule Preferences
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Configure timezone, sleep boundaries, study windows, and theme appearance.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={toggleTheme}>
          Theme: {theme === 'dark' ? 'Dark' : 'Light'}
        </Button>
      </div>

      {saved && (
        <div className="rounded-xl border border-emerald-300 bg-emerald-50 dark:bg-emerald-950/30 p-3 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4" /> Preferences saved and synced.
        </div>
      )}

      <form onSubmit={handleSave} className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>Student Profile</CardTitle>
          </CardHeader>
          <CardContent className="grid sm:grid-cols-2 gap-4">
            <div className="space-y-1">
              <Label>Full Name</Label>
              <Input value={fullName} onChange={(e) => setFullName(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>University</Label>
              <Input value={university} onChange={(e) => setUniversity(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>Degree</Label>
              <Input value={degree} onChange={(e) => setDegree(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>Semester</Label>
              <Input value={semester} onChange={(e) => setSemester(e.target.value)} />
            </div>
            <div className="sm:col-span-2 space-y-1">
              <Label>Academic Goals</Label>
              <Textarea value={goals} onChange={(e) => setGoals(e.target.value)} />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Timezone & Scheduling Boundaries</CardTitle>
            <CardDescription>Default timezone is Asia/Kolkata.</CardDescription>
          </CardHeader>
          <CardContent className="grid sm:grid-cols-3 gap-4">
            <div className="space-y-1">
              <Label>Timezone</Label>
              <select
                className="flex h-9 w-full rounded-lg border border-input bg-background px-3 text-sm"
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
              >
                <option value="Asia/Kolkata">Asia/Kolkata (IST)</option>
                <option value="UTC">UTC</option>
                <option value="America/New_York">America/New_York</option>
                <option value="America/Los_Angeles">America/Los_Angeles</option>
                <option value="Europe/London">Europe/London</option>
                <option value="Asia/Singapore">Asia/Singapore</option>
              </select>
            </div>
            <div className="space-y-1">
              <Label>Wake-up Time</Label>
              <Input type="time" value={wakeTime} onChange={(e) => setWakeTime(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>Sleep Time</Label>
              <Input type="time" value={sleepTime} onChange={(e) => setSleepTime(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>Preferred Study Start</Label>
              <Input type="time" value={studyStart} onChange={(e) => setStudyStart(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>Preferred Study End</Label>
              <Input type="time" value={studyEnd} onChange={(e) => setStudyEnd(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>Session Duration (min)</Label>
              <Input
                type="number"
                min={15}
                max={180}
                value={sessionMin}
                onChange={(e) => setSessionMin(Number(e.target.value))}
              />
            </div>
            <div className="space-y-1">
              <Label>Daily Study Target (hrs)</Label>
              <Input
                type="number"
                min={1}
                max={16}
                value={dailyHours}
                onChange={(e) => setDailyHours(Number(e.target.value))}
              />
            </div>
          </CardContent>
        </Card>

        <div className="flex justify-end">
          <Button type="submit" size="lg">
            Save Settings
          </Button>
        </div>
      </form>
    </div>
  );
}
