import { Subject } from '@campuspilot/shared';

export interface AttendanceInsight {
  subject_id: string;
  subject_name: string;
  code: string;
  color: string;
  total_lectures: number;
  attended_lectures: number;
  missed_lectures: number;
  current_percentage: number;
  required_percentage: number;
  status: 'safe' | 'borderline' | 'at_risk' | 'no_data';
  lectures_needed_for_target: number;
  safe_bunks_available: number;
  explanation: string;
}

/**
 * Computes exact attendance metrics and safe-miss / recovery lecture counts.
 * Let A = attended, T = total, R = required_pct / 100.
 * - Recovery needed when A/T < R: find smallest integer x >= 0 such that (A + x) / (T + x) >= R
 *   => A + x >= R*T + R*x => x*(1 - R) >= R*T - A => x = ceil((R*T - A) / (1 - R))
 * - Safe misses when A/T >= R: find largest integer y >= 0 such that A / (T + y) >= R
 *   => A >= R*(T + y) => y <= (A - R*T) / R => y = floor((A - R*T) / R)
 */
export function calculateSubjectAttendance(subject: Subject): AttendanceInsight {
  const total = Math.max(0, subject.total_lectures);
  const attended = Math.min(total, Math.max(0, subject.attended_lectures));
  const missed = total - attended;
  const reqPct = Math.min(100, Math.max(0, subject.required_attendance_pct));
  const r = reqPct / 100;

  if (total === 0) {
    return {
      subject_id: subject.id,
      subject_name: subject.name,
      code: subject.code,
      color: subject.color,
      total_lectures: 0,
      attended_lectures: 0,
      missed_lectures: 0,
      current_percentage: 100,
      required_percentage: reqPct,
      status: 'no_data',
      lectures_needed_for_target: 0,
      safe_bunks_available: 0,
      explanation: `No lectures recorded yet. Target minimum is ${reqPct}%.`,
    };
  }

  const currentPct = Number(((attended / total) * 100).toFixed(2));

  if (r === 0) {
    return {
      subject_id: subject.id,
      subject_name: subject.name,
      code: subject.code,
      color: subject.color,
      total_lectures: total,
      attended_lectures: attended,
      missed_lectures: missed,
      current_percentage: currentPct,
      required_percentage: reqPct,
      status: 'safe',
      lectures_needed_for_target: 0,
      safe_bunks_available: 99,
      explanation: `No minimum attendance requirement configured (0%). Current attendance is ${currentPct}%.`,
    };
  }

  if (currentPct < reqPct) {
    let needed = 0;
    if (r >= 1) {
      // Impossible to reach 100% once a lecture has been missed
      needed = missed > 0 ? -1 : 0;
    } else {
      needed = Math.max(1, Math.ceil((r * total - attended - 1e-9) / (1 - r)));
    }

    const explanation =
      needed === -1
        ? `Current attendance is ${currentPct}% (${attended}/${total}). Reaching 100% is mathematically impossible after ${missed} missed lecture(s).`
        : `At ${currentPct}% (${attended}/${total}), you are below ${reqPct}%. Attending the next ${needed} consecutive lecture(s) brings you to ${(((attended + needed) / (total + needed)) * 100).toFixed(1)}%.`;

    return {
      subject_id: subject.id,
      subject_name: subject.name,
      code: subject.code,
      color: subject.color,
      total_lectures: total,
      attended_lectures: attended,
      missed_lectures: missed,
      current_percentage: currentPct,
      required_percentage: reqPct,
      status: 'at_risk',
      lectures_needed_for_target: needed,
      safe_bunks_available: 0,
      explanation,
    };
  }

  const safeBunks = Math.max(0, Math.floor((attended - r * total + 1e-9) / r));
  const status = safeBunks === 0 || currentPct - reqPct < 3 ? 'borderline' : 'safe';
  const explanation =
    safeBunks === 0
      ? `At ${currentPct}% (${attended}/${total}), you meet the ${reqPct}% target, but missing the very next lecture would drop you to ${(((attended) / (total + 1)) * 100).toFixed(1)}%.`
      : `At ${currentPct}% (${attended}/${total}), you can safely miss up to ${safeBunks} upcoming lecture(s) and still remain ≥ ${reqPct}% (${((attended / (total + safeBunks)) * 100).toFixed(1)}%).`;

  return {
    subject_id: subject.id,
    subject_name: subject.name,
    code: subject.code,
    color: subject.color,
    total_lectures: total,
    attended_lectures: attended,
    missed_lectures: missed,
    current_percentage: currentPct,
    required_percentage: reqPct,
    status,
    lectures_needed_for_target: 0,
    safe_bunks_available: safeBunks,
    explanation,
  };
}
