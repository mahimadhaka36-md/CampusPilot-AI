import { v4 as uuid } from 'uuid';
import { UserDataset } from '../db/demoSeed.js';
import { callConversationalAI, sanitizeUntrustedText } from './aiAdapter.js';
import { calculateSubjectAttendance } from './attendanceEngine.js';
import { analyzeWorkloadAndBurnout, detectScheduleConflicts } from './conflictEngine.js';

export interface AssistantReply {
  message: string;
  mode: 'live_ai' | 'rule_fallback';
  provider: string;
  proposed_actions: Array<{
    id: string;
    action_type: 'reschedule_week' | 'create_assignment' | 'create_event' | 'generate_exam_plan';
    summary: string;
    payload: Record<string, unknown>;
    applied: boolean;
  }>;
}

function summarizeStudentContext(ds: UserDataset): string {
  const now = Date.now();
  const pendingAssignments = ds.assignments
    .filter((a) => a.status !== 'completed')
    .sort((a, b) => new Date(a.deadline).getTime() - new Date(b.deadline).getTime());

  const attendance = ds.subjects.map(calculateSubjectAttendance);
  const conflicts = detectScheduleConflicts({
    events: ds.calendarEvents,
    assignments: ds.assignments,
    exams: ds.exams,
    preferences: ds.preferences,
  });
  const burnout = analyzeWorkloadAndBurnout({
    events: ds.calendarEvents,
    assignments: ds.assignments,
    preferences: ds.preferences,
  });

  const todayEvents = ds.calendarEvents
    .filter((e) => new Date(e.start_time).toDateString() === new Date().toDateString())
    .sort((a, b) => new Date(a.start_time).getTime() - new Date(b.start_time).getTime());

  const tomorrow = new Date(now + 86400000);
  const tomorrowEvents = ds.calendarEvents
    .filter((e) => new Date(e.start_time).toDateString() === tomorrow.toDateString())
    .sort((a, b) => new Date(a.start_time).getTime() - new Date(b.start_time).getTime());

  return JSON.stringify({
    current_time: new Date().toISOString(),
    timezone: ds.preferences.timezone,
    degree: ds.profile.degree,
    semester: ds.profile.semester,
    wake_sleep: `${ds.preferences.wake_time}-${ds.preferences.sleep_time}`,
    today_events: todayEvents.map((e) => ({
      title: e.title,
      category: e.category,
      start: e.start_time,
      end: e.end_time,
    })),
    tomorrow_events: tomorrowEvents.map((e) => ({
      title: e.title,
      category: e.category,
      start: e.start_time,
      end: e.end_time,
    })),
    pending_assignments: pendingAssignments.map((a) => ({
      id: a.id,
      title: a.title,
      subject: a.subject_name,
      priority: a.priority,
      status: a.status,
      deadline: a.deadline,
      estimated_minutes: a.estimated_minutes,
    })),
    exams: ds.exams.map((ex) => ({
      id: ex.id,
      title: ex.title,
      subject: ex.subject_name,
      date: ex.exam_date,
    })),
    attendance: attendance.map((a) => ({
      subject: a.subject_name,
      pct: a.current_percentage,
      required: a.required_percentage,
      safe_bunks: a.safe_bunks_available,
      needed: a.lectures_needed_for_target,
    })),
    conflicts: conflicts.map((c) => ({ title: c.title, severity: c.severity })),
    workload_risk: { level: burnout.risk_level, alerts: burnout.alerts.map((a) => a.title) },
  });
}

