import { Router } from 'express';
import { DEMO_USER_ID } from '../db/demoSeed.js';
import { dataStore } from '../db/store.js';
import { analyzeWorkloadAndBurnout, detectScheduleConflicts } from '../services/conflictEngine.js';

const router = Router();

router.post('/reset', (_req, res) => {
  try {
    const ds = dataStore.resetDemoData();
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

    res.json({
      reset: true,
      userId: DEMO_USER_ID,
      profile: ds.profile,
      summary: {
        subjects: ds.subjects.length,
        assignments: ds.assignments.length,
        exams: ds.exams.length,
        calendarEvents: ds.calendarEvents.length,
        conflictsCount: conflicts.length,
        workloadRisk: burnout.risk_level,
      },
      message: 'Demo workspace reset to clean B.Tech CSE Semester 5 baseline.',
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to reset demo workspace.' });
  }
});

router.get('/guided-steps', (_req, res) => {
  try {
    const steps = [
      {
        id: 'step-priority',
        stepNumber: 1,
        title: 'Check "What Should I Do Next?"',
        subtitle: 'AI Priority Engine',
        description:
          'See how CampusPilot AI scores your DBMS Lab assignment, overdue OS simulator, and weak DSA exam topics to pick the single best next block.',
        route: '/dashboard',
        endpoint: 'POST /api/ai/priority-engine',
        actionLabel: 'Run Priority Engine',
        highlightFeature: 'priority_engine',
      },
      {
        id: 'step-conflict',
        stepNumber: 2,
        title: 'Resolve the Class vs. Club Clash',
        subtitle: 'Conflict Detection',
        description:
          'Today at 15:30, your IEEE HackSprint sync overlaps with CS304 Machine Learning Lab. Review the conflict alert and shift the flexible club block.',
        route: '/calendar',
        endpoint: 'GET /api/calendar-events',
        actionLabel: 'Inspect Conflicts',
        highlightFeature: 'conflict_resolution',
      },
      {
        id: 'step-replan',
        stepNumber: 3,
        title: 'Recover Missed Study Work with "Replan My Week"',
        subtitle: 'Dynamic Rescheduler',
        description:
          'Yesterday’s OS CPU Scheduling Simulator session was missed. Replan your week to re-slot unfinished work without disturbing locked lectures.',
        route: '/planner',
        endpoint: 'POST /api/ai/replan-week',
        actionLabel: 'Preview Replan',
        highlightFeature: 'replan_week',
      },
      {
        id: 'step-inbox',
        stepNumber: 4,
        title: 'Convert a Campus Message via Smart Inbox',
        subtitle: 'NLP Announcement Parser',
        description:
          'Paste a WhatsApp or email announcement (e.g. "DBMS quiz next Wednesday at 10am and IEEE meeting tomorrow 5pm") to extract structured tasks.',
        route: '/smart-inbox',
        endpoint: 'POST /api/ai/smart-inbox',
        actionLabel: 'Try Smart Inbox',
        highlightFeature: 'smart_inbox',
      },
      {
        id: 'step-attendance',
        stepNumber: 5,
        title: 'Fix Operating Systems Attendance Risk (68%)',
        subtitle: 'Safe-Bunk Calculator',
        description:
          'Operating Systems is below your 75% threshold. Check how many consecutive lectures you must attend to recover and which subjects have safe bunks.',
        route: '/attendance',
        endpoint: 'GET /api/attendance',
        actionLabel: 'View Attendance',
        highlightFeature: 'attendance_tracker',
      },
      {
        id: 'step-exam',
        stepNumber: 6,
        title: 'Generate a DSA Mid-Sem Prep Plan',
        subtitle: 'Exam Planner & Weak Topics',
        description:
          'Build a day-by-day study and mock-test plan prioritizing weak topics like Dynamic Programming on Trees and Graph Algorithms.',
        route: '/exams',
        endpoint: 'POST /api/ai/exam-plan',
        actionLabel: 'Build Exam Plan',
        highlightFeature: 'exam_planner',
      },
      {
        id: 'step-burnout',
        stepNumber: 7,
        title: 'Inspect Workload & Burnout Radar',
        subtitle: 'Wellbeing Guardrails',
        description:
          'Check your daily study load, sleep protection window, and back-to-back streaks before committing to extra club duties.',
        route: '/analytics',
        endpoint: 'GET /api/ai/workload-analysis',
        actionLabel: 'Analyze Workload',
        highlightFeature: 'workload_analysis',
      },
    ];

    res.json({
      demoUserId: DEMO_USER_ID,
      totalSteps: steps.length,
      steps,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load guided steps.' });
  }
});

export default router;
