import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, Sparkles, Trash2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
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

export function OnboardingPage() {
  const { user, refreshUser } = useAuth();
  const navigate = useNavigate();

  const [fullName, setFullName] = useState(user?.full_name || '');
  const [university, setUniversity] = useState('');
  const [degree, setDegree] = useState('B.Tech Computer Science');
  const [semester, setSemester] = useState('Semester 5');
  const [academicGoals, setAcademicGoals] = useState('');
  const [wakeTime, setWakeTime] = useState('07:00');
  const [sleepTime, setSleepTime] = useState('23:30');
  const [studyStart, setStudyStart] = useState('18:00');
  const [studyEnd, setStudyEnd] = useState('22:30');
  const [dailyHours, setDailyHours] = useState(4);
  const [sessionMin, setSessionMin] = useState(50);
  const [subjects, setSubjects] = useState([
    { name: 'Data Structures and Algorithms', code: 'CS301', faculty_name: '', required_attendance_pct: 75 },
    { name: 'Database Management Systems', code: 'CS302', faculty_name: '', required_attendance_pct: 75 },
  ]);
  const [clubs, setClubs] = useState([{ name: 'IEEE Student Branch', role: 'Member' }]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      await apiRequest('/api/auth/onboarding', {
        method: 'POST',
        body: JSON.stringify({
          full_name: fullName,
          university,
          degree,
          semester,
          academic_goals: academicGoals,
          wake_time: wakeTime,
          sleep_time: sleepTime,
          preferred_study_start: studyStart,
          preferred_study_end: studyEnd,
          daily_study_hours_target: Number(dailyHours),
          study_session_duration_min: Number(sessionMin),
          timezone: 'Asia/Kolkata',
          subjects: subjects.filter((s) => s.name.trim()),
          clubs: clubs.filter((c) => c.name.trim()),
        }),
      });
      await refreshUser();
      navigate('/dashboard');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save onboarding preferences');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen py-10 px-4 bg-background">
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 flex items-center justify-center text-white">
            <Sparkles className="h-5 w-5" />
          </div>
          <div>
            <h1 className="font-display text-2xl font-bold">Personalise CampusPilot AI</h1>
            <p className="text-sm text-muted-foreground">
              Your schedule, sleep protection, and AI recommendations adapt to these preferences.
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-6">
          {error && (
            <div className="rounded-xl border border-rose-300 bg-rose-50 dark:bg-rose-950/40 p-3 text-sm text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}

          <Card>
            <CardHeader>
              <CardTitle>Academic Profile</CardTitle>
              <CardDescription>Tell us about your degree and semester goals.</CardDescription>
            </CardHeader>
            <CardContent className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label>Student Name</Label>
                <Input required value={fullName} onChange={(e) => setFullName(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label>University / College</Label>
                <Input
                  required
                  placeholder="e.g. NIT Surathkal"
                  value={university}
                  onChange={(e) => setUniversity(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Degree & Major</Label>
                <Input required value={degree} onChange={(e) => setDegree(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label>Current Semester</Label>
                <Input required value={semester} onChange={(e) => setSemester(e.target.value)} />
              </div>
              <div className="sm:col-span-2 space-y-1.5">
                <Label>Academic Goals</Label>
                <Textarea
                  placeholder="e.g. Score 9.0 SGPA, finish ML project early, maintain 80% attendance"
                  value={academicGoals}
                  onChange={(e) => setAcademicGoals(e.target.value)}
                />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Daily Rhythm & Study Preferences</CardTitle>
              <CardDescription>Used to guard sleep and prioritize your peak study window.</CardDescription>
            </CardHeader>
            <CardContent className="grid sm:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <Label>Wake-up Time</Label>
                <Input type="time" value={wakeTime} onChange={(e) => setWakeTime(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label>Sleep Time</Label>
                <Input type="time" value={sleepTime} onChange={(e) => setSleepTime(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label>Daily Study Target (hrs)</Label>
                <Input
                  type="number"
                  min={1}
                  max={14}
                  value={dailyHours}
                  onChange={(e) => setDailyHours(Number(e.target.value))}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Preferred Study Start</Label>
                <Input type="time" value={studyStart} onChange={(e) => setStudyStart(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label>Preferred Study End</Label>
                <Input type="time" value={studyEnd} onChange={(e) => setStudyEnd(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label>Session Duration (min)</Label>
                <Input
                  type="number"
                  min={20}
                  max={120}
                  value={sessionMin}
                  onChange={(e) => setSessionMin(Number(e.target.value))}
                />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle>Enrolled Subjects</CardTitle>
                <CardDescription>Add your courses and minimum attendance requirement.</CardDescription>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  setSubjects((prev) => [
                    ...prev,
                    { name: '', code: '', faculty_name: '', required_attendance_pct: 75 },
                  ])
                }
              >
                <Plus className="h-3.5 w-3.5" /> Add Subject
              </Button>
            </CardHeader>
            <CardContent className="space-y-3">
              {subjects.map((subj, idx) => (
                <div key={idx} className="grid sm:grid-cols-12 gap-2 items-center">
                  <Input
                    className="sm:col-span-5"
                    placeholder="Subject Name"
                    value={subj.name}
                    onChange={(e) =>
                      setSubjects((prev) =>
                        prev.map((s, i) => (i === idx ? { ...s, name: e.target.value } : s))
                      )
                    }
                  />
                  <Input
                    className="sm:col-span-3"
                    placeholder="Code (CS301)"
                    value={subj.code}
                    onChange={(e) =>
                      setSubjects((prev) =>
                        prev.map((s, i) => (i === idx ? { ...s, code: e.target.value } : s))
                      )
                    }
                  />
                  <Input
                    className="sm:col-span-3"
                    type="number"
                    placeholder="Min %"
                    value={subj.required_attendance_pct}
                    onChange={(e) =>
                      setSubjects((prev) =>
                        prev.map((s, i) =>
                          i === idx ? { ...s, required_attendance_pct: Number(e.target.value) } : s
                        )
                      )
                    }
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="sm:col-span-1"
                    onClick={() =>
                      subjects.length > 1 &&
                      setSubjects((prev) => prev.filter((_, i) => i !== idx))
                    }
                  >
                    <Trash2 className="h-4 w-4 text-muted-foreground" />
                  </Button>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle>Club Memberships</CardTitle>
                <CardDescription>Optional clubs or student organizations.</CardDescription>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setClubs((prev) => [...prev, { name: '', role: 'Member' }])}
              >
                <Plus className="h-3.5 w-3.5" /> Add Club
              </Button>
            </CardHeader>
            <CardContent className="space-y-3">
              {clubs.map((club, idx) => (
                <div key={idx} className="grid sm:grid-cols-12 gap-2 items-center">
                  <Input
                    className="sm:col-span-6"
                    placeholder="Club Name"
                    value={club.name}
                    onChange={(e) =>
                      setClubs((prev) =>
                        prev.map((c, i) => (i === idx ? { ...c, name: e.target.value } : c))
                      )
                    }
                  />
                  <Input
                    className="sm:col-span-5"
                    placeholder="Your Role"
                    value={club.role}
                    onChange={(e) =>
                      setClubs((prev) =>
                        prev.map((c, i) => (i === idx ? { ...c, role: e.target.value } : c))
                      )
                    }
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="sm:col-span-1"
                    onClick={() => setClubs((prev) => prev.filter((_, i) => i !== idx))}
                  >
                    <Trash2 className="h-4 w-4 text-muted-foreground" />
                  </Button>
                </div>
              ))}
            </CardContent>
          </Card>

          <div className="flex justify-end gap-3">
            <Button type="submit" size="lg" disabled={saving}>
              {saving ? 'Saving Preferences...' : 'Complete Setup & Open Dashboard'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
