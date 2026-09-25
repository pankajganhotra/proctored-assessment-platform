import { getModelToken } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Role } from '../src/common/enums/role.enum';
import { AttemptsService } from '../src/modules/attempts/attempts.service';
import { Attempt } from '../src/modules/attempts/schemas/attempt.schema';
import { UsersService } from '../src/modules/users/users.service';
import { closeTestApp, createTestApp, TestContext } from './test-app';

jest.setTimeout(120_000);

interface Session {
  token: string;
  id: string;
}

describe('Assessment platform (e2e)', () => {
  let ctx: TestContext;
  let admin: Session;
  let otherAdmin: Session;
  let alice: Session;
  let bob: Session;

  const auth = (session: Session) => ({ Authorization: `Bearer ${session.token}` });

  async function login(email: string, password: string): Promise<Session> {
    const res = await ctx.http().post('/api/auth/login').send({ email, password }).expect(200);
    return { token: res.body.accessToken, id: res.body.user.id };
  }

  async function register(name: string, email: string): Promise<Session> {
    const res = await ctx
      .http()
      .post('/api/auth/register')
      .send({ name, email, password: 'Password1' })
      .expect(201);
    return { token: res.body.accessToken, id: res.body.user.id };
  }

  /** Creates, fills, publishes and assigns an assessment. Returns ids needed by tests. */
  async function publishedAssessment(
    options: { maxViolations?: number; negativeMarking?: boolean; candidates?: Session[] } = {},
  ) {
    const created = await ctx
      .http()
      .post('/api/admin/assessments')
      .set(auth(admin))
      .send({
        title: 'Backend basics',
        durationMinutes: 30,
        negativeMarking: options.negativeMarking ?? true,
        proctoring: { maxViolations: options.maxViolations ?? 0 },
      })
      .expect(201);
    const assessmentId: string = created.body.id;

    const single = await ctx
      .http()
      .post(`/api/admin/assessments/${assessmentId}/questions`)
      .set(auth(admin))
      .send({
        type: 'single_choice',
        prompt: 'Status code for created?',
        marks: 2,
        negativeMarks: 1,
        options: [
          { text: '200', isCorrect: false },
          { text: '201', isCorrect: true },
        ],
      })
      .expect(201);

    const multiple = await ctx
      .http()
      .post(`/api/admin/assessments/${assessmentId}/questions`)
      .set(auth(admin))
      .send({
        type: 'multiple_choice',
        prompt: 'Idempotent methods?',
        marks: 3,
        negativeMarks: 1,
        options: [
          { text: 'GET', isCorrect: true },
          { text: 'POST', isCorrect: false },
          { text: 'PUT', isCorrect: true },
        ],
      })
      .expect(201);

    const shortAnswer = await ctx
      .http()
      .post(`/api/admin/assessments/${assessmentId}/questions`)
      .set(auth(admin))
      .send({ type: 'short_answer', prompt: 'Explain REST', marks: 5 })
      .expect(201);

    await ctx.http().post(`/api/admin/assessments/${assessmentId}/publish`).set(auth(admin)).expect(200);

    const candidates = options.candidates ?? [alice, bob];
    await ctx
      .http()
      .post(`/api/admin/assessments/${assessmentId}/assignments`)
      .set(auth(admin))
      .send({ candidateIds: candidates.map((c) => c.id) })
      .expect(201);

    return {
      assessmentId,
      single: single.body,
      multiple: multiple.body,
      shortAnswer: shortAnswer.body,
    };
  }

  async function startAttempt(candidate: Session, assessmentId: string) {
    const list = await ctx.http().get('/api/candidate/assignments').set(auth(candidate)).expect(200);
    const assignment = list.body.find((a: { assessment: { id: string } }) => a.assessment.id === assessmentId);
    const res = await ctx
      .http()
      .post(`/api/candidate/assignments/${assignment.id}/start`)
      .set(auth(candidate))
      .expect(200);
    return { assignmentId: assignment.id as string, attempt: res.body };
  }

  beforeAll(async () => {
    ctx = await createTestApp();
    const users = ctx.app.get(UsersService);
    await users.create({ name: 'Admin', email: 'admin@test.dev', password: 'Password1', role: Role.Admin });
    await users.create({ name: 'Other Admin', email: 'other@test.dev', password: 'Password1', role: Role.Admin });
    admin = await login('admin@test.dev', 'Password1');
    otherAdmin = await login('other@test.dev', 'Password1');
    alice = await register('Alice', 'alice@test.dev');
    bob = await register('Bob', 'bob@test.dev');
  });

  afterAll(async () => {
    await closeTestApp(ctx);
  });

  describe('authentication and roles', () => {
    it('rejects requests without a token', async () => {
      await ctx.http().get('/api/auth/me').expect(401);
      await ctx.http().get('/api/admin/assessments').expect(401);
    });

    it('rejects a tampered token', async () => {
      await ctx.http().get('/api/auth/me').set('Authorization', `Bearer ${admin.token}x`).expect(401);
    });

    it('does not reveal whether an email exists on failed login', async () => {
      const wrongPassword = await ctx
        .http()
        .post('/api/auth/login')
        .send({ email: 'alice@test.dev', password: 'nope-nope1' })
        .expect(401);
      const unknownEmail = await ctx
        .http()
        .post('/api/auth/login')
        .send({ email: 'ghost@test.dev', password: 'nope-nope1' })
        .expect(401);
      expect(wrongPassword.body.message).toEqual(unknownEmail.body.message);
    });

    it('never lets self-registration create an admin', async () => {
      await ctx
        .http()
        .post('/api/auth/register')
        .send({ name: 'Mallory', email: 'mallory@test.dev', password: 'Password1', role: 'admin' })
        .expect(400);
    });

    it('keeps candidates out of admin endpoints and admins out of candidate endpoints', async () => {
      await ctx.http().get('/api/admin/assessments').set(auth(alice)).expect(403);
      await ctx.http().get('/api/candidate/assignments').set(auth(admin)).expect(403);
    });
  });

  describe('assessment authoring', () => {
    it('hides an admin\'s assessments from other admins', async () => {
      const { assessmentId } = await publishedAssessment();
      await ctx.http().get(`/api/admin/assessments/${assessmentId}`).set(auth(otherAdmin)).expect(404);
      await ctx
        .http()
        .get(`/api/admin/assessments/${assessmentId}/assignments`)
        .set(auth(otherAdmin))
        .expect(404);
    });

    it('locks published assessments', async () => {
      const { assessmentId } = await publishedAssessment();
      await ctx
        .http()
        .patch(`/api/admin/assessments/${assessmentId}`)
        .set(auth(admin))
        .send({ title: 'Changed' })
        .expect(409);
      await ctx
        .http()
        .post(`/api/admin/assessments/${assessmentId}/questions`)
        .set(auth(admin))
        .send({ type: 'short_answer', prompt: 'Late addition', marks: 1 })
        .expect(409);
    });

    it('refuses to publish an empty assessment', async () => {
      const created = await ctx
        .http()
        .post('/api/admin/assessments')
        .set(auth(admin))
        .send({ title: 'Empty', durationMinutes: 10 })
        .expect(201);
      await ctx.http().post(`/api/admin/assessments/${created.body.id}/publish`).set(auth(admin)).expect(400);
    });
  });

  describe('attempt flow', () => {
    it('runs a full attempt: start, resume, autosave, submit and score', async () => {
      const { assessmentId, single, multiple, shortAnswer } = await publishedAssessment();
      const { assignmentId, attempt } = await startAttempt(alice, assessmentId);

      // The answer key never reaches the candidate.
      expect(JSON.stringify(attempt)).not.toMatch(/isCorrect|correctOptionIds|referenceAnswer/);
      expect(attempt.questions).toHaveLength(3);
      expect(new Date(attempt.expiresAt).getTime() - new Date(attempt.startedAt).getTime()).toBe(30 * 60_000);

      // Starting again returns the same attempt.
      const again = await ctx
        .http()
        .post(`/api/candidate/assignments/${assignmentId}/start`)
        .set(auth(alice))
        .expect(200);
      expect(again.body.id).toBe(attempt.id);

      const save = (questionId: string, body: object) =>
        ctx.http().put(`/api/candidate/attempts/${attempt.id}/answers/${questionId}`).set(auth(alice)).send(body);

      await save(single.id, { selectedOptionIds: [single.options[1].id], seq: 1 }).expect(200);
      // Wrong on purpose: GET only, PUT missing.
      await save(multiple.id, { selectedOptionIds: [multiple.options[0].id], seq: 1 }).expect(200);
      await save(shortAnswer.id, { text: 'Resources over HTTP', seq: 1 }).expect(200);

      // A save that arrives late with an older sequence is ignored.
      const stale = await save(single.id, { selectedOptionIds: [single.options[0].id], seq: 0 }).expect(200);
      expect(stale.body.applied).toBe(false);

      // Resume after refresh returns the saved answers.
      const resumed = await ctx.http().get(`/api/candidate/attempts/${attempt.id}`).set(auth(alice)).expect(200);
      expect(resumed.body.answers[single.id].selectedOptionIds).toEqual([single.options[1].id]);
      expect(resumed.body.answers[shortAnswer.id].text).toBe('Resources over HTTP');

      const submitted = await ctx
        .http()
        .post(`/api/candidate/attempts/${attempt.id}/submit`)
        .set(auth(alice))
        .expect(200);
      expect(submitted.body.status).toBe('submitted');
      expect(submitted.body.submitReason).toBe('manual');
      // 2 for the single choice, -1 for the wrong multiple choice, short answer pending.
      expect(submitted.body.result).toMatchObject({
        score: 1,
        maxScore: 10,
        correctCount: 1,
        incorrectCount: 1,
        pendingReviewCount: 1,
      });

      // Admin grades the short answer and the total updates.
      const graded = await ctx
        .http()
        .put(`/api/admin/attempts/${attempt.id}/questions/${shortAnswer.id}/grade`)
        .set(auth(admin))
        .send({ awarded: 4, feedback: 'Good' })
        .expect(200);
      expect(graded.body.result).toMatchObject({ score: 5, pendingReviewCount: 0 });
    });

    it('accepts only one of several concurrent submissions', async () => {
      const { assessmentId } = await publishedAssessment();
      const { attempt } = await startAttempt(alice, assessmentId);

      const responses = await Promise.all(
        Array.from({ length: 5 }, () =>
          ctx.http().post(`/api/candidate/attempts/${attempt.id}/submit`).set(auth(alice)),
        ),
      );
      const statuses = responses.map((r) => r.status).sort();
      expect(statuses).toEqual([200, 409, 409, 409, 409]);
    });

    it('creates a single attempt when start is called concurrently', async () => {
      const { assessmentId } = await publishedAssessment();
      const list = await ctx.http().get('/api/candidate/assignments').set(auth(bob)).expect(200);
      const assignment = list.body.find((a: { assessment: { id: string } }) => a.assessment.id === assessmentId);

      const responses = await Promise.all(
        Array.from({ length: 4 }, () =>
          ctx.http().post(`/api/candidate/assignments/${assignment.id}/start`).set(auth(bob)),
        ),
      );
      const ids = new Set(responses.map((r) => r.body.id));
      expect(responses.every((r) => r.status === 200)).toBe(true);
      expect(ids.size).toBe(1);
    });

    it('rejects answers for options that belong to another question', async () => {
      const { assessmentId, single, multiple } = await publishedAssessment();
      const { attempt } = await startAttempt(alice, assessmentId);
      await ctx
        .http()
        .put(`/api/candidate/attempts/${attempt.id}/answers/${single.id}`)
        .set(auth(alice))
        .send({ selectedOptionIds: [multiple.options[0].id], seq: 1 })
        .expect(400);
    });
  });

  describe('attempt isolation', () => {
    it('does not let a candidate read or modify another candidate\'s attempt', async () => {
      const { assessmentId, single } = await publishedAssessment();
      const { assignmentId, attempt } = await startAttempt(alice, assessmentId);

      await ctx.http().get(`/api/candidate/attempts/${attempt.id}`).set(auth(bob)).expect(404);
      await ctx
        .http()
        .put(`/api/candidate/attempts/${attempt.id}/answers/${single.id}`)
        .set(auth(bob))
        .send({ selectedOptionIds: [single.options[0].id], seq: 1 })
        .expect(404);
      await ctx.http().post(`/api/candidate/attempts/${attempt.id}/submit`).set(auth(bob)).expect(404);
      await ctx
        .http()
        .post(`/api/candidate/attempts/${attempt.id}/events`)
        .set(auth(bob))
        .send({ events: [{ type: 'tab_switch', occurredAt: new Date().toISOString() }] })
        .expect(404);
      await ctx.http().post(`/api/candidate/assignments/${assignmentId}/start`).set(auth(bob)).expect(404);
    });

    it('does not show an attempt to an admin who does not own the assessment', async () => {
      const { assessmentId } = await publishedAssessment();
      const { attempt } = await startAttempt(alice, assessmentId);
      await ctx.http().get(`/api/admin/attempts/${attempt.id}`).set(auth(otherAdmin)).expect(404);
      await ctx.http().get(`/api/admin/attempts/${attempt.id}/events`).set(auth(otherAdmin)).expect(404);
    });

    it('only lets assigned candidates start', async () => {
      const carol = await register('Carol', `carol-${Date.now()}@test.dev`);
      await publishedAssessment();
      const list = await ctx.http().get('/api/candidate/assignments').set(auth(carol)).expect(200);
      expect(list.body).toEqual([]);
    });
  });

  describe('timer', () => {
    it('closes an expired attempt and rejects further answers', async () => {
      const { assessmentId, single } = await publishedAssessment();
      const { attempt } = await startAttempt(alice, assessmentId);

      await ctx
        .http()
        .put(`/api/candidate/attempts/${attempt.id}/answers/${single.id}`)
        .set(auth(alice))
        .send({ selectedOptionIds: [single.options[1].id], seq: 1 })
        .expect(200);

      const attempts = ctx.app.get<Model<Attempt>>(getModelToken(Attempt.name));
      await attempts.updateOne({ _id: attempt.id }, { $set: { expiresAt: new Date(Date.now() - 1000) } });

      await ctx
        .http()
        .put(`/api/candidate/attempts/${attempt.id}/answers/${single.id}`)
        .set(auth(alice))
        .send({ selectedOptionIds: [single.options[0].id], seq: 2 })
        .expect(409);

      const res = await ctx.http().get(`/api/candidate/attempts/${attempt.id}`).set(auth(alice)).expect(200);
      expect(res.body.status).toBe('submitted');
      expect(res.body.submitReason).toBe('timer_expired');
      // The answer saved before expiry counts.
      expect(res.body.result.score).toBe(2);
    });

    it('auto-submits abandoned attempts in the background sweep', async () => {
      const { assessmentId } = await publishedAssessment();
      const { attempt } = await startAttempt(bob, assessmentId);

      const attempts = ctx.app.get<Model<Attempt>>(getModelToken(Attempt.name));
      await attempts.updateOne({ _id: attempt.id }, { $set: { expiresAt: new Date(Date.now() - 1000) } });

      await ctx.app.get(AttemptsService).sweepExpired();

      const stored = await attempts.findById(attempt.id).lean();
      expect(stored?.status).toBe('submitted');
      expect(stored?.submitReason).toBe('timer_expired');
      expect(stored?.result).not.toBeNull();
    });
  });

  describe('proctoring', () => {
    it('counts tracked events and submits when the violation limit is reached', async () => {
      const { assessmentId } = await publishedAssessment({ maxViolations: 3 });
      const { attempt } = await startAttempt(alice, assessmentId);
      const now = new Date().toISOString();
      const send = (types: string[]) =>
        ctx
          .http()
          .post(`/api/candidate/attempts/${attempt.id}/events`)
          .set(auth(alice))
          .send({ events: types.map((type) => ({ type, occurredAt: now })) });

      const first = await send(['tab_switch', 'copy_attempt']).expect(201);
      expect(first.body).toMatchObject({ violationCount: 2, remainingViolations: 1, attemptSubmitted: false });

      const second = await send(['paste_attempt']).expect(201);
      expect(second.body).toMatchObject({ violationCount: 3, attemptSubmitted: true });

      await send(['right_click_attempt']).expect(409);

      const detail = await ctx.http().get(`/api/candidate/attempts/${attempt.id}`).set(auth(alice)).expect(200);
      expect(detail.body.submitReason).toBe('violation_limit');

      const timeline = await ctx.http().get(`/api/admin/attempts/${attempt.id}/events`).set(auth(admin)).expect(200);
      expect(timeline.body.events.map((e: { type: string }) => e.type)).toEqual([
        'tab_switch',
        'copy_attempt',
        'paste_attempt',
      ]);
    });

    it('rejects unknown event types', async () => {
      const { assessmentId } = await publishedAssessment();
      const { attempt } = await startAttempt(alice, assessmentId);
      await ctx
        .http()
        .post(`/api/candidate/attempts/${attempt.id}/events`)
        .set(auth(alice))
        .send({ events: [{ type: 'screenshot', occurredAt: new Date().toISOString() }] })
        .expect(400);
    });
  });
});
