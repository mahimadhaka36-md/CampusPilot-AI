import { v4 as uuid } from 'uuid';
import { z } from 'zod';
import { ExtractedInboxItem, ExtractedInboxItemSchema } from '@campuspilot/shared';
import { callStructuredAI, sanitizeUntrustedText } from './aiAdapter.js';

// The AI provider occasionally emits nulls for optional scalar fields. Validate
// leniently here, then coerce into the strict shared schema below.
const AIInboxItemSchema = z.object({
  id: z.string().optional(),
  title: z.string().min(1),
  kind: z.enum(['assignment', 'exam', 'meeting', 'event', 'task']),
  category: z.enum(['academic', 'exam', 'club', 'personal', 'break', 'study', 'class']),
  subject_name: z.string().nullable().transform((v) => v || 'General'),
  due_or_start: z.string().nullable(),
  end_time: z.string().nullable(),
  estimated_minutes: z
    .number()
    .int()
    .min(15)
    .max(600)
    .nullable()
    .transform((v) => v ?? 60),
  priority: z.enum(['low', 'medium', 'high', 'critical']).nullable().transform((v) => v ?? 'medium'),
  location: z.string().nullable().transform((v) => v || ''),
  confidence: z.number().min(0).max(1).nullable().transform((v) => v ?? 0.6),
  ambiguous_fields: z.array(z.string()).nullable().transform((v) => v ?? []),
  notes: z.string().nullable().transform((v) => v || ''),
});

const AIInboxResponseSchema = z.object({
  items: z.array(AIInboxItemSchema),
});

const WEEKDAYS = [
  'sunday',
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
];

function parseTimeFromSentence(sentence: string): { hour: number; minute: number } | null {
  const match = sentence.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i);
  if (match) {
    let hour = Number(match[1]);
    const minute = Number(match[2] || 0);
    const meridiem = match[3].toLowerCase();
    if (meridiem === 'pm' && hour < 12) hour += 12;
    if (meridiem === 'am' && hour === 12) hour = 0;
    return { hour, minute };
  }
  const match24 = sentence.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/);
  if (match24) {
    return { hour: Number(match24[1]), minute: Number(match24[2]) };
  }
  return null;
}

function resolveRelativeDate(sentence: string, referenceDate: Date): { date: Date; ambiguous: boolean } {
  const lower = sentence.toLowerCase();
  const base = new Date(referenceDate);

  if (/\btoday\b|\btonight\b/.test(lower)) {
    return { date: base, ambiguous: false };
  }
  if (/\btomorrow\b/.test(lower)) {
    base.setDate(base.getDate() + 1);
    return { date: base, ambiguous: false };
  }
  if (/\bday after tomorrow\b/.test(lower)) {
    base.setDate(base.getDate() + 2);
    return { date: base, ambiguous: false };
  }

  for (let i = 0; i < WEEKDAYS.length; i++) {
    const dayRegex = new RegExp(`\\b(?:next\\s+)?${WEEKDAYS[i]}\\b`, 'i');
    if (dayRegex.test(lower)) {
      const currentDay = base.getDay();
      let delta = (i - currentDay + 7) % 7;
      if (delta === 0) delta = 7;
      base.setDate(base.getDate() + delta);
      return { date: base, ambiguous: false };
    }
  }

  // Explicit date e.g. "Dec 5" or "5 Dec" or "2026-12-02"
  const isoMatch = sentence.match(/\b(20\d{2}-\d{2}-\d{2})\b/);
  if (isoMatch) {
    const parsed = new Date(`${isoMatch[1]}T12:00:00`);
    if (!Number.isNaN(parsed.getTime())) {
      return { date: parsed, ambiguous: false };
    }
  }

  return { date: base, ambiguous: true };
}

