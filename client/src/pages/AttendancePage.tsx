import React, { useEffect, useState } from 'react';
import { Check, Clock, X } from 'lucide-react';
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
} from '../components/ui/primitives';

interface AttendanceSubject {
  subject_id: string;
  subject_name: string;
  code: string;
  color: string;
  total_lectures: number;
  attended_lectures: number;
  missed_lectures: number;
  current_percentage: number;
  required_percentage: number;
  status: 'safe' | 'borderline' | 'at_risk' | 'no_data';
  lectures_needed_for_target: number;
  safe_bunks_available: number;
  explanation: string;
}

export function AttendancePage() {
  const [subjects, setSubjects] = useState<AttendanceSubject[]>([]);

  const load = async () => {
    const res = await apiRequest<{ subjects: AttendanceSubject[] }>('/api/attendance');
    setSubjects(res.subjects);
  };

  useEffect(() => {
    load();
  }, []);

  const mark = async (subject_id: string, status: 'present' | 'absent' | 'cancelled') => {
    const res = await apiRequest<{ subjects: AttendanceSubject[] }>('/api/attendance/mark', {
      method: 'POST',
      body: JSON.stringify({ subject_id, status }),
    });
    setSubjects(res.subjects);
  };

  const updateThreshold = async (subject_id: string, required_attendance_pct: number) => {
    const res = await apiRequest<{ subjects: AttendanceSubject[] }>(`/api/subjects/${subject_id}`, {
      method: 'PATCH',
      body: JSON.stringify({ required_attendance_pct }),
    });
    setSubjects(res.subjects);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold flex items-center gap-2">
          <Clock className="h-6 w-6 text-indigo-600" />
          Attendance Tracker & Safe-Skip Calculator
        </h1>
        <p className="text-sm text-muted-foreground mt-1">
          Configure minimum requirements per subject and inspect exact catch-up or safe-miss counts.
        </p>
      </div>

      <div className="grid md:grid-cols-2 gap-5">
        {subjects.map((s) => (
          <Card key={s.subject_id}>
            <CardHeader className="flex flex-row items-start justify-between gap-3">
              <div>
                <CardTitle>{s.subject_name}</CardTitle>
                <CardDescription>
                  {s.code} • Attended {s.attended_lectures}/{s.total_lectures} lectures ({s.missed_lectures}{' '}
                  missed)
                </CardDescription>
              </div>
              <Badge
                className={
                  s.status === 'at_risk'
                    ? 'bg-rose-100 text-rose-700 border-rose-300'
                    : s.status === 'borderline'
                      ? 'bg-amber-100 text-amber-800 border-amber-300'
                      : 'bg-emerald-100 text-emerald-700 border-emerald-300'
                }
              >
                {s.current_percentage}%
              </Badge>
            </CardHeader>

            <CardContent className="space-y-4">
              <div className="h-2.5 rounded-full bg-secondary overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${
                    s.status === 'at_risk'
                      ? 'bg-rose-500'
                      : s.status === 'borderline'
                        ? 'bg-amber-500'
                        : 'bg-emerald-500'
                  }`}
                  style={{ width: `${Math.min(100, s.current_percentage)}%` }}
                />
              </div>

              <p className="text-xs rounded-xl bg-secondary/70 p-3 text-foreground/90">
                {s.explanation}
              </p>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs">
                  <span className="text-muted-foreground">Min %:</span>
                  <Input
                    type="number"
                    min={0}
                    max={100}
                    className="w-20 h-8 text-xs"
                    defaultValue={s.required_percentage}
                    onBlur={(e) => updateThreshold(s.subject_id, Number(e.target.value))}
                  />
                </div>
                <div className="flex gap-2">
                  <Button size="sm" onClick={() => mark(s.subject_id, 'present')}>
                    <Check className="h-3.5 w-3.5" /> Attended
                  </Button>
                  <Button size="sm" variant="destructive" onClick={() => mark(s.subject_id, 'absent')}>
                    <X className="h-3.5 w-3.5" /> Missed
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
