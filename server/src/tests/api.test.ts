import fs from 'fs';
import request from 'supertest';
import { afterAll, describe, expect, it, vi } from 'vitest';

const tempStorePath = vi.hoisted(() => {
  const file = `/tmp/campuspilot-api-test-${Date.now()}.json`;
  process.env.LOCAL_STORE_PATH = file;
  process.env.COVEXCODE_API_KEY = '';
  process.env.OPENAI_API_KEY = '';
  return file;
});

import { createApp } from '../app.js';

const app = createApp();

afterAll(() => {
  try {
    if (fs.existsSync(tempStorePath)) {
      fs.unlinkSync(tempStorePath);
    }
  } catch {
    // Ignore cleanup errors
  }
});

describe('CampusPilot AI End-to-End API & Security Suite', () => {
  it('rejects unauthenticated requests to protected endpoints', async () => {
    const res = await request(app).get('/api/dashboard');
    expect(res.status).toBe(401);
  });

  it('supports signup, login, onboarding, and isolates users from each other', async () => {
    const emailA = `student_a_${Date.now()}@uni.edu`;
    const emailB = `student_b_${Date.now()}@uni.edu`;

    const signupA = await request(app)
      .post('/api/auth/signup')
      .send({ email: emailA, password: 'Password123!', full_name: 'Student A' });
    expect(signupA.status).toBe(201);
    const tokenA = signupA.body.token;

    const signupB = await request(app)
      .post('/api/auth/signup')
      .send({ email: emailB, password: 'Password123!', full_name: 'Student B' });
    expect(signupB.status).toBe(201);
    const tokenB = signupB.body.token;

    // Student A creates an assignment
    const createAsgn = await request(app)
      .post('/api/assignments')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        title: 'Private Assignment A',
        subject_name: 'Algorithms',
        deadline: new Date(Date.now() + 86400000).toISOString(),
        estimated_minutes: 60,
        priority: 'high',
      });
    expect(createAsgn.status).toBe(201);
    const asgnId = createAsgn.body.assignment.id;

    // Student B cannot see or edit Student A's assignment
    const listB = await request(app)
      .get('/api/assignments')
      .set('Authorization', `Bearer ${tokenB}`);
    expect(listB.status).toBe(200);
    expect(listB.body.assignments.some((a: { id: string }) => a.id === asgnId)).toBe(false);

    const patchByB = await request(app)
      .patch(`/api/assignments/${asgnId}`)
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ status: 'completed' });
    expect(patchByB.status).toBe(404);
  });

  it('completes full student productivity workflow in Demo Mode', async () => {
    // 1. Launch Demo Mode
    const demoRes = await request(app).post('/api/auth/demo');
    expect(demoRes.status).toBe(200);
    const token = demoRes.body.token;

    // 2. Paste announcement into Smart Inbox
    const extractRes = await request(app)
      .post('/api/smart-inbox/extract')
      .set('Authorization', `Bearer ${token}`)
      .send({
        message:
          'Everyone must submit the DBMS assignment by Monday at 11:59 PM. IEEE management meeting is tomorrow at 4 PM.',
      });
    expect(extractRes.status).toBe(200);
    expect(extractRes.body.items.length).toBe(2);

    // 3. Confirm extracted items
    const confirmRes = await request(app)
      .post('/api/smart-inbox/confirm')
      .set('Authorization', `Bearer ${token}`)
      .send({ items: extractRes.body.items });
    expect(confirmRes.status).toBe(201);
    expect(confirmRes.body.savedCount).toBe(2);

    // 4. Generate Weekly Plan
    const planRes = await request(app)
      .post('/api/planner/generate')
      .set('Authorization', `Bearer ${token}`)
      .send({ apply: true });
    expect(planRes.status).toBe(200);
    expect(planRes.body.events.length).toBeGreaterThan(0);

    // 5. Identify conflict & resolve it
    const eventsRes = await request(app)
      .get('/api/events')
      .set('Authorization', `Bearer ${token}`);
    expect(eventsRes.status).toBe(200);
    expect(eventsRes.body.conflicts.length).toBeGreaterThan(0);
    const firstRes = eventsRes.body.conflicts[0].suggested_resolutions[0];
    if (firstRes) {
      const resolveRes = await request(app)
        .post('/api/conflicts/resolve')
        .set('Authorization', `Bearer ${token}`)
        .send({
          event_id: firstRes.event_id,
          proposed_start: firstRes.proposed_start,
          proposed_end: firstRes.proposed_end,
        });
      expect(resolveRes.status).toBe(200);
    }

    // 6. Complete a Focus study session
    const focusRes = await request(app)
      .post('/api/focus')
      .set('Authorization', `Bearer ${token}`)
      .send({
        task_title: 'DBMS B+ Tree Lab',
        subject_name: 'Database Management Systems',
        duration_minutes: 25,
        mode: 'focus',
        completed: true,
        started_at: new Date(Date.now() - 25 * 60000).toISOString(),
        ended_at: new Date().toISOString(),
      });
    expect(focusRes.status).toBe(201);

    // 7. Dynamically Reschedule ("Replan My Week")
    const replanPreview = await request(app)
      .post('/api/planner/replan')
      .set('Authorization', `Bearer ${token}`)
      .send({ apply: false });
    expect(replanPreview.status).toBe(200);
    expect(replanPreview.body.proposedEvents.length).toBeGreaterThan(0);

    const replanApply = await request(app)
      .post('/api/planner/replan')
      .set('Authorization', `Bearer ${token}`)
      .send({ apply: true, proposedEvents: replanPreview.body.proposedEvents });
    expect(replanApply.status).toBe(200);
    expect(replanApply.body.applied).toBe(true);

    // 8. Export ICS
    const icsRes = await request(app)
      .get('/api/events/export.ics')
      .set('Authorization', `Bearer ${token}`);
    expect(icsRes.status).toBe(200);
    expect(icsRes.text).toContain('BEGIN:VCALENDAR');
  });

  it('rejects invalid timetable file uploads gracefully', async () => {
    const demoRes = await request(app).post('/api/auth/demo');
    const token = demoRes.body.token;

    const badUpload = await request(app)
      .post('/api/timetable/scan')
      .set('Authorization', `Bearer ${token}`)
      .attach('file', Buffer.from('not-an-exe'), {
        filename: 'malware.exe',
        contentType: 'application/x-msdownload',
      });
    expect(badUpload.status).toBe(400);
  });
});
