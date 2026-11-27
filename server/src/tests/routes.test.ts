import fs from 'fs';
import request from 'supertest';
import { afterAll, describe, expect, it, vi } from 'vitest';

const tempStorePath = vi.hoisted(() => {
  const file = `/tmp/campuspilot-routes-test-${Date.now()}.json`;
  process.env.LOCAL_STORE_PATH = file;
  process.env.COVEXCODE_API_KEY = '';
  process.env.OPENAI_API_KEY = '';
  return file;
});

import { DEMO_USER_ID } from '../db/demoSeed.js';
import { dataStore } from '../db/store.js';
import { createServerApp } from '../index.js';

const app = createServerApp();

describe('CampusPilot AI Backend Entry & Route Integration Suite', () => {
  afterAll(() => {
    dataStore.resetDemoData();
    try {
      if (fs.existsSync(tempStorePath)) {
        fs.unlinkSync(tempStorePath);
      }
    } catch {
      // Ignore cleanup errors
    }
  });

  it('exposes /api/health with CORS and helmet headers', async () => {
    const res = await request(app)
      .get('/api/health')
      .set('Origin', 'http://localhost:5173');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.headers['access-control-allow-origin']).toBe('http://localhost:5173');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['ratelimit-limit']).toBeDefined();
  });

  it('handles register, login, demo-login, reset-password, and X-User-Id isolation', async () => {
    const email = `route_user_${Date.now()}@uni.edu`;
    const reg = await request(app)
      .post('/api/auth/register')
      .send({ email, password: 'Password123!', full_name: 'Route Tester' });
    expect(reg.status).toBe(201);
    expect(reg.body.token).toBeTruthy();
    const userId = reg.body.userId;

    const reset = await request(app)
      .post('/api/auth/reset-password')
      .send({ email, new_password: 'NewPassword456!' });
    expect(reset.status).toBe(200);

    const login = await request(app)
      .post('/api/auth/login')
      .send({ email, password: 'NewPassword456!' });
    expect(login.status).toBe(200);
    expect(login.body.userId).toBe(userId);

    const demoLogin = await request(app).post('/api/auth/demo-login');
    expect(demoLogin.status).toBe(200);
    expect(demoLogin.body.userId).toBe(DEMO_USER_ID);
    expect(demoLogin.body.isDemo).toBe(true);

    // X-User-Id local dev auth scoping check
    const unauth = await request(app).get('/api/profile');
    expect(unauth.status).toBe(401);

    const profileA = await request(app)
      .get('/api/profile')
      .set('X-User-Id', userId);
    expect(profileA.status).toBe(200);
    expect(profileA.body.profile.id).toBe(userId);
  });

  it('supports full scoped CRUD across all entities in data.ts', async () => {
    const devUser = `dev-crud-${Date.now()}`;
    const headers = { 'X-User-Id': devUser };

    // Profile & preferences
    const putProf = await request(app)
      .put('/api/profile')
      .set(headers)
      .send({ full_name: 'Dev Student', university: 'IIT Demo' });
    expect(putProf.status).toBe(200);
    expect(putProf.body.profile.full_name).toBe('Dev Student');

    const putPref = await request(app)
      .put('/api/preferences')
      .set(headers)
      .send({ daily_study_hours_target: 4 });
    expect(putPref.status).toBe(200);
    expect(putPref.body.preferences.daily_study_hours_target).toBe(4);

    // Subjects CRUD + attendance
    const subjRes = await request(app)
      .post('/api/subjects')
      .set(headers)
      .send({ name: 'Distributed Systems', code: 'CS501' });
    expect(subjRes.status).toBe(201);
    const subjectId = subjRes.body.subject.id;

    const attPost = await request(app)
      .post('/api/attendance')
      .set(headers)
      .send({ subject_id: subjectId, status: 'present' });
    expect(attPost.status).toBe(201);
    const attId = attPost.body.record.id;

    const attPut = await request(app)
      .put(`/api/attendance/${attId}`)
      .set(headers)
      .send({ status: 'absent' });
    expect(attPut.status).toBe(200);

    const attDel = await request(app)
      .delete(`/api/attendance/${attId}`)
      .set(headers);
    expect(attDel.status).toBe(200);

    // Assignments CRUD
    const asgnPost = await request(app)
      .post('/api/assignments')
      .set(headers)
      .send({
        title: 'Raft Consensus Paper',
        subject_name: 'Distributed Systems',
        deadline: new Date(Date.now() + 86400000).toISOString(),
        priority: 'high',
      });
    expect(asgnPost.status).toBe(201);
    const asgnId = asgnPost.body.assignment.id;

    const asgnPut = await request(app)
      .put(`/api/assignments/${asgnId}`)
      .set(headers)
      .send({ status: 'completed' });
    expect(asgnPut.status).toBe(200);
    expect(asgnPut.body.assignment.status).toBe('completed');

    // Exams & Exam Topics CRUD
    const examPost = await request(app)
      .post('/api/exams')
      .set(headers)
      .send({
        subject_name: 'Distributed Systems',
        title: 'Midterm Exam',
        exam_date: new Date(Date.now() + 5 * 86400000).toISOString(),
      });
    expect(examPost.status).toBe(201);
    const examId = examPost.body.exam.id;

    const topicPost = await request(app)
      .post('/api/exam-topics')
      .set(headers)
      .send({ exam_id: examId, title: 'Paxos', is_weak: true });
    expect(topicPost.status).toBe(201);
    const topicId = topicPost.body.topic.id;

    expect((await request(app).put(`/api/exam-topics/${topicId}`).set(headers).send({ status: 'in_progress' })).status).toBe(200);
    expect((await request(app).delete(`/api/exam-topics/${topicId}`).set(headers)).status).toBe(200);

    // Clubs & Club tasks CRUD
    const clubPost = await request(app)
      .post('/api/clubs')
      .set(headers)
      .send({ name: 'Systems Club', role: 'Lead' });
    expect(clubPost.status).toBe(201);
    const clubId = clubPost.body.club.id;

    const startIso = new Date(Date.now() + 3600000).toISOString();
    const endIso = new Date(Date.now() + 7200000).toISOString();
    const ctPost = await request(app)
      .post('/api/club-tasks')
      .set(headers)
      .send({ club_id: clubId, title: 'Workshop Prep', start_time: startIso, end_time: endIso });
    expect(ctPost.status).toBe(201);
    const ctId = ctPost.body.task.id;
    expect((await request(app).delete(`/api/club-tasks/${ctId}`).set(headers)).status).toBe(200);
    expect((await request(app).delete(`/api/clubs/${clubId}`).set(headers)).status).toBe(200);

    // Calendar events & Study sessions & Focus sessions & Notifications & Achievements
    const evPost = await request(app)
      .post('/api/calendar-events')
      .set(headers)
      .send({ title: 'Study Block', category: 'study', start_time: startIso, end_time: endIso });
    expect(evPost.status).toBe(201);
    const evId = evPost.body.event.id;
    expect((await request(app).put(`/api/calendar-events/${evId}`).set(headers).send({ is_completed: true })).status).toBe(200);
    expect((await request(app).delete(`/api/calendar-events/${evId}`).set(headers)).status).toBe(200);

    const ssPost = await request(app)
      .post('/api/study-sessions')
      .set(headers)
      .send({ title: 'Evening Review', planned_start: startIso, planned_end: endIso });
    expect(ssPost.status).toBe(201);
    expect((await request(app).delete(`/api/study-sessions/${ssPost.body.session.id}`).set(headers)).status).toBe(200);

    const focusPost = await request(app)
      .post('/api/focus-sessions')
      .set(headers)
      .send({
        task_title: 'Deep Focus',
        duration_minutes: 30,
        mode: 'focus',
        completed: true,
        started_at: new Date(Date.now() - 1800000).toISOString(),
        ended_at: new Date().toISOString(),
      });
    expect(focusPost.status).toBe(201);

    const notifsGet = await request(app).get('/api/notifications').set(headers);
    expect(notifsGet.status).toBe(200);
    const notifsPut = await request(app).put('/api/notifications').set(headers).send({ is_read: true });
    expect(notifsPut.status).toBe(200);

    const achPost = await request(app)
      .post('/api/achievements')
      .set(headers)
      .send({ title: 'Early Adopter', xp: 100 });
    expect(achPost.status).toBe(201);
    const achGet = await request(app).get('/api/achievements').set(headers);
    expect(achGet.status).toBe(200);
    expect(achGet.body.totalXp).toBeGreaterThanOrEqual(100);

    // Clean up created entities
    expect((await request(app).delete(`/api/exams/${examId}`).set(headers)).status).toBe(200);
    expect((await request(app).delete(`/api/assignments/${asgnId}`).set(headers)).status).toBe(200);
    expect((await request(app).delete(`/api/subjects/${subjectId}`).set(headers)).status).toBe(200);
  });

  it('runs demo routes and all /api/ai/* endpoints', async () => {
    const resetRes = await request(app).post('/api/demo/reset');
    expect(resetRes.status).toBe(200);
    expect(resetRes.body.userId).toBe(DEMO_USER_ID);

    const stepsRes = await request(app).get('/api/demo/guided-steps');
    expect(stepsRes.status).toBe(200);
    expect(stepsRes.body.steps.length).toBeGreaterThanOrEqual(5);

    const headers = { 'X-User-Id': DEMO_USER_ID };

    const priorityRes = await request(app)
      .post('/api/ai/priority-engine')
      .set(headers)
      .send({ availableMinutes: 90, energyLevel: 'high' });
    expect(priorityRes.status).toBe(200);
    expect(priorityRes.body.recommendation.question).toBe('What Should I Do Next?');
    expect(priorityRes.body.rankedTasks.length).toBeGreaterThan(0);

    const workloadRes = await request(app)
      .get('/api/ai/workload-analysis')
      .set(headers);
    expect(workloadRes.status).toBe(200);
    expect(workloadRes.body.risk_level).toBeDefined();
    expect(Array.isArray(workloadRes.body.dailyBreakdown)).toBe(true);

    const genRes = await request(app)
      .post('/api/ai/generate-schedule')
      .set(headers)
      .send({ apply: false });
    expect(genRes.status).toBe(200);
    expect(genRes.body.events.length).toBeGreaterThan(0);

    const replanRes = await request(app)
      .post('/api/ai/replan-week')
      .set(headers)
      .send({ apply: false });
    expect(replanRes.status).toBe(200);
    expect(replanRes.body.proposedEvents.length).toBeGreaterThan(0);

    const inboxRes = await request(app)
      .post('/api/ai/smart-inbox')
      .set(headers)
      .send({ message: 'Submit DBMS lab assignment tomorrow at 6 PM and IEEE sync Friday at 4 PM.' });
    expect(inboxRes.status).toBe(200);
    expect(inboxRes.body.items.length).toBeGreaterThan(0);

    const scanRes = await request(app)
      .post('/api/ai/scan-timetable')
      .set(headers)
      .attach('file', Buffer.from('Monday 09:00-10:00 Data Structures CS-101\nTuesday 11:00-12:00 Operating Systems CS-204'), {
        filename: 'timetable.txt',
        contentType: 'text/plain',
      });
    expect(scanRes.status).toBe(200);
    expect(scanRes.body.rows.length).toBeGreaterThan(0);

    const examPlanRes = await request(app)
      .post('/api/ai/exam-plan')
      .set(headers)
      .send({ apply: false });
    expect(examPlanRes.status).toBe(200);
    expect(examPlanRes.body.sessions.length).toBeGreaterThan(0);

    const chatRes = await request(app)
      .post('/api/ai/chat')
      .set(headers)
      .send({ message: 'What is my most urgent assignment and attendance risk?' });
    expect(chatRes.status).toBe(200);
    expect(typeof chatRes.body.reply).toBe('string');
    expect(chatRes.body.reply.length).toBeGreaterThan(10);
  }, 20000);
});
