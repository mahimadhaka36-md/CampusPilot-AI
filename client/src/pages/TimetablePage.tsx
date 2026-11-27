import React, { useEffect, useState } from 'react';
import { CalendarDays, CheckCircle2, Plus, Trash2, Upload } from 'lucide-react';
import { DayOfWeek, ExtractedTimetableRow, TimetableEntry } from '@campuspilot/shared';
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
  Textarea,
} from '../components/ui/primitives';

const DAYS: DayOfWeek[] = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
];

const SAMPLE_TEXT = `Monday 09:00-10:00 Data Structures and Algorithms LH-204 Dr. Kavita Rao
Tuesday 14:00-15:30 Database Management Systems CS Lab-1 Prof. R. Subramanian
Wednesday 11:00-12:00 Operating Systems LH-201`;

export function TimetablePage() {
  const [timetable, setTimetable] = useState<TimetableEntry[]>([]);
  const [previewRows, setPreviewRows] = useState<ExtractedTimetableRow[]>([]);
  const [pastedText, setPastedText] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [scanning, setScanning] = useState(false);
  const [saving, setSaving] = useState(false);
  const [mode, setMode] = useState('');
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const load = async () => {
    const res = await apiRequest<{ timetable: TimetableEntry[] }>('/api/timetable');
    setTimetable(res.timetable);
  };

  useEffect(() => {
    load();
  }, []);

  const handleScan = async (e: React.FormEvent) => {
    e.preventDefault();
    setScanning(true);
    setError('');
    setSuccessMsg('');
    try {
      const formData = new FormData();
      if (file) formData.append('file', file);
      if (pastedText.trim()) formData.append('text', pastedText.trim());

      const res = await apiRequest<{
        rows: ExtractedTimetableRow[];
        mode: string;
        extractionMethod: string;
      }>('/api/timetable/scan', {
        method: 'POST',
        body: formData,
        isFormData: true,
      });

      setPreviewRows(res.rows);
      setMode(`${res.extractionMethod} (${res.mode})`);
      if (res.rows.length === 0) {
        setError('No clear timetable rows detected. You can add rows manually below.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Scan failed');
    } finally {
      setScanning(false);
    }
  };

  const handleConfirmSave = async () => {
    if (previewRows.length === 0) return;
    setSaving(true);
    try {
      await apiRequest('/api/timetable/confirm', {
        method: 'POST',
        body: JSON.stringify({ rows: previewRows }),
      });
      setPreviewRows([]);
      setFile(null);
      setPastedText('');
      setSuccessMsg('Recurring classes saved and synced to your Weekly Calendar!');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save timetable');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteEntry = async (id: string) => {
    await apiRequest(`/api/timetable/${id}`, { method: 'DELETE' });
    load();
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold flex items-center gap-2">
          <CalendarDays className="h-6 w-6 text-indigo-600" />
          Smart Timetable Scanner
        </h1>
        <p className="text-sm text-muted-foreground mt-1">
          Upload a timetable screenshot (PNG/JPG/WebP), PDF, or paste schedule text. Missing fields
          are never invented—review and edit before saving.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Upload or Paste Class Timetable</CardTitle>
          <CardDescription>
            Powered by server-side OCR (Tesseract) & PDF extraction with structured validation.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleScan} className="space-y-4">
            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label>Timetable Image or PDF</Label>
                <Input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,application/pdf,text/plain"
                  onChange={(e) => setFile(e.target.files?.[0] || null)}
                />
              </div>
              <div className="flex items-end">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setPastedText(SAMPLE_TEXT)}
                >
                  Load Sample Timetable Text
                </Button>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Or Paste Timetable Text</Label>
              <Textarea
                rows={4}
                value={pastedText}
                onChange={(e) => setPastedText(e.target.value)}
                placeholder="e.g. Monday 09:00-10:00 Data Structures LH-204 Dr. Rao"
              />
            </div>

            {error && <p className="text-xs text-rose-600">{error}</p>}
            {successMsg && (
              <p className="text-xs text-emerald-600 flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4" /> {successMsg}
              </p>
            )}

            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() =>
                  setPreviewRows((prev) => [
                    ...prev,
                    {
                      id: `manual-${Date.now()}`,
                      subject_name: '',
                      day_of_week: 'Monday',
                      start_time: '09:00',
                      end_time: '10:00',
                      classroom: '',
                      faculty_name: '',
                      needs_review: true,
                    },
                  ])
                }
              >
                <Plus className="h-4 w-4" /> Add Manual Row
              </Button>
              <Button type="submit" disabled={scanning || (!file && !pastedText.trim())}>
                <Upload className="h-4 w-4" />
                {scanning ? 'Scanning Timetable...' : 'Extract Timetable'}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {previewRows.length > 0 && (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Editable Extraction Preview ({previewRows.length} rows)</CardTitle>
              <CardDescription>Verify subject names, times, classrooms, and faculty.</CardDescription>
            </div>
            {mode && <Badge variant="outline">{mode}</Badge>}
          </CardHeader>
          <CardContent className="space-y-3">
            {previewRows.map((row, idx) => (
              <div key={row.id} className="grid sm:grid-cols-12 gap-2 items-center border border-border rounded-xl p-3">
                <Input
                  className="sm:col-span-3"
                  placeholder="Subject"
                  value={row.subject_name}
                  onChange={(e) =>
                    setPreviewRows((prev) =>
                      prev.map((r, i) => (i === idx ? { ...r, subject_name: e.target.value } : r))
                    )
                  }
                />
                <select
                  className="sm:col-span-2 flex h-9 rounded-lg border border-input bg-background px-2 text-xs"
                  value={row.day_of_week}
                  onChange={(e) =>
                    setPreviewRows((prev) =>
                      prev.map((r, i) =>
                        i === idx ? { ...r, day_of_week: e.target.value as DayOfWeek } : r
                      )
                    )
                  }
                >
                  {DAYS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
                <Input
                  type="time"
                  className="sm:col-span-2"
                  value={row.start_time}
                  onChange={(e) =>
                    setPreviewRows((prev) =>
                      prev.map((r, i) => (i === idx ? { ...r, start_time: e.target.value } : r))
                    )
                  }
                />
                <Input
                  type="time"
                  className="sm:col-span-2"
                  value={row.end_time}
                  onChange={(e) =>
                    setPreviewRows((prev) =>
                      prev.map((r, i) => (i === idx ? { ...r, end_time: e.target.value } : r))
                    )
                  }
                />
                <Input
                  className="sm:col-span-1"
                  placeholder="Room"
                  value={row.classroom}
                  onChange={(e) =>
                    setPreviewRows((prev) =>
                      prev.map((r, i) => (i === idx ? { ...r, classroom: e.target.value } : r))
                    )
                  }
                />
                <Input
                  className="sm:col-span-1"
                  placeholder="Faculty"
                  value={row.faculty_name}
                  onChange={(e) =>
                    setPreviewRows((prev) =>
                      prev.map((r, i) => (i === idx ? { ...r, faculty_name: e.target.value } : r))
                    )
                  }
                />
                <Button
                  variant="ghost"
                  size="icon"
                  className="sm:col-span-1"
                  onClick={() => setPreviewRows((prev) => prev.filter((_, i) => i !== idx))}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            ))}
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setPreviewRows([])}>
                Cancel
              </Button>
              <Button onClick={handleConfirmSave} disabled={saving}>
                {saving ? 'Saving...' : 'Confirm & Sync to Calendar'}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Saved Recurring Timetable */}
      <Card>
        <CardHeader>
          <CardTitle>Saved Weekly Classes ({timetable.length})</CardTitle>
          <CardDescription>Anchored automatically as fixed blocks in your planner.</CardDescription>
        </CardHeader>
        <CardContent className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {timetable.map((entry) => (
            <div key={entry.id} className="rounded-xl border border-border p-3.5 space-y-1.5">
              <div className="flex items-start justify-between gap-2">
                <p className="text-sm font-semibold">{entry.subject_name}</p>
                <button
                  onClick={() => handleDeleteEntry(entry.id)}
                  className="text-muted-foreground hover:text-rose-600"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
              <p className="text-xs text-indigo-600 dark:text-indigo-400 font-medium">
                {entry.day_of_week} • {entry.start_time} – {entry.end_time}
              </p>
              <p className="text-xs text-muted-foreground">
                {entry.classroom || 'Room TBD'}
                {entry.faculty_name ? ` • ${entry.faculty_name}` : ''}
              </p>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
