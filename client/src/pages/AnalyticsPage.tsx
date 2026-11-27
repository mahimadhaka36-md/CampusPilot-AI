import React, { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BarChart3 } from 'lucide-react';
import { apiRequest } from '../lib/api';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '../components/ui/primitives';

interface AnalyticsPayload {
  analytics: {
    weeklyCompletionRate: number;
    totalFocusMinutes: number;
    missedDeadlines: number;
    streakDays: number;
    subjectStudyHours: Array<{
      subject: string;
      plannedHours: number;
      actualHours: number;
      color: string;
    }>;
    timeDistribution: Array<{ name: string; value: number; color: string }>;
    dailyTrends: Array<{
      day: string;
      plannedHours: number;
      focusMinutes: number;
      completedCount: number;
    }>;
    attendanceTrends: Array<{ subject: string; current: number; required: number }>;
  };
}

export function AnalyticsPage() {
  const [data, setData] = useState<AnalyticsPayload['analytics'] | null>(null);

  useEffect(() => {
    apiRequest<AnalyticsPayload>('/api/dashboard').then((res) => setData(res.analytics));
  }, []);

  if (!data) {
    return <div className="text-sm text-muted-foreground p-6">Loading analytics...</div>;
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold flex items-center gap-2">
          <BarChart3 className="h-6 w-6 text-indigo-600" />
          Productivity & Academic Analytics
        </h1>
        <p className="text-sm text-muted-foreground mt-1">
          Computed live from your stored assignments, calendar blocks, focus sessions, and attendance records.
        </p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-5">
          <p className="text-xs text-muted-foreground">Weekly Completion Rate</p>
          <p className="text-3xl font-bold mt-1">{data.weeklyCompletionRate}%</p>
        </Card>
        <Card className="p-5">
          <p className="text-xs text-muted-foreground">Logged Deep Focus</p>
          <p className="text-3xl font-bold mt-1">{data.totalFocusMinutes} min</p>
        </Card>
        <Card className="p-5">
          <p className="text-xs text-muted-foreground">Overdue / Missed Deadlines</p>
          <p className="text-3xl font-bold mt-1">{data.missedDeadlines}</p>
        </Card>
        <Card className="p-5">
          <p className="text-xs text-muted-foreground">Productivity Streak</p>
          <p className="text-3xl font-bold mt-1">
            {data.streakDays} {data.streakDays === 1 ? 'day' : 'days'}
          </p>
        </Card>
      </div>

      <div className="grid lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <CardTitle>Subject-wise Planned vs. Actual Study Hours</CardTitle>
            <CardDescription>Compares scheduled blocks against logged completions</CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.subjectStudyHours}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                <XAxis dataKey="subject" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend />
                <Bar dataKey="plannedHours" name="Planned (h)" fill="#6366f1" radius={[6, 6, 0, 0]} />
                <Bar dataKey="actualHours" name="Actual (h)" fill="#10b981" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Academic vs. Extracurricular Distribution</CardTitle>
            <CardDescription>Hours across Academics, Clubs, and Personal Rest</CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={data.timeDistribution}
                  dataKey="value"
                  nameKey="name"
                  innerRadius={55}
                  outerRadius={90}
                  paddingAngle={4}
                >
                  {data.timeDistribution.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Daily Focus & Planned Hours Trend</CardTitle>
            <CardDescription>Rolling 7-day productivity momentum</CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data.dailyTrends}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                <XAxis dataKey="day" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend />
                <Line
                  type="monotone"
                  dataKey="focusMinutes"
                  name="Focus (min)"
                  stroke="#8b5cf6"
                  strokeWidth={2.5}
                />
                <Line
                  type="monotone"
                  dataKey="plannedHours"
                  name="Planned (h)"
                  stroke="#0ea5e9"
                  strokeWidth={2}
                />
              </LineChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Subject Attendance vs. Required Minimum</CardTitle>
            <CardDescription>Current attendance % compared against configured threshold</CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.attendanceTrends}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                <XAxis dataKey="subject" tick={{ fontSize: 11 }} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend />
                <Bar dataKey="current" name="Current %" fill="#6366f1" radius={[6, 6, 0, 0]} />
                <Bar dataKey="required" name="Required %" fill="#f59e0b" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