function deterministicExtractInbox(
  sanitizedText: string,
  referenceDate: Date,
  knownSubjects: string[]
): ExtractedInboxItem[] {
  const sentences = sanitizedText
    .split(/(?<=[.!?\n])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 4);

  const items: ExtractedInboxItem[] = [];

  for (const sentence of sentences) {
    const lower = sentence.toLowerCase();
    let kind: ExtractedInboxItem['kind'] = 'task';
    let category: ExtractedInboxItem['category'] = 'academic';
    let priority: ExtractedInboxItem['priority'] = 'medium';
    let estimatedMinutes = 60;

    if (/\b(quiz|exam|midsem|mid-term|endsem|test|viva)\b/.test(lower)) {
      kind = 'exam';
      category = 'exam';
      priority = 'high';
      estimatedMinutes = 60;
    } else if (/\b(assignment|submit|submission|lab|homework|project|report|deadline)\b/.test(lower)) {
      kind = 'assignment';
      category = 'academic';
      priority = 'high';
      estimatedMinutes = 120;
    } else if (/\b(meeting|sync|ieee|club|hackathon|workshop|recruitment|council)\b/.test(lower)) {
      kind = 'meeting';
      category = 'club';
      priority = 'medium';
      estimatedMinutes = 60;
    }

    if (/\b(urgent|must|mandatory|asap|critical|compulsory)\b/.test(lower)) {
      priority = 'critical';
    }

    // Match subject from user's enrolled subjects or common acronyms
    let subjectName = 'General';
    for (const subj of knownSubjects) {
      const words = subj.toLowerCase().split(/\s+/);
      const acronym = words
        .filter((w) => w.length > 2 && !['and', 'for', 'the'].includes(w))
        .map((w) => w[0])
        .join('');
      if (
        lower.includes(subj.toLowerCase()) ||
        (acronym.length >= 2 && new RegExp(`\\b${acronym}\\b`, 'i').test(sentence))
      ) {
        subjectName = subj;
        break;
      }
    }
    if (subjectName === 'General') {
      const codeMatch = sentence.match(/\b(DBMS|DSA|OS|ML|AI|CN|SE|CS\d{3}|MA\d{3})\b/i);
      if (codeMatch) subjectName = codeMatch[1].toUpperCase();
    }

    const { date, ambiguous: dateAmbiguous } = resolveRelativeDate(sentence, referenceDate);
    const parsedTime = parseTimeFromSentence(sentence);
    const ambiguousFields: string[] = [];

    if (dateAmbiguous) ambiguousFields.push('date');
    if (!parsedTime) ambiguousFields.push('time');

    const finalDate = new Date(date);
    if (parsedTime) {
      finalDate.setHours(parsedTime.hour, parsedTime.minute, 0, 0);
    } else {
      finalDate.setHours(kind === 'assignment' ? 23 : 10, kind === 'assignment' ? 59 : 0, 0, 0);
    }

    const endDate =
      kind === 'meeting' || kind === 'exam'
        ? new Date(finalDate.getTime() + estimatedMinutes * 60000).toISOString()
        : null;

    // Clean title
    let title = sentence
      .replace(/^(everyone\s+must\s+|please\s+|reminder:\s*)/i, '')
      .replace(/\.$/, '')
      .trim();
    if (title.length > 90) title = `${title.slice(0, 87)}...`;

    items.push({
      id: uuid(),
      title,
      kind,
      category,
      subject_name: subjectName,
      due_or_start: dateAmbiguous && !parsedTime ? null : finalDate.toISOString(),
      end_time: endDate,
      estimated_minutes: estimatedMinutes,
      priority,
      location: '',
      confidence: ambiguousFields.length === 0 ? 0.92 : ambiguousFields.length === 1 ? 0.72 : 0.48,
      ambiguous_fields: ambiguousFields,
      notes: sentence,
    });
  }

  return items;
}

export async function parseSmartInboxMessage(params: {
  rawMessage: string;
  timezone: string;
  referenceDate?: Date;
  knownSubjects: string[];
}): Promise<{
  items: ExtractedInboxItem[];
  mode: 'live_ai' | 'rule_fallback';
  provider: string;
  sanitizedPreview: string;
}> {
  const refDate = params.referenceDate ?? new Date();
  const sanitized = sanitizeUntrustedText(params.rawMessage, 3500);

  const aiResult = await callStructuredAI({
    systemPrompt: `You extract university tasks, assignments, quizzes/exams, and club meetings from campus messages.
Current date/time: ${refDate.toISOString()} (timezone: ${params.timezone}).
Known student subjects: ${params.knownSubjects.join(', ') || 'None provided'}.
Return strict JSON: { "items": [ { "title": string, "kind": "assignment"|"exam"|"meeting"|"event"|"task", "category": "academic"|"exam"|"club"|"personal"|"study"|"class", "subject_name": string, "due_or_start": ISO string or null, "end_time": ISO string or null, "estimated_minutes": number, "priority": "low"|"medium"|"high"|"critical", "location": string, "confidence": number (0..1), "ambiguous_fields": string[], "notes": string } ] }.
Never invent dates or times that are missing — set due_or_start to null or list missing fields in ambiguous_fields.`,
    userPrompt: `Extract commitments from this campus message:\n"""\n${sanitized}\n"""`,
    schema: AIInboxResponseSchema,
    maxTokens: 2500,
  });

  if (aiResult.ok && aiResult.data.items.length > 0) {
    return {
      items: aiResult.data.items.map((item) =>
        ExtractedInboxItemSchema.parse({
          id: item.id || uuid(),
          title: item.title,
          kind: item.kind,
          category: item.category,
          subject_name: item.subject_name,
          due_or_start: item.due_or_start,
          end_time: item.end_time ?? null,
          estimated_minutes: item.estimated_minutes,
          priority: item.priority,
          location: item.location,
          confidence: item.confidence,
          ambiguous_fields: item.ambiguous_fields,
          notes: item.notes,
        })
      ),
      mode: 'live_ai',
      provider: `${aiResult.provider}:${aiResult.model}`,
      sanitizedPreview: sanitized,
    };
  }

  return {
    items: deterministicExtractInbox(sanitized, refDate, params.knownSubjects),
    mode: 'rule_fallback',
    provider: 'deterministic-nlp-extractor-v1',
    sanitizedPreview: sanitized,
  };
}
