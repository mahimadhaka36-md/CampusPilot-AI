import React, { useCallback, useEffect, useState } from 'react';
import FullCalendar from '@fullcalendar/react';
import dayGridPlugin from '@fullcalendar/daygrid';
import timeGridPlugin from '@fullcalendar/timegrid';
import listPlugin from '@fullcalendar/list';
import interactionPlugin from '@fullcalendar/interaction';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Lock,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  Unlock,
} from 'lucide-react';
import {
  BurnoutAlert,
  CalendarEvent,
  EventCategory,
  ScheduleConflict,
  UnscheduledTask,
} from '@campuspilot/shared';
import { apiRequest, getStoredToken } from '../lib/api';
import { CATEGORY_META, fromLocalInputValue, toLocalInputValue } from '../lib/utils';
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

export function WeeklyPlannerPage() {
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [conflicts, setConflicts] = useState<ScheduleConflict[]>([]);
  const [burnout, setBurnout] = useState<{ score: number; risk_level: string; alerts: BurnoutAlert[] } | null>(null);
  const [unscheduled, setUnscheduled] = useState<UnscheduledTask[]>([]);
  const [plannerRationale, setPlannerRationale] = useState('');
  const [plannerMode, setPlannerMode] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategories, setActiveCategories] = useState<Record<string, boolean>>({
    class: true,
    academic: true,
    study: true,
    exam: true,
    club: true,
    personal: true,
    break: true,
  });

  // Event modal
  const [selectedEvent, setSelectedEvent] = useState<CalendarEvent | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [newForm, setNewForm] = useState({
    title: '',
    category: 'study' as EventCategory,
    start_time: toLocalInputValue(new Date()),
    end_time: toLocalInputValue(new Date(Date.now() + 3600000)),
    location: '',
    description: '',
    is_locked: false,
  });

  // Replan modal
  const [replanData, setReplanData] = useState<{
    originalEvents: CalendarEvent[];
    proposedEvents: CalendarEvent[];
    unscheduledTasks: UnscheduledTask[];
    changes: string[];
    mode: string;
  } | null>(null);

  const loadEvents = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{
        events: CalendarEvent[];
        conflicts: ScheduleConflict[];
        burnout: { score: number; risk_level: string; alerts: BurnoutAlert[] };
      }>('/api/events');
      setEvents(res.events);
      setConflicts(res.conflicts);
      setBurnout(res.burnout);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadEvents();
  }, [loadEvents]);

  const handleGeneratePlan = async () => {
    setGenerating(true);
    try {
      const res = await apiRequest<{
        events: CalendarEvent[];
        unscheduledTasks: UnscheduledTask[];
        conflicts: ScheduleConflict[];
        rationale: string;
        mode: string;
      }>('/api/planner/generate', {
        method: 'POST',
        body: JSON.stringify({ apply: true }),
      });
      setEvents(res.events);
      setUnscheduled(res.unscheduledTasks);
      setConflicts(res.conflicts);
      setPlannerRationale(res.rationale);
      setPlannerMode(res.mode);
    } finally {
      setGenerating(false);
    }
  };

  const handlePreviewReplan = async () => {
    setGenerating(true);
    try {
      const res = await apiRequest<{
        originalEvents: CalendarEvent[];
        proposedEvents: CalendarEvent[];
        unscheduledTasks: UnscheduledTask[];
        changes: string[];
        mode: string;
      }>('/api/planner/replan', {
        method: 'POST',
        body: JSON.stringify({ apply: false }),
      });
      setReplanData(res);
    } finally {
      setGenerating(false);
    }
  };

  const handleApplyReplan = async () => {
    if (!replanData) return;
    const res = await apiRequest<{ events: CalendarEvent[]; conflicts: ScheduleConflict[] }>(
      '/api/planner/replan',
      {
        method: 'POST',
        body: JSON.stringify({ apply: true, proposedEvents: replanData.proposedEvents }),
      }
    );
    setEvents(res.events);
    setConflicts(res.conflicts);
    setUnscheduled(replanData.unscheduledTasks);
    setReplanData(null);
  };

  const handleResolveConflict = async (eventId: string, proposedStart?: string, proposedEnd?: string) => {
    const res = await apiRequest<{ resolvedEvent: CalendarEvent; conflicts: ScheduleConflict[] }>(
      '/api/conflicts/resolve',
      {
        method: 'POST',
        body: JSON.stringify({ event_id: eventId, proposed_start: proposedStart, proposed_end: proposedEnd }),
      }
    );
    setEvents((prev) => prev.map((e) => (e.id === eventId ? res.resolvedEvent : e)));
    setConflicts(res.conflicts);
  };

  const handleCreateEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiRequest<{ event: CalendarEvent; conflicts: ScheduleConflict[] }>('/api/events', {
      method: 'POST',
      body: JSON.stringify({
        ...newForm,
        start_time: fromLocalInputValue(newForm.start_time),
        end_time: fromLocalInputValue(newForm.end_time),
      }),
    });
    setEvents((prev) => [...prev, res.event]);
    setConflicts(res.conflicts);
    setCreateOpen(false);
  };

  const handleUpdateSelectedEvent = async (patch: Partial<CalendarEvent>) => {
    if (!selectedEvent) return;
    const res = await apiRequest<{ event: CalendarEvent; conflicts: ScheduleConflict[] }>(
      `/api/events/${selectedEvent.id}`,
      {
        method: 'PATCH',
        body: JSON.stringify(patch),
      }
    );
    setEvents((prev) => prev.map((e) => (e.id === selectedEvent.id ? res.event : e)));
    setConflicts(res.conflicts);
    setSelectedEvent(res.event);
  };

  const handleDeleteSelected = async () => {
    if (!selectedEvent) return;
    await apiRequest(`/api/events/${selectedEvent.id}`, { method: 'DELETE' });
    setEvents((prev) => prev.filter((e) => e.id !== selectedEvent.id));
    setSelectedEvent(null);
    loadEvents();
  };

  const handleExportICS = async () => {
    const token = getStoredToken();
    const res = await fetch('/api/events/export.ics', {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    const text = await res.text();
    const blob = new Blob([text], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'campuspilot-schedule.ics';
    a.click();
    URL.revokeObjectURL(url);
  };

  const conflictEventIds = new Set(conflicts.flatMap((c) => c.affected_event_ids));

  const filteredEvents = events.filter((ev) => {
    if (!activeCategories[ev.category]) return false;
    if (searchQuery && !ev.title.toLowerCase().includes(searchQuery.toLowerCase())) return false;
    return true;
  });

  const fcEvents = filteredEvents.map((ev) => {
    const meta = CATEGORY_META[ev.category] || CATEGORY_META.academic;
    const hasConflict = conflictEventIds.has(ev.id);
    return {
      id: ev.id,
      title: `${ev.is_locked ? '🔒 ' : ''}${ev.is_completed ? '✓ ' : ''}${hasConflict ? '⚠ ' : ''}${ev.title}`,
      start: ev.start_time,
      end: ev.end_time,
      backgroundColor: hasConflict ? '#dc2626' : meta.color,
      borderColor: hasConflict ? '#991b1b' : meta.color,
      editable: !ev.is_locked,
      extendedProps: { raw: ev },
    };
  });

  return (
    <div className="space-y-6">
      {/* Header Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold">AI Weekly Planner & Calendar</h1>
          <p className="text-sm text-muted-foreground">
            Drag and drop events, lock fixed commitments, resolve conflicts, or dynamically replan missed work.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={handleExportICS}>
            <Download className="h-3.5 w-3.5" /> Export .ICS
          </Button>
          <Button variant="outline" size="sm" onClick={() => setCreateOpen(true)}>
            <Plus className="h-3.5 w-3.5" /> Add Event
          </Button>
          <Button variant="secondary" size="sm" onClick={handlePreviewReplan} disabled={generating}>
            <RefreshCw className="h-3.5 w-3.5" /> Replan My Week
          </Button>
          <Button size="sm" onClick={handleGeneratePlan} disabled={generating}>
            <Sparkles className="h-3.5 w-3.5" />
            {generating ? 'Optimizing...' : 'Generate AI Weekly Plan'}
          </Button>
        </div>
      </div>

      {plannerRationale && (
        <div className="rounded-xl border border-indigo-500/30 bg-indigo-500/5 p-3.5 flex items-center justify-between gap-3 text-xs">
          <div>
            <span className="font-semibold text-indigo-600 dark:text-indigo-300">
              {plannerMode === 'live_ai' ? 'AI Optimization Applied: ' : 'Deterministic Planner Applied: '}
            </span>
            <span>{plannerRationale}</span>
          </div>
          <Badge variant="outline">{plannerMode === 'live_ai' ? 'Live AI' : 'Rule Fallback'}</Badge>
        </div>
      )}

      {/* Conflict Warnings Panel */}
      {conflicts.length > 0 && (
        <Card className="border-rose-300 dark:border-rose-900 bg-rose-50/40 dark:bg-rose-950/20">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm flex items-center gap-2 text-rose-700 dark:text-rose-300">
              <AlertTriangle className="h-4 w-4" />
              {conflicts.length} Smart Conflict(s) Detected
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {conflicts.map((c) => (
              <div
                key={c.id}
                className="rounded-xl border border-rose-200 dark:border-rose-800 bg-card p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div>
                  <p className="text-sm font-semibold">{c.title}</p>
                  <p className="text-xs text-muted-foreground">{c.description}</p>
                </div>
                {c.suggested_resolutions.length > 0 && (
                  <div className="flex flex-wrap gap-2 shrink-0">
                    {c.suggested_resolutions.map((res) => (
                      <Button
                        key={res.id}
                        size="sm"
                        onClick={() =>
                          handleResolveConflict(res.event_id, res.proposed_start, res.proposed_end)
                        }
                      >
                        Apply: {res.label}
                      </Button>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Category Filter & Search Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {(Object.keys(CATEGORY_META) as EventCategory[]).map((cat) => {
            const active = activeCategories[cat];
            const meta = CATEGORY_META[cat];
            return (
              <button
                key={cat}
                onClick={() =>
                  setActiveCategories((prev) => ({ ...prev, [cat]: !prev[cat] }))
                }
                className={`px-2.5 py-1 rounded-full text-xs font-medium border transition-all flex items-center gap-1.5 ${
                  active ? meta.badgeClass : 'opacity-45 border-border text-muted-foreground'
                }`}
              >
                <span className={`h-2 w-2 rounded-full ${meta.bgClass}`} />
                {meta.label}
              </button>
            );
          })}
        </div>

        <div className="relative w-full md:w-64">
          <Search className="h-3.5 w-3.5 absolute left-3 top-2.5 text-muted-foreground" />
          <Input
            placeholder="Search calendar events..."
            className="pl-8 h-8 text-xs"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>
      </div>

      {/* Main Calendar + Unscheduled Sidebar */}
      <div className="grid lg:grid-cols-12 gap-6">
        <Card className="lg:col-span-9 p-4 overflow-x-auto">
          {loading ? (
            <div className="h-[540px] flex items-center justify-center text-sm text-muted-foreground">
              Loading calendar...
            </div>
          ) : (
            <FullCalendar
              plugins={[dayGridPlugin, timeGridPlugin, listPlugin, interactionPlugin]}
              initialView="timeGridWeek"
              headerToolbar={{
                left: 'prev,next today',
                center: 'title',
                right: 'timeGridDay,timeGridWeek,dayGridMonth,listWeek',
              }}
              nowIndicator
              editable
              selectable
              height={640}
              slotMinTime="06:00:00"
              slotMaxTime="23:30:00"
              events={fcEvents}
              eventClick={(info) => {
                const raw = info.event.extendedProps.raw as CalendarEvent;
                if (raw) setSelectedEvent(raw);
              }}
              eventDrop={async (info) => {
                if (!info.event.start || !info.event.end) return;
                await apiRequest(`/api/events/${info.event.id}`, {
                  method: 'PATCH',
                  body: JSON.stringify({
                    start_time: info.event.start.toISOString(),
                    end_time: info.event.end.toISOString(),
                  }),
                });
                loadEvents();
              }}
              eventResize={async (info) => {
                if (!info.event.start || !info.event.end) return;
                await apiRequest(`/api/events/${info.event.id}`, {
                  method: 'PATCH',
                  body: JSON.stringify({
                    start_time: info.event.start.toISOString(),
                    end_time: info.event.end.toISOString(),
                  }),
                });
                loadEvents();
              }}
            />
          )}
        </Card>

        <div className="lg:col-span-3 space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-sm">Unscheduled Tasks</CardTitle>
              <CardDescription>
                Tasks that could not fit before deadlines without breaking sleep or classes.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {unscheduled.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  All tasks fit cleanly inside your weekly availability.
                </p>
              ) : (
                unscheduled.map((u) => (
                  <div key={u.id} className="rounded-xl border border-amber-300 bg-amber-50/40 dark:bg-amber-950/20 p-3 space-y-1">
                    <p className="text-xs font-semibold">{u.title}</p>
                    <p className="text-[11px] text-muted-foreground">{u.remaining_minutes}m • {u.reason}</p>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          {burnout && (
            <Card>
              <CardHeader>
                <CardTitle className="text-sm">Workload Health</CardTitle>
                <CardDescription>
                  Risk: <span className="uppercase font-semibold">{burnout.risk_level}</span>
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2">
                {burnout.alerts.length === 0 ? (
                  <p className="text-xs text-emerald-600">Balanced breaks & sleep schedule.</p>
                ) : (
                  burnout.alerts.map((al) => (
                    <div key={al.id} className="text-xs rounded-lg bg-secondary/70 p-2.5">
                      <p className="font-semibold">{al.title}</p>
                      <p className="text-muted-foreground mt-0.5">{al.recommendation}</p>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          )}
        </div>
      </div>

      {/* Selected Event Modal */}
      <Modal
        open={Boolean(selectedEvent)}
        onClose={() => setSelectedEvent(null)}
        title={selectedEvent?.title || ''}
        description={selectedEvent ? CATEGORY_META[selectedEvent.category]?.label : ''}
      >
        {selectedEvent && (
          <div className="space-y-4">
            <div className="text-xs text-muted-foreground space-y-1">
              <p>
                <strong>Start:</strong> {new Date(selectedEvent.start_time).toLocaleString()}
              </p>
              <p>
                <strong>End:</strong> {new Date(selectedEvent.end_time).toLocaleString()}
              </p>
              {selectedEvent.location && (
                <p>
                  <strong>Location:</strong> {selectedEvent.location}
                </p>
              )}
              {selectedEvent.description && <p>{selectedEvent.description}</p>}
            </div>

            <div className="flex flex-wrap gap-2 pt-2">
              <Button
                size="sm"
                variant={selectedEvent.is_completed ? 'secondary' : 'default'}
                onClick={() =>
                  handleUpdateSelectedEvent({ is_completed: !selectedEvent.is_completed })
                }
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                {selectedEvent.is_completed ? 'Mark Incomplete' : 'Mark Completed'}
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  handleUpdateSelectedEvent({ is_locked: !selectedEvent.is_locked })
                }
              >
                {selectedEvent.is_locked ? (
                  <>
                    <Unlock className="h-3.5 w-3.5" /> Unlock Event
                  </>
                ) : (
                  <>
                    <Lock className="h-3.5 w-3.5" /> Lock Event
                  </>
                )}
              </Button>
              <Button size="sm" variant="destructive" onClick={handleDeleteSelected}>
                <Trash2 className="h-3.5 w-3.5" /> Delete
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Create Event Modal */}
      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Add Calendar Event">
        <form onSubmit={handleCreateEvent} className="space-y-3">
          <div className="space-y-1">
            <Label>Title</Label>
            <Input
              required
              value={newForm.title}
              onChange={(e) => setNewForm({ ...newForm, title: e.target.value })}
              placeholder="e.g. DBMS Study Session"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>Category</Label>
              <select
                className="flex h-9 w-full rounded-lg border border-input bg-background px-3 text-sm"
                value={newForm.category}
                onChange={(e) =>
                  setNewForm({ ...newForm, category: e.target.value as EventCategory })
                }
              >
                {Object.entries(CATEGORY_META).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label>Location</Label>
              <Input
                value={newForm.location}
                onChange={(e) => setNewForm({ ...newForm, location: e.target.value })}
                placeholder="Library / Room"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>Start</Label>
              <Input
                type="datetime-local"
                required
                value={newForm.start_time}
                onChange={(e) => setNewForm({ ...newForm, start_time: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label>End</Label>
              <Input
                type="datetime-local"
                required
                value={newForm.end_time}
                onChange={(e) => setNewForm({ ...newForm, end_time: e.target.value })}
              />
            </div>
          </div>
          <div className="space-y-1">
            <Label>Notes</Label>
            <Textarea
              value={newForm.description}
              onChange={(e) => setNewForm({ ...newForm, description: e.target.value })}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Save Event</Button>
          </div>
        </form>
      </Modal>

      {/* Replan My Week Comparison Modal */}
      <Modal
        open={Boolean(replanData)}
        onClose={() => setReplanData(null)}
        title="Replan My Week — Proposed Schedule Comparison"
        description="Review changes before applying them to your live calendar."
        maxWidth="max-w-3xl"
      >
        {replanData && (
          <div className="space-y-4">
            <div className="rounded-xl bg-indigo-500/10 border border-indigo-500/20 p-3 space-y-1">
              <p className="text-xs font-semibold text-indigo-600 dark:text-indigo-300">
                What Changed ({replanData.mode === 'live_ai' ? 'AI Assisted' : 'Deterministic Engine'}):
              </p>
              <ul className="list-disc list-inside text-xs space-y-1">
                {replanData.changes.map((c, idx) => (
                  <li key={idx}>{c}</li>
                ))}
              </ul>
            </div>

            <div className="grid sm:grid-cols-2 gap-4 max-h-72 overflow-y-auto">
              <div className="space-y-2">
                <p className="text-xs font-semibold uppercase text-muted-foreground">
                  Original ({replanData.originalEvents.length} events)
                </p>
                {replanData.originalEvents.slice(0, 10).map((ev) => (
                  <div key={ev.id} className="text-xs border border-border rounded-lg p-2">
                    <p className="font-medium truncate">{ev.title}</p>
                    <p className="text-muted-foreground">
                      {new Date(ev.start_time).toLocaleString([], {
                        weekday: 'short',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </p>
                  </div>
                ))}
              </div>
              <div className="space-y-2">
                <p className="text-xs font-semibold uppercase text-indigo-600">
                  Proposed ({replanData.proposedEvents.length} events)
                </p>
                {replanData.proposedEvents.slice(0, 10).map((ev) => (
                  <div key={ev.id} className="text-xs border border-indigo-500/30 bg-indigo-500/5 rounded-lg p-2">
                    <p className="font-medium truncate">{ev.title}</p>
                    <p className="text-muted-foreground">
                      {new Date(ev.start_time).toLocaleString([], {
                        weekday: 'short',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => setReplanData(null)}>
                Keep Current Schedule
              </Button>
              <Button onClick={handleApplyReplan}>Confirm & Apply Replanned Week</Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
