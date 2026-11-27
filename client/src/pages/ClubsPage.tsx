import React, { useEffect, useState } from 'react';
import { AlertTriangle, Plus, Users } from 'lucide-react';
import { Club, ClubTask, Priority, ScheduleConflict } from '@campuspilot/shared';
import { apiRequest } from '../lib/api';
import { fromLocalInputValue, PRIORITY_BADGE, toLocalInputValue } from '../lib/utils';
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

export function ClubsPage() {
  const [clubs, setClubs] = useState<Club[]>([]);
  const [tasks, setTasks] = useState<ClubTask[]>([]);
  const [conflicts, setConflicts] = useState<ScheduleConflict[]>([]);
  const [clubModal, setClubModal] = useState(false);
  const [taskModal, setTaskModal] = useState(false);

  const [clubForm, setClubForm] = useState({ name: '', role: 'Member', description: '' });
  const [taskForm, setTaskForm] = useState({
    club_id: '',
    title: '',
    task_type: 'meeting' as ClubTask['task_type'],
    start_time: toLocalInputValue(new Date(Date.now() + 3600000 * 3)),
    end_time: toLocalInputValue(new Date(Date.now() + 3600000 * 4)),
    location: '',
    priority: 'medium' as Priority,
    notes: '',
  });

  const load = async () => {
    const res = await apiRequest<{
      clubs: Club[];
      tasks: ClubTask[];
      conflicts: ScheduleConflict[];
    }>('/api/clubs');
    setClubs(res.clubs);
    setTasks(res.tasks);
    setConflicts(res.conflicts);
    if (res.clubs[0] && !taskForm.club_id) {
      setTaskForm((prev) => ({ ...prev, club_id: res.clubs[0].id }));
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleAddClub = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiRequest('/api/clubs', { method: 'POST', body: JSON.stringify(clubForm) });
    setClubModal(false);
    load();
  };

  const handleAddTask = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiRequest('/api/club-tasks', {
      method: 'POST',
      body: JSON.stringify({
        ...taskForm,
        start_time: fromLocalInputValue(taskForm.start_time),
        end_time: fromLocalInputValue(taskForm.end_time),
      }),
    });
    setTaskModal(false);
    load();
  };

  const handleResolveConflict = async (eventId: string, proposedStart?: string, proposedEnd?: string) => {
    await apiRequest('/api/conflicts/resolve', {
      method: 'POST',
      body: JSON.stringify({ event_id: eventId, proposed_start: proposedStart, proposed_end: proposedEnd }),
    });
    load();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold flex items-center gap-2">
            <Users className="h-6 w-6 text-violet-600" />
            Club & Event Management
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Coordinate meetings, event prep, duties, and recruitment without clashing with lectures or exams.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => setClubModal(true)}>
            <Plus className="h-3.5 w-3.5" /> Add Club
          </Button>
          <Button size="sm" onClick={() => setTaskModal(true)} disabled={clubs.length === 0}>
            <Plus className="h-3.5 w-3.5" /> Add Club Commitment
          </Button>
        </div>
      </div>

      {conflicts.length > 0 && (
        <Card className="border-rose-300 bg-rose-50/40 dark:bg-rose-950/20">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm flex items-center gap-2 text-rose-700 dark:text-rose-300">
              <AlertTriangle className="h-4 w-4" /> Academic vs. Club Conflict Detected
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {conflicts.map((c) => (
              <div key={c.id} className="rounded-xl border border-border bg-card p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold">{c.title}</p>
                  <p className="text-xs text-muted-foreground">{c.description}</p>
                </div>
                {c.suggested_resolutions[0] && (
                  <Button
                    size="sm"
                    onClick={() =>
                      handleResolveConflict(
                        c.suggested_resolutions[0].event_id,
                        c.suggested_resolutions[0].proposed_start,
                        c.suggested_resolutions[0].proposed_end
                      )
                    }
                  >
                    {c.suggested_resolutions[0].label}
                  </Button>
                )}
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <div className="grid md:grid-cols-3 gap-4">
        {clubs.map((club) => (
          <Card key={club.id}>
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle>{club.name}</CardTitle>
                <Badge>{club.role}</Badge>
              </div>
              <CardDescription>{club.description || 'Student organization'}</CardDescription>
            </CardHeader>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Club Meetings, Duties & Event Tasks ({tasks.length})</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {tasks.map((t) => (
            <div key={t.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-border p-3.5">
              <div>
                <div className="flex items-center gap-2">
                  <p className="text-sm font-semibold">{t.title}</p>
                  <Badge variant="outline">{t.task_type.replace('_', ' ')}</Badge>
                  <Badge className={PRIORITY_BADGE[t.priority]}>{t.priority}</Badge>
                </div>
                <p className="text-xs text-muted-foreground mt-1">
                  {t.club_name} • {new Date(t.start_time).toLocaleString()} –{' '}
                  {new Date(t.end_time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  {t.location ? ` • ${t.location}` : ''}
                </p>
              </div>
              <select
                className="h-8 rounded-md border border-input bg-background px-2 text-xs"
                value={t.status}
                onChange={async (e) => {
                  await apiRequest(`/api/club-tasks/${t.id}`, {
                    method: 'PATCH',
                    body: JSON.stringify({ status: e.target.value }),
                  });
                  load();
                }}
              >
                <option value="pending">Pending</option>
                <option value="in_progress">In Progress</option>
                <option value="completed">Completed</option>
              </select>
            </div>
          ))}
        </CardContent>
      </Card>

      <Modal open={clubModal} onClose={() => setClubModal(false)} title="Add Club">
        <form onSubmit={handleAddClub} className="space-y-3">
          <div className="space-y-1">
            <Label>Club Name</Label>
            <Input
              required
              value={clubForm.name}
              onChange={(e) => setClubForm({ ...clubForm, name: e.target.value })}
            />
          </div>
          <div className="space-y-1">
            <Label>Your Role</Label>
            <Input
              required
              value={clubForm.role}
              onChange={(e) => setClubForm({ ...clubForm, role: e.target.value })}
            />
          </div>
          <div className="space-y-1">
            <Label>Description</Label>
            <Textarea
              value={clubForm.description}
              onChange={(e) => setClubForm({ ...clubForm, description: e.target.value })}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setClubModal(false)}>Cancel</Button>
            <Button type="submit">Save Club</Button>
          </div>
        </form>
      </Modal>

      <Modal open={taskModal} onClose={() => setTaskModal(false)} title="Add Club Commitment">
        <form onSubmit={handleAddTask} className="space-y-3">
          <div className="space-y-1">
            <Label>Club</Label>
            <select
              className="flex h-9 w-full rounded-lg border border-input bg-background px-3 text-sm"
              value={taskForm.club_id}
              onChange={(e) => setTaskForm({ ...taskForm, club_id: e.target.value })}
            >
              {clubs.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <Label>Title</Label>
            <Input
              required
              value={taskForm.title}
              onChange={(e) => setTaskForm({ ...taskForm, title: e.target.value })}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>Type</Label>
              <select
                className="flex h-9 w-full rounded-lg border border-input bg-background px-3 text-sm"
                value={taskForm.task_type}
                onChange={(e) =>
                  setTaskForm({ ...taskForm, task_type: e.target.value as ClubTask['task_type'] })
                }
              >
                <option value="meeting">Meeting</option>
                <option value="event_deadline">Event Deadline</option>
                <option value="event_prep">Event Prep</option>
                <option value="duty">Duty Schedule</option>
                <option value="recruitment">Recruitment</option>
                <option value="responsibility">Responsibility</option>
              </select>
            </div>
            <div className="space-y-1">
              <Label>Location</Label>
              <Input
                value={taskForm.location}
                onChange={(e) => setTaskForm({ ...taskForm, location: e.target.value })}
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>Start</Label>
              <Input
                type="datetime-local"
                value={taskForm.start_time}
                onChange={(e) => setTaskForm({ ...taskForm, start_time: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label>End</Label>
              <Input
                type="datetime-local"
                value={taskForm.end_time}
                onChange={(e) => setTaskForm({ ...taskForm, end_time: e.target.value })}
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setTaskModal(false)}>Cancel</Button>
            <Button type="submit">Add to Club & Calendar</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
