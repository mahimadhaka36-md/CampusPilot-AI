import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Inbox, Sparkles, Trash2 } from 'lucide-react';
import { ExtractedInboxItem } from '@campuspilot/shared';
import { apiRequest } from '../lib/api';
import { fromLocalInputValue, toLocalInputValue } from '../lib/utils';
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
  Textarea,
} from '../components/ui/primitives';

const SAMPLE_MSG =
  'Everyone must submit the DBMS assignment by Monday at 11:59 PM. IEEE management meeting is tomorrow at 4 PM. DSA quiz will be conducted on Wednesday.';

export function SmartInboxPage() {
  const [message, setMessage] = useState(SAMPLE_MSG);
  const [items, setItems] = useState<ExtractedInboxItem[]>([]);
  const [mode, setMode] = useState<string>('');
  const [extracting, setExtracting] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [savedNotice, setSavedNotice] = useState('');
  const [error, setError] = useState('');
  const navigate = useNavigate();

  const handleExtract = async () => {
    setExtracting(true);
    setError('');
    setSavedNotice('');
    try {
      const res = await apiRequest<{
        items: ExtractedInboxItem[];
        mode: string;
        provider: string;
      }>('/api/smart-inbox/extract', {
        method: 'POST',
        body: JSON.stringify({ message }),
      });
      setItems(res.items);
      setMode(res.mode);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Extraction failed');
    } finally {
      setExtracting(false);
    }
  };

  const handleConfirm = async () => {
    if (items.length === 0) return;
    setConfirming(true);
    setError('');
    try {
      const res = await apiRequest<{ savedCount: number }>('/api/smart-inbox/confirm', {
        method: 'POST',
        body: JSON.stringify({ items }),
      });
      setSavedNotice(
        `Saved ${res.savedCount} commitment(s) to your assignments and calendar!`
      );
      setItems([]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save items');
    } finally {
      setConfirming(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold flex items-center gap-2">
          <Inbox className="h-6 w-6 text-indigo-600" />
          Smart Inbox — Message-to-Task Converter
        </h1>
        <p className="text-sm text-muted-foreground mt-1">
          Paste WhatsApp forwards, university emails, or club announcements. Relative dates like
          "tomorrow" or "Monday" are resolved using your timezone.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Paste Announcement or Email</CardTitle>
          <CardDescription>
            Prompt-injection directives are automatically sanitized before processing.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <Textarea
            rows={5}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Paste WhatsApp or classroom message here..."
          />
          {error && <p className="text-xs text-rose-600">{error}</p>}
          {savedNotice && (
            <div className="rounded-xl border border-emerald-300 bg-emerald-50 dark:bg-emerald-950/30 p-3 flex items-center justify-between">
              <span className="text-xs font-medium text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4" /> {savedNotice}
              </span>
              <Button size="sm" variant="outline" onClick={() => navigate('/planner')}>
                View on Calendar →
              </Button>
            </div>
          )}
          <div className="flex flex-wrap gap-2 justify-between items-center">
            <Button variant="outline" size="sm" onClick={() => setMessage(SAMPLE_MSG)}>
              Load Example Message
            </Button>
            <Button onClick={handleExtract} disabled={extracting || message.trim().length < 4}>
              <Sparkles className="h-4 w-4" />
              {extracting ? 'Extracting Commitments...' : 'Extract Tasks & Deadlines'}
            </Button>
          </div>
        </CardContent>
      </Card>

      {items.length > 0 && (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Editable Confirmation Preview ({items.length})</CardTitle>
              <CardDescription>
                Review ambiguous fields before committing to your calendar and task list.
              </CardDescription>
            </div>
            <Badge variant="outline">
              {mode === 'live_ai' ? 'Live AI Extraction' : 'Rule-Based NLP Fallback'}
            </Badge>
          </CardHeader>
          <CardContent className="space-y-4">
            {items.map((item, idx) => (
              <div
                key={item.id}
                className="rounded-xl border border-border p-4 space-y-3 bg-background/60"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <Badge>{item.kind}</Badge>
                    <Badge variant="secondary">{item.priority}</Badge>
                    {item.ambiguous_fields.length > 0 && (
                      <Badge className="bg-amber-100 text-amber-800 border-amber-300 gap-1">
                        <AlertCircle className="h-3 w-3" />
                        Missing/Ambiguous: {item.ambiguous_fields.join(', ')}
                      </Badge>
                    )}
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
                  >
                    <Trash2 className="h-4 w-4 text-muted-foreground" />
                  </Button>
                </div>

                <div className="grid sm:grid-cols-3 gap-3">
                  <div className="space-y-1 sm:col-span-2">
                    <Label>Title</Label>
                    <Input
                      value={item.title}
                      onChange={(e) =>
                        setItems((prev) =>
                          prev.map((it, i) => (i === idx ? { ...it, title: e.target.value } : it))
                        )
                      }
                    />
                  </div>
                  <div className="space-y-1">
                    <Label>Subject</Label>
                    <Input
                      value={item.subject_name}
                      onChange={(e) =>
                        setItems((prev) =>
                          prev.map((it, i) =>
                            i === idx ? { ...it, subject_name: e.target.value } : it
                          )
                        )
                      }
                    />
                  </div>
                  <div className="space-y-1">
                    <Label>Kind</Label>
                    <select
                      className="flex h-9 w-full rounded-lg border border-input bg-background px-3 text-sm"
                      value={item.kind}
                      onChange={(e) =>
                        setItems((prev) =>
                          prev.map((it, i) =>
                            i === idx
                              ? { ...it, kind: e.target.value as ExtractedInboxItem['kind'] }
                              : it
                          )
                        )
                      }
                    >
                      <option value="assignment">Assignment</option>
                      <option value="exam">Exam / Quiz</option>
                      <option value="meeting">Club / Meeting</option>
                      <option value="event">Event</option>
                      <option value="task">Task</option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <Label>Due / Start Time</Label>
                    <Input
                      type="datetime-local"
                      value={
                        item.due_or_start ? toLocalInputValue(item.due_or_start) : ''
                      }
                      onChange={(e) =>
                        setItems((prev) =>
                          prev.map((it, i) =>
                            i === idx
                              ? {
                                  ...it,
                                  due_or_start: e.target.value
                                    ? fromLocalInputValue(e.target.value)
                                    : null,
                                }
                              : it
                          )
                        )
                      }
                    />
                  </div>
                  <div className="space-y-1">
                    <Label>Estimated Duration (min)</Label>
                    <Input
                      type="number"
                      min={15}
                      max={480}
                      value={item.estimated_minutes}
                      onChange={(e) =>
                        setItems((prev) =>
                          prev.map((it, i) =>
                            i === idx ? { ...it, estimated_minutes: Number(e.target.value) } : it
                          )
                        )
                      }
                    />
                  </div>
                </div>
              </div>
            ))}

            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setItems([])}>
                Discard All
              </Button>
              <Button onClick={handleConfirm} disabled={confirming}>
                {confirming ? 'Saving...' : `Confirm & Add ${items.length} Item(s)`}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