export async function generateCampusAssistantReply(
  ds: UserDataset,
  rawQuestion: string
): Promise<AssistantReply> {
  const question = sanitizeUntrustedText(rawQuestion, 1500);
  const lower = question.toLowerCase();

  const attendanceList = ds.subjects.map(calculateSubjectAttendance);
  const conflicts = detectScheduleConflicts({
    events: ds.calendarEvents,
    assignments: ds.assignments,
    exams: ds.exams,
    preferences: ds.preferences,
  });
  const burnout = analyzeWorkloadAndBurnout({
    events: ds.calendarEvents,
    assignments: ds.assignments,
    preferences: ds.preferences,
  });

  const pendingAssignments = ds.assignments
    .filter((a) => a.status !== 'completed')
    .sort((a, b) => new Date(a.deadline).getTime() - new Date(b.deadline).getTime());

  // Build proposed actionable suggestions requiring explicit user confirmation
  const proposedActions: AssistantReply['proposed_actions'] = [];

  if (/\breschedule\b|\breplan\b|\bunfinished\b|\bmissed\b/.test(lower)) {
    proposedActions.push({
      id: uuid(),
      action_type: 'reschedule_week',
      summary: 'Run "Replan My Week" to redistribute unfinished/missed tasks around locked classes.',
      payload: {},
      applied: false,
    });
  }

  const matchedExam = ds.exams.find(
    (ex) =>
      lower.includes(ex.subject_name.toLowerCase()) ||
      lower.includes(ex.title.toLowerCase()) ||
      (lower.includes('dsa') && ex.subject_name.toLowerCase().includes('data structures'))
  );
  if (matchedExam && /\bplan\b|\bprep\b|\bstudy\b|\bexam\b/.test(lower)) {
    proposedActions.push({
      id: uuid(),
      action_type: 'generate_exam_plan',
      summary: `Generate and add study & mock test sessions for "${matchedExam.title}" to your calendar.`,
      payload: { examId: matchedExam.id },
      applied: false,
    });
  }

  // Try live AI first if configured (note: never send email/full_name PII)
  const aiRes = await callConversationalAI({
    systemPrompt: `You are CampusPilot AI, an intelligent university student productivity companion.
Answer strictly using the provided student schedule JSON data. Never fabricate classes, grades, or deadlines.
If suggesting schedule modifications, state clearly that the student should confirm before applying changes.
Student Data (anonymized): ${summarizeStudentContext(ds)}`,
    userPrompt: question,
    maxTokens: 700,
  });

  if (aiRes.ok) {
    return {
      message: aiRes.text,
      mode: 'live_ai',
      provider: `${aiRes.provider}:${aiRes.model}`,
      proposed_actions: proposedActions,
    };
  }

  // Grounded deterministic rule-based assistant using real user dataset
  const lines: string[] = [];

  if (/attendance|miss|bunk|75%|percentage/.test(lower)) {
    lines.push('**Attendance Breakdown (Real Stored Data):**');
    for (const a of attendanceList) {
      lines.push(`- **${a.subject_name}**: ${a.explanation}`);
    }
  } else if (/which assignment|complete first|priority|deadline|due/.test(lower)) {
    if (pendingAssignments.length === 0) {
      lines.push('All assignments are currently marked completed! Great job.');
    } else {
      const top = pendingAssignments[0];
      lines.push(
        `**Top Priority Assignment:** "${top.title}" (${top.subject_name}) — priority **${top.priority.toUpperCase()}**, status **${top.status}**, due ${new Date(
          top.deadline
        ).toLocaleString()} (est. ${top.estimated_minutes} min).`
      );
      if (pendingAssignments.length > 1) {
        lines.push('\n**Next in queue:**');
        for (const a of pendingAssignments.slice(1, 4)) {
          lines.push(`- ${a.title} (${a.subject_name}) — due ${new Date(a.deadline).toLocaleDateString()}`);
        }
      }
    }
  } else if (/free time|tomorrow/.test(lower)) {
    const tomorrow = new Date(Date.now() + 86400000);
    const tEvents = ds.calendarEvents
      .filter((e) => new Date(e.start_time).toDateString() === tomorrow.toDateString())
      .sort((a, b) => new Date(a.start_time).getTime() - new Date(b.start_time).getTime());
    const busyMins = tEvents.reduce(
      (sum, e) => sum + (new Date(e.end_time).getTime() - new Date(e.start_time).getTime()) / 60000,
      0
    );
    lines.push(
      `Tomorrow (${tomorrow.toDateString()}) has **${tEvents.length} scheduled event(s)** totaling **${(
        busyMins / 60
      ).toFixed(1)}h**.`
    );
    if (tEvents.length > 0) {
      for (const e of tEvents) {
        lines.push(
          `- ${new Date(e.start_time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}–${new Date(
            e.end_time
          ).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}: ${e.title}`
        );
      }
    }
    lines.push(
      `Within your ${ds.preferences.wake_time}–${ds.preferences.sleep_time} window, you have roughly **${Math.max(
        0,
        14 - busyMins / 60
      ).toFixed(1)}h** of open/meal-buffer time available.`
    );
  } else if (/club|conflict|clash|attend/.test(lower)) {
    if (conflicts.length === 0) {
      lines.push('No scheduling conflicts detected right now — your club activities and classes are cleanly separated.');
    } else {
      lines.push(`**${conflicts.length} Schedule Conflict(s) Detected:**`);
      for (const c of conflicts) {
        lines.push(`- **${c.title}**: ${c.description}`);
        if (c.suggested_resolutions[0]) {
          lines.push(`  *Suggestion:* ${c.suggested_resolutions[0].label}`);
        }
      }
    }
  } else if (/overload|burnout|stress|tired|heavy/.test(lower)) {
    lines.push(
      `**Workload & Burnout Analysis:** Current workload risk is **${burnout.risk_level.toUpperCase()}** (score ${burnout.score}/100).`
    );
    if (burnout.alerts.length === 0) {
      lines.push('Your study hours, breaks, and sleep window look well-balanced.');
    } else {
      for (const al of burnout.alerts) {
        lines.push(`- **${al.title}**: ${al.explanation} *Fix:* ${al.recommendation}`);
      }
    }
  } else if (matchedExam) {
    const topics = ds.examTopics.filter((t) => t.exam_id === matchedExam.id);
    const weakTopics = topics.filter((t) => t.is_weak);
    lines.push(
      `**${matchedExam.title}** is on **${new Date(matchedExam.exam_date).toLocaleString()}** (${matchedExam.venue || 'TBD'}).`
    );
    lines.push(
      `You have ${topics.length} tracked topic(s), including ${weakTopics.length} weak topic(s) (${
        weakTopics.map((t) => t.title).join(', ') || 'none'
      }). Confirm the action below to insert a day-by-day preparation plan into your calendar.`
    );
  } else if (/reschedule|replan|unfinished/.test(lower)) {
    const missed = ds.studySessions.filter((s) => s.status === 'missed');
    const overdue = ds.assignments.filter((a) => a.status === 'overdue');
    lines.push(
      `I found **${missed.length} missed study session(s)** and **${overdue.length} overdue assignment(s)**.`
    );
    lines.push(
      'I will preserve all locked lectures and exams, and place flexible recovery blocks into open preferred study slots. Click **Confirm & Apply** below to execute "Replan My Week".'
    );
  } else {
    // Default: "What should I study today?"
    const nextAsgn = pendingAssignments[0];
    const atRiskSubj = attendanceList.find((a) => a.status === 'at_risk');
    lines.push(`**Today's Recommended Focus (${new Date().toDateString()}):**`);
    if (nextAsgn) {
      lines.push(
        `1. **Primary Task:** Work on **${nextAsgn.title}** (${nextAsgn.subject_name}) — ${nextAsgn.priority} priority, due ${new Date(
          nextAsgn.deadline
        ).toLocaleString()}.`
      );
    }
    if (conflicts.length > 0) {
      lines.push(`2. **Resolve Conflict:** ${conflicts[0].title}.`);
    }
    if (atRiskSubj) {
      lines.push(
        `3. **Attendance Alert:** ${atRiskSubj.subject_name} is at ${atRiskSubj.current_percentage}% (attend next ${atRiskSubj.lectures_needed_for_target} class(es)).`
      );
    }
    if (ds.exams[0]) {
      lines.push(
        `4. **Exam Prep:** Upcoming **${ds.exams[0].title}** on ${new Date(
          ds.exams[0].exam_date
        ).toLocaleDateString()}.`
      );
    }
  }

  return {
    message: lines.join('\n'),
    mode: 'rule_fallback',
    provider: 'deterministic-campus-assistant-v1',
    proposed_actions: proposedActions,
  };
}
