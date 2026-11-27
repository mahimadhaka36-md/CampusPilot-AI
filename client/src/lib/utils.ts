import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { EventCategory, Priority } from '@campuspilot/shared';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export const CATEGORY_META: Record<
  EventCategory,
  { label: string; color: string; bgClass: string; textClass: string; badgeClass: string }
> = {
  class: {
    label: 'Class',
    color: '#4f46e5',
    bgClass: 'bg-indigo-600',
    textClass: 'text-indigo-600 dark:text-indigo-400',
    badgeClass:
      'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800',
  },
  academic: {
    label: 'Academic',
    color: '#6366f1',
    bgClass: 'bg-indigo-500',
    textClass: 'text-indigo-600 dark:text-indigo-400',
    badgeClass:
      'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800',
  },
  study: {
    label: 'Study Session',
    color: '#0ea5e9',
    bgClass: 'bg-sky-500',
    textClass: 'text-sky-600 dark:text-sky-400',
    badgeClass:
      'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800',
  },
  exam: {
    label: 'Examination',
    color: '#e11d48',
    bgClass: 'bg-rose-600',
    textClass: 'text-rose-600 dark:text-rose-400',
    badgeClass:
      'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800',
  },
  club: {
    label: 'Club Activity',
    color: '#9333ea',
    bgClass: 'bg-purple-600',
    textClass: 'text-purple-600 dark:text-purple-400',
    badgeClass:
      'bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-950/60 dark:text-purple-300 dark:border-purple-800',
  },
  personal: {
    label: 'Personal',
    color: '#10b981',
    bgClass: 'bg-emerald-500',
    textClass: 'text-emerald-600 dark:text-emerald-400',
    badgeClass:
      'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
  },
  break: {
    label: 'Break & Rest',
    color: '#64748b',
    bgClass: 'bg-slate-500',
    textClass: 'text-slate-600 dark:text-slate-400',
    badgeClass:
      'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
  },
};

export const PRIORITY_BADGE: Record<Priority, string> = {
  critical:
    'bg-rose-100 text-rose-800 border-rose-200 dark:bg-rose-950/70 dark:text-rose-300 dark:border-rose-800',
  high: 'bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950/70 dark:text-amber-300 dark:border-amber-800',
  medium:
    'bg-purple-100 text-purple-800 border-purple-200 dark:bg-purple-950/70 dark:text-purple-300 dark:border-purple-800',
  low: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
};

export function formatTimeRemaining(deadlineIso: string): {
  label: string;
  urgent: boolean;
  overdue: boolean;
} {
  const diffMs = new Date(deadlineIso).getTime() - Date.now();
  if (diffMs <= 0) {
    const absH = Math.round(Math.abs(diffMs) / 3600000);
    return {
      label: absH < 24 ? `Overdue by ${Math.max(1, absH)}h` : `Overdue by ${Math.round(absH / 24)}d`,
      urgent: true,
      overdue: true,
    };
  }
  const hours = diffMs / 3600000;
  if (hours < 24) {
    return { label: `${Math.max(1, Math.round(hours))}h left`, urgent: true, overdue: false };
  }
  const days = Math.floor(hours / 24);
  const remH = Math.round(hours % 24);
  return {
    label: `${days}d ${remH}h left`,
    urgent: days <= 2,
    overdue: false,
  };
}

export function formatDuration(minutes: number): string {
  if (minutes < 60) return `${minutes}m`;
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return mins > 0 ? `${hrs}h ${mins}m` : `${hrs}h`;
}

/**
 * Formats an ISO timestamp for an <input type="datetime-local"> using the
 * browser's local wall-clock time. This avoids the UTC-shift bug caused by
 * `new Date(iso).toISOString().slice(0, 16)`.
 */
export function toLocalInputValue(iso: string | Date): string {
  const d = iso instanceof Date ? iso : new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(
    d.getMinutes()
  )}`;
}

/**
 * Parses an <input type="datetime-local"> value (local wall-clock, no zone) into
 * a full ISO timestamp suitable for storage/API payloads.
 */
export function fromLocalInputValue(value: string): string {
  if (!value) return '';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? '' : d.toISOString();
}
