import { CalendarEvent } from '@campuspilot/shared';

function formatICSDate(iso: string): string {
  const d = new Date(iso);
  return d
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}Z$/, 'Z');
}

function escapeICS(text: string): string {
  return (text || '')
    .replace(/\\/g, '\\\\')
    .replace(/\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

export function generateICSCalendar(events: CalendarEvent[], calendarName = 'CampusPilot AI'): string {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//CampusPilot AI//Student Productivity Platform//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeICS(calendarName)}`,
  ];

  for (const ev of events) {
    lines.push('BEGIN:VEVENT');
    lines.push(`UID:${ev.id}@campuspilot.ai`);
    lines.push(`DTSTAMP:${formatICSDate(ev.created_at || new Date().toISOString())}`);
    lines.push(`DTSTART:${formatICSDate(ev.start_time)}`);
    lines.push(`DTEND:${formatICSDate(ev.end_time)}`);
    lines.push(`SUMMARY:${escapeICS(ev.title)}`);
    lines.push(`CATEGORIES:${ev.category.toUpperCase()}`);
    if (ev.location) lines.push(`LOCATION:${escapeICS(ev.location)}`);
    if (ev.description) lines.push(`DESCRIPTION:${escapeICS(ev.description)}`);
    lines.push('END:VEVENT');
  }

  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}
