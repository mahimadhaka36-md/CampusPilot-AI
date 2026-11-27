import { v4 as uuid } from 'uuid';
import { z } from 'zod';
import { DayOfWeek, ExtractedTimetableRow } from '@campuspilot/shared';
import { callStructuredAI, sanitizeUntrustedText } from './aiAdapter.js';

const DAY_ALIASES: Record<string, DayOfWeek> = {
  mon: 'Monday',
  monday: 'Monday',
  tue: 'Tuesday',
  tues: 'Tuesday',
  tuesday: 'Tuesday',
  wed: 'Wednesday',
  wednesday: 'Wednesday',
  thu: 'Thursday',
  thur: 'Thursday',
  thurs: 'Thursday',
  thursday: 'Thursday',
  fri: 'Friday',
  friday: 'Friday',
  sat: 'Saturday',
  saturday: 'Saturday',
  sun: 'Sunday',
  sunday: 'Sunday',
};

const AITimetableSchema = z.object({
  rows: z.array(
    z.object({
      subject_name: z.string(),
      day_of_week: z.enum([
        'Monday',
        'Tuesday',
        'Wednesday',
        'Thursday',
        'Friday',
        'Saturday',
        'Sunday',
      ]),
      start_time: z.string().regex(/^\d{2}:\d{2}$/),
      end_time: z.string().regex(/^\d{2}:\d{2}$/),
      classroom: z.string().default(''),
      faculty_name: z.string().default(''),
      needs_review: z.boolean().default(false),
    })
  ),
});

function normalizeTime(raw: string): string {
  const m = raw.trim().match(/^(\d{1,2}):(\d{2})\s*(am|pm)?$/i);
  if (!m) return raw.trim();
  let h = Number(m[1]);
  const min = Number(m[2]);
  const mer = m[3]?.toLowerCase();
  if (mer === 'pm' && h < 12) h += 12;
  if (mer === 'am' && h === 12) h = 0;
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}

export function parseTimetableTextDeterministically(rawText: string): ExtractedTimetableRow[] {
  const clean = sanitizeUntrustedText(rawText, 8000);
  const lines = clean
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 4);

  const rows: ExtractedTimetableRow[] = [];

  for (const line of lines) {
    // Match day token
    const dayMatch = line.match(
      /\b(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|Mon|Tue|Tues|Wed|Thu|Thur|Thurs|Fri|Sat|Sun)\b/i
    );
    // Match time range e.g. 09:00 - 10:00 or 9:00am-10:30am
    const timeRangeMatch = line.match(
      /(\d{1,2}:\d{2}\s*(?:am|pm)?)\s*[-–to]+\s*(\d{1,2}:\d{2}\s*(?:am|pm)?)/i
    );

    if (!dayMatch || !timeRangeMatch) continue;

    const day = DAY_ALIASES[dayMatch[1].toLowerCase()];
    const startTime = normalizeTime(timeRangeMatch[1]);
    const endTime = normalizeTime(timeRangeMatch[2]);

    // Extract classroom if present (e.g. LH-204, Room 102, CS Lab-1, AI Lab-3)
    const roomMatch = line.match(
      /\b((?:(?:CS|AI|ECE|ME|EE)\s+)?(?:LH|MB|Room|Lab|Hall|CR)[-\s]*\d+[A-Za-z]?|(?:LH|MB|CS|AI|CR)[-\s]*\d+[A-Za-z]?)\b/i
    );
    // Extract faculty if prefixed by Dr./Prof.
    const facultyMatch = line.match(/\b((?:Dr\.|Prof\.)\s+[A-Z][a-zA-Z.\s]{2,30})/);

    let subjectPart = line
      .replace(dayMatch[0], '')
      .replace(timeRangeMatch[0], '')
      .replace(roomMatch?.[0] || '', '')
      .replace(facultyMatch?.[0] || '', '')
      .replace(/[|,;•]+/g, ' ')
      .replace(/\s{2,}/g, ' ')
      .trim();

    if (!subjectPart) {
      subjectPart = 'Untitled Subject (Review Required)';
    }

    rows.push({
      id: uuid(),
      subject_name: subjectPart,
      day_of_week: day,
      start_time: startTime,
      end_time: endTime,
      classroom: roomMatch ? roomMatch[1].trim() : '',
      faculty_name: facultyMatch ? facultyMatch[1].trim() : '',
      needs_review: !roomMatch || subjectPart.includes('Review Required'),
    });
  }

  return rows;
}

export async function extractTimetableFromFileOrText(params: {
  fileBuffer?: Buffer;
  mimeType?: string;
  originalName?: string;
  pastedText?: string;
}): Promise<{
  rows: ExtractedTimetableRow[];
  rawText: string;
  mode: 'live_ai' | 'rule_fallback';
  extractionMethod: 'ocr_image' | 'pdf_text' | 'text_input';
}> {
  let rawText = params.pastedText || '';
  let extractionMethod: 'ocr_image' | 'pdf_text' | 'text_input' = 'text_input';

  if (params.fileBuffer && params.mimeType) {
    if (params.mimeType === 'application/pdf') {
      extractionMethod = 'pdf_text';
      const pdfParse = (await import('pdf-parse')).default;
      const parsed = await pdfParse(params.fileBuffer);
      rawText = parsed.text || '';
    } else if (params.mimeType.startsWith('image/')) {
      extractionMethod = 'ocr_image';
      const Tesseract = await import('tesseract.js');
      const result = await Tesseract.recognize(params.fileBuffer, 'eng');
      rawText = result.data.text || '';
    } else if (params.mimeType.startsWith('text/')) {
      extractionMethod = 'text_input';
      rawText = params.fileBuffer.toString('utf-8');
    }
  }

  const sanitized = sanitizeUntrustedText(rawText, 8000);

  if (sanitized.trim().length > 0) {
    const aiRes = await callStructuredAI({
      systemPrompt: `You convert OCR/PDF university timetable text into structured rows.
Rules:
- NEVER invent missing subjects, classrooms, or faculty names. Leave classroom or faculty_name as "" if absent.
- Set needs_review: true if any field looks uncertain.
- Return JSON: { "rows": [ { "subject_name": string, "day_of_week": "Monday".."Sunday", "start_time": "HH:MM", "end_time": "HH:MM", "classroom": string, "faculty_name": string, "needs_review": boolean } ] }`,
      userPrompt: `Extract timetable entries from this text:\n"""\n${sanitized}\n"""`,
      schema: AITimetableSchema,
      maxTokens: 2500,
    });

    if (aiRes.ok && aiRes.data.rows.length > 0) {
      return {
        rows: aiRes.data.rows.map((r) => ({
          id: uuid(),
          subject_name: r.subject_name,
          day_of_week: r.day_of_week,
          start_time: r.start_time,
          end_time: r.end_time,
          classroom: r.classroom || '',
          faculty_name: r.faculty_name || '',
          needs_review: Boolean(r.needs_review),
        })),
        rawText: sanitized,
        mode: 'live_ai',
        extractionMethod,
      };
    }
  }

  return {
    rows: parseTimetableTextDeterministically(sanitized),
    rawText: sanitized,
    mode: 'rule_fallback',
    extractionMethod,
  };
}
