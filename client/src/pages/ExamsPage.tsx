import React, { useEffect, useState } from 'react';
import { GraduationCap, Plus, Sparkles } from 'lucide-react';
import { Difficulty, Exam, ExamTopic, PrepStatus } from '@campuspilot/shared';
import { apiRequest } from '../lib/api';
import { fromLocalInputValue, toLocalInputValue } from '../lib/utils';
import { Button } from '../components/ui/button';
import { Modal } from '../components/ui/modal';
import {
  Badge,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Label,
  Textarea,
} from '../components/ui/primitives';

export function ExamsPage() {
  const [exams, setExams] = useState<Exam[]>([]);
  const [topics, setTopics] = useState<ExamTopic[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [planNotice, setPlanNotice] = useState('');
  const [form, setForm] = useState({
    subject_name: '',
    title: '',
    exam_date: toLocalInputValue(new Date(Date.now() + 86400000 * 7)),
    venue: '',
    syllabus_summary: '',
    available_daily_minutes: 90,
    difficulty: 'medium' as Difficulty,
    chapters_text: 'Chapter 1: Core Concepts\nChapter 2: Weak Problem Areas',
  });

  const load = async () => {
    const res = await apiRequest<{ exams: Exam[]; topics: ExamTopic[] }>('/api/exams');
    setExams(res.exams);
    setTopics(res.topics);
  };

  useEffect(() => {
    load();
  }, []);

  const handleCreateExam = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedTopics = form.chapters_text
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
      .map((title) => ({
        title,
        difficulty: form.difficulty,
        is_weak: title.toLowerCase().includes('weak'),
        estimated_minutes: 60,
      }));

    await apiRequest('/api/exams', {
      method: 'POST',
      body: JSON.stringify({
        subject_name: form.subject_name,
        title: form.title,
        exam_date: fromLocalInputValue(form.exam_date),
        venue: form.venue,
        syllabus_summary: form.syllabus_summary,
        available_daily_minutes: Number(form.available_daily_minutes),
        difficulty: form.difficulty,
        topics: parsedTopics,
      }),
    });
    setModalOpen(false);
    load();
  };

  const handleGeneratePrepPlan = async (examId: string) => {
    const res = await apiRequest<{ summary: string }>(`/api/exams/${examId}/generate-plan`, {
      method: 'POST',
    });
    setPlanNotice(res.summary);
  };

  const handleTopicStatus = async (topicId: string, status: PrepStatus) => {
    await apiRequest(`/api/exam-topics/${topicId}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    load();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold flex items-center gap-2">
            <GraduationCap className="h-6 w-6 text-indigo-600" />
            Examination Preparation Planner
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Distribute syllabus chapters, weak topics, practice sets, and mock tests across your days.
          </p>
        </div>
        <Button size="sm" onClick={() => setModalOpen(true)}>
          <Plus className="h-3.5 w-3.5" /> Add Examination
        </Button>
      </div>

      {planNotice && (
        <div className="rounded-xl border border-indigo-500/30 bg-indigo-500/5 p-3 text-xs text-indigo-700 dark:text-indigo-300">
          {planNotice} Added study & mock sessions directly to your Weekly Calendar.
        </div>
      )}

      <div className="grid lg:grid-cols-2 gap-6">
        {exams.map((exam) => {
          const examTopics = topics.filter((t) => t.exam_id === exam.id);
          const doneCount = examTopics.filter(
            (t) => t.status === 'revised' || t.status === 'mastered'
          ).length;
          const pct = examTopics.length > 0 ? Math.round((doneCount / examTopics.length) * 100) : 0;

          return (
            <Card key={exam.id}>
              <CardHeader className="flex flex-row items-start justify-between gap-3">
                <div>
                  <CardTitle>{exam.title}</CardTitle>
                  <CardDescription>
                    {exam.subject_name} • {new Date(exam.exam_date).toLocaleString()} •{' '}
                    {exam.venue || 'Venue TBD'}
                  </CardDescription>
                </div>
                <Button size="sm" onClick={() => handleGeneratePrepPlan(exam.id)}>
                  <Sparkles className="h-3.5 w-3.5" /> Generate Prep Plan
                </Button>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="text-muted-foreground">Preparation Progress</span>
                    <span className="font-semibold">{pct}%</span>
                  </div>
                  <div className="h-2 rounded-full bg-secondary overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-indigo-600 to-violet-600 rounded-full"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>

                {exam.syllabus_summary && (
                  <p className="text-xs text-muted-foreground">{exam.syllabus_summary}</p>
                )}

                <div className="space-y-2">
                  {examTopics.map((t) => (
                    <div
                      key={t.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-border p-2.5 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-medium truncate">{t.title}</p>
                        <div className="flex items-center gap-1.5 mt-1">
                          {t.is_weak && (
                            <Badge className="bg-rose-100 text-rose-700 border-rose-200 text-[10px]">
                              Weak Topic
                            </Badge>
                          )}
                          <span className="text-muted-foreground">{t.estimated_minutes}m</span>
                        </div>
                      </div>
                      <select
                        className="h-7 rounded-md border border-input bg-background px-2 text-xs"
                        value={t.status}
                        onChange={(e) => handleTopicStatus(t.id, e.target.value as PrepStatus)}
                      >
                        <option value="not_started">Not Started</option>
                        <option value="in_progress">In Progress</option>
                        <option value="revised">Revised</option>
                        <option value="mastered">Mastered</option>
                      </select>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Add Examination">
        <form onSubmit={handleCreateExam} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>Subject</Label>
              <Input
                required
                value={form.subject_name}
                onChange={(e) => setForm({ ...form, subject_name: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label>Exam Title</Label>
              <Input
                required
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>Exam Date & Time</Label>
              <Input
                type="datetime-local"
                required
                value={form.exam_date}
                onChange={(e) => setForm({ ...form, exam_date: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label>Venue</Label>
              <Input
                value={form.venue}
                onChange={(e) => setForm({ ...form, venue: e.target.value })}
              />
            </div>
          </div>
          <div className="space-y-1">
            <Label>Syllabus Topics (one per line)</Label>
            <Textarea
              rows={4}
              value={form.chapters_text}
              onChange={(e) => setForm({ ...form, chapters_text: e.target.value })}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Save Examination</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
