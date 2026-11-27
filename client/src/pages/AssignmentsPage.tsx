import React, { useEffect, useState } from 'react';
import { Kanban, List, Plus, Trash2 } from 'lucide-react';
import { Assignment, AssignmentStatus, Priority } from '@campuspilot/shared';
import { apiRequest } from '../lib/api';
import { formatTimeRemaining, fromLocalInputValue, PRIORITY_BADGE, toLocalInputValue } from '../lib/utils';
import { Button } from '../components/ui/button';
import { Modal } from '../components/ui/modal';
import {
  Badge,
  Card,
  CardContent,
  Input,
  Label,
  Textarea,
} from '../components/ui/primitives';

const COLUMNS: Array<{ status: AssignmentStatus; label: string }> = [
  { status: 'pending', label: 'Pending' },
  { status: 'in_progress', label: 'In Progress' },
  { status: 'overdue', label: 'Overdue' },
  { status: 'completed', label: 'Completed' },
];

export function AssignmentsPage() {
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [view, setView] = useState<'kanban' | 'list'>('kanban');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Assignment | null>(null);
  const [form, setForm] = useState({
    title: '',
    subject_name: '',
    description: '',
    deadline: toLocalInputValue(new Date(Date.now() + 86400000 * 2)),
    estimated_minutes: 90,
    priority: 'high' as Priority,
    attachment_name: '',
  });

  const load = async () => {
    const res = await apiRequest<{ assignments: Assignment[] }>('/api/assignments');
    setAssignments(res.assignments);
  };

  useEffect(() => {
    load();
  }, []);

  const openCreate = () => {
    setEditing(null);
    setForm({
      title: '',
      subject_name: '',
      description: '',
      deadline: toLocalInputValue(new Date(Date.now() + 86400000 * 2)),
      estimated_minutes: 90,
      priority: 'high',
      attachment_name: '',
    });
    setModalOpen(true);
  };

  const openEdit = (a: Assignment) => {
    setEditing(a);
    setForm({
      title: a.title,
      subject_name: a.subject_name,
      description: a.description,
      deadline: toLocalInputValue(a.deadline),
      estimated_minutes: a.estimated_minutes,
      priority: a.priority,
      attachment_name: a.attachment_name || '',
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      ...form,
      deadline: fromLocalInputValue(form.deadline),
      estimated_minutes: Number(form.estimated_minutes),
      attachment_name: form.attachment_name || null,
    };
    if (editing) {
      await apiRequest(`/api/assignments/${editing.id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
    } else {
      await apiRequest('/api/assignments', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    }
    setModalOpen(false);
    load();
  };

  const handleStatusChange = async (id: string, status: AssignmentStatus) => {
    await apiRequest(`/api/assignments/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    load();
  };

  const handleDelete = async (id: string) => {
    await apiRequest(`/api/assignments/${id}`, { method: 'DELETE' });
    load();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold">Assignments & Deadlines</h1>
          <p className="text-sm text-muted-foreground">
            Manage coursework across Kanban and List views with automatic urgency indicators.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-lg border border-border p-0.5 bg-secondary/40">
            <Button
              variant={view === 'kanban' ? 'default' : 'ghost'}
              size="sm"
              onClick={() => setView('kanban')}
            >
              <Kanban className="h-3.5 w-3.5" /> Kanban
            </Button>
            <Button
              variant={view === 'list' ? 'default' : 'ghost'}
              size="sm"
              onClick={() => setView('list')}
            >
              <List className="h-3.5 w-3.5" /> List
            </Button>
          </div>
          <Button size="sm" onClick={openCreate}>
            <Plus className="h-3.5 w-3.5" /> New Assignment
          </Button>
        </div>
      </div>

      {view === 'kanban' ? (
        <div className="grid md:grid-cols-2 xl:grid-cols-4 gap-4">
          {COLUMNS.map((col) => {
            const colItems = assignments.filter((a) => a.status === col.status);
            return (
              <div key={col.status} className="rounded-2xl border border-border bg-secondary/30 p-3 space-y-3">
                <div className="flex items-center justify-between px-1">
                  <span className="text-xs font-semibold uppercase tracking-wider">{col.label}</span>
                  <Badge variant="outline">{colItems.length}</Badge>
                </div>
                <div className="space-y-2.5">
                  {colItems.length === 0 ? (
                    <p className="text-xs text-muted-foreground py-6 text-center">No items</p>
                  ) : (
                    colItems.map((a) => {
                      const rem = formatTimeRemaining(a.deadline);
                      return (
                        <Card key={a.id} className="p-3.5 space-y-2.5">
                          <div className="flex items-start justify-between gap-2">
                            <button
                              onClick={() => openEdit(a)}
                              className="text-left text-sm font-semibold hover:text-indigo-600"
                            >
                              {a.title}
                            </button>
                            <button
                              onClick={() => handleDelete(a.id)}
                              aria-label="Delete assignment"
                              className="text-muted-foreground hover:text-rose-600"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                          <p className="text-xs text-muted-foreground">{a.subject_name}</p>
                          <div className="flex items-center justify-between gap-2">
                            <Badge className={PRIORITY_BADGE[a.priority]}>{a.priority}</Badge>
                            <span
                              className={`text-[11px] font-medium ${
                                rem.overdue || rem.urgent ? 'text-rose-600' : 'text-muted-foreground'
                              }`}
                            >
                              {a.status === 'completed' ? 'Done' : rem.label}
                            </span>
                          </div>
                          <select
                            className="w-full h-7 rounded-md border border-input bg-background px-2 text-xs"
                            value={a.status}
                            onChange={(e) =>
                              handleStatusChange(a.id, e.target.value as AssignmentStatus)
                            }
                          >
                            {COLUMNS.map((c) => (
                              <option key={c.status} value={c.status}>
                                {c.label}
                              </option>
                            ))}
                          </select>
                        </Card>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <Card>
          <CardContent className="p-0 overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-border text-xs text-muted-foreground">
                <tr>
                  <th className="text-left p-4">Title</th>
                  <th className="text-left p-4">Subject</th>
                  <th className="text-left p-4">Deadline</th>
                  <th className="text-left p-4">Effort</th>
                  <th className="text-left p-4">Priority</th>
                  <th className="text-left p-4">Status</th>
                  <th className="text-right p-4">Actions</th>
                </tr>
              </thead>
              <tbody>
                {assignments.map((a) => {
                  const rem = formatTimeRemaining(a.deadline);
                  return (
                    <tr key={a.id} className="border-b border-border/60 last:border-0">
                      <td className="p-4 font-medium">{a.title}</td>
                      <td className="p-4 text-muted-foreground">{a.subject_name}</td>
                      <td className="p-4">
                        <span className="block text-xs">
                          {new Date(a.deadline).toLocaleString()}
                        </span>
                        <span className="text-[11px] text-rose-600">
                          {a.status === 'completed' ? 'Completed' : rem.label}
                        </span>
                      </td>
                      <td className="p-4 text-xs">{a.estimated_minutes}m</td>
                      <td className="p-4">
                        <Badge className={PRIORITY_BADGE[a.priority]}>{a.priority}</Badge>
                      </td>
                      <td className="p-4">
                        <select
                          className="h-8 rounded-md border border-input bg-background px-2 text-xs"
                          value={a.status}
                          onChange={(e) =>
                            handleStatusChange(a.id, e.target.value as AssignmentStatus)
                          }
                        >
                          {COLUMNS.map((c) => (
                            <option key={c.status} value={c.status}>
                              {c.label}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="p-4 text-right space-x-2">
                        <Button size="sm" variant="ghost" onClick={() => openEdit(a)}>
                          Edit
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => handleDelete(a.id)}>
                          Delete
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Assignment' : 'Create Assignment'}
      >
        <form onSubmit={handleSave} className="space-y-3">
          <div className="space-y-1">
            <Label>Title</Label>
            <Input
              required
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
            />
          </div>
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
              <Label>Priority</Label>
              <select
                className="flex h-9 w-full rounded-lg border border-input bg-background px-3 text-sm"
                value={form.priority}
                onChange={(e) => setForm({ ...form, priority: e.target.value as Priority })}
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="critical">Critical</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>Deadline</Label>
              <Input
                type="datetime-local"
                required
                value={form.deadline}
                onChange={(e) => setForm({ ...form, deadline: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label>Est. Completion (min)</Label>
              <Input
                type="number"
                min={15}
                max={2400}
                value={form.estimated_minutes}
                onChange={(e) => setForm({ ...form, estimated_minutes: Number(e.target.value) })}
              />
            </div>
          </div>
          <div className="space-y-1">
            <Label>Optional Attachment Filename / URL</Label>
            <Input
              placeholder="e.g. lab4_spec.pdf"
              value={form.attachment_name}
              onChange={(e) => setForm({ ...form, attachment_name: e.target.value })}
            />
          </div>
          <div className="space-y-1">
            <Label>Description</Label>
            <Textarea
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">{editing ? 'Save Changes' : 'Create Assignment'}</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
