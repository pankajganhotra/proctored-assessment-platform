import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { QuestionType } from '../../common/enums/question-type.enum';
import { AppConfig } from '../../config/configuration';
import { AssessmentRecord, AssessmentsService } from '../assessments/assessments.service';
import { QuestionsService, QuestionWithKey } from '../assessments/questions.service';
import { AssessmentStatus } from '../assessments/schemas/assessment.schema';
import { AssignmentsService } from '../assignments/assignments.service';
import { UsersService } from '../users/users.service';
import { AttemptRecord } from './attempt-summary';
import {
  AdminAttemptDto,
  CandidateAttemptDto,
  CandidateQuestionDto,
  GradeAnswerDto,
  ResultSummaryDto,
  SaveAnswerDto,
  SaveAnswerResponseDto,
} from './dto/attempt.dto';
import {
  AttemptDocument,
  Attempt,
  AttemptResult,
  AttemptStatus,
  QuestionOutcome,
  SubmitReason,
} from './schemas/attempt.schema';
import { calculateScore, ManualReview, ScorableAnswer, ScoreSummary } from './scoring';

@Injectable()
export class AttemptsService {
  private readonly logger = new Logger(AttemptsService.name);
  private readonly graceMs: number;

  constructor(
    @InjectModel(Attempt.name) private readonly attemptModel: Model<AttemptDocument>,
    private readonly assignmentsService: AssignmentsService,
    private readonly assessmentsService: AssessmentsService,
    private readonly questionsService: QuestionsService,
    private readonly usersService: UsersService,
    config: ConfigService<AppConfig, true>,
  ) {
    this.graceMs = config.get('attempts', { infer: true }).graceSeconds * 1000;
  }

  // ---------------------------------------------------------------------------
  // Candidate flow
  // ---------------------------------------------------------------------------

  /**
   * Starts the attempt for an assignment, or returns the existing one. Safe to
   * call repeatedly (double clicks, refreshes): the unique index on
   * `assignment` guarantees a single attempt.
   */
  async start(assignmentId: string, candidateId: string): Promise<CandidateAttemptDto> {
    const assignment = await this.assignmentsService.getForCandidate(assignmentId, candidateId);

    const existing = await this.attemptModel
      .findOne({ assignment: assignment._id })
      .select('_id')
      .lean()
      .exec();
    if (existing) {
      return this.getForCandidate(existing._id.toString(), candidateId);
    }

    const assessment = await this.assessmentsService.findById(assignment.assessment);
    if (!assessment || assessment.status !== AssessmentStatus.Published) {
      throw new ConflictException('This assessment is no longer available');
    }

    const now = new Date();
    if (assignment.dueAt && assignment.dueAt <= now) {
      throw new ConflictException('The deadline for this assessment has passed');
    }

    const durationEnd = new Date(now.getTime() + assessment.durationMinutes * 60_000);
    const expiresAt =
      assignment.dueAt && assignment.dueAt < durationEnd ? assignment.dueAt : durationEnd;

    try {
      const created = await this.attemptModel.create({
        assignment: assignment._id,
        assessment: assessment._id,
        candidate: candidateId,
        status: AttemptStatus.InProgress,
        startedAt: now,
        expiresAt,
      });
      return this.getForCandidate(created._id.toString(), candidateId);
    } catch (error) {
      if ((error as { code?: number }).code === 11000) {
        const winner = await this.attemptModel
          .findOne({ assignment: assignment._id })
          .select('_id')
          .lean()
          .exec();
        if (winner) {
          return this.getForCandidate(winner._id.toString(), candidateId);
        }
      }
      throw error;
    }
  }

  /** Full state needed to render or resume an attempt. */
  async getForCandidate(attemptId: string, candidateId: string): Promise<CandidateAttemptDto> {
    let attempt = await this.findOwned(attemptId, candidateId);

    if (attempt.status === AttemptStatus.InProgress && this.isPastGrace(attempt.expiresAt)) {
      attempt = (await this.finalize(attemptId, SubmitReason.TimerExpired)) ?? (await this.findOwned(attemptId, candidateId));
    }

    const assessment = await this.assessmentsService.findById(attempt.assessment);
    if (!assessment) {
      throw new NotFoundException('Assessment not found');
    }

    const questions =
      attempt.status === AttemptStatus.InProgress
        ? await this.questionsService.findForCandidate(attempt.assessment)
        : [];

    return this.toCandidateView(attempt, assessment, questions);
  }

  async saveAnswer(
    attemptId: string,
    questionId: string,
    candidateId: string,
    dto: SaveAnswerDto,
  ): Promise<SaveAnswerResponseDto> {
    const attempt = await this.findOwned(attemptId, candidateId, { withAnswers: false });
    await this.assertAcceptingChanges(attempt);

    const question = await this.questionsService.findOneForCandidate(attempt.assessment, questionId);
    if (!question) {
      throw new NotFoundException('Question not found in this assessment');
    }
    const answer = this.normaliseAnswer(question, dto);

    const now = new Date();
    const path = `answers.${questionId}`;
    const result = await this.attemptModel
      .updateOne(
        {
          _id: attemptId,
          candidate: candidateId,
          status: AttemptStatus.InProgress,
          expiresAt: { $gt: new Date(now.getTime() - this.graceMs) },
          $or: [{ [path]: { $exists: false } }, { [`${path}.seq`]: { $lt: dto.seq } }],
        },
        { $set: { [path]: { ...answer, seq: dto.seq, savedAt: now } } },
      )
      .exec();

    if (result.matchedCount === 1) {
      return {
        questionId,
        applied: true,
        seq: dto.seq,
        savedAt: now,
        serverTime: now,
        expiresAt: attempt.expiresAt,
      };
    }

    // Nothing matched: either the attempt closed in the meantime or a newer save won.
    const latest = await this.findOwned(attemptId, candidateId);
    await this.assertAcceptingChanges(latest);
    const stored = latest.answers?.[questionId];
    return {
      questionId,
      applied: false,
      seq: stored?.seq ?? dto.seq,
      savedAt: stored?.savedAt ?? now,
      serverTime: new Date(),
      expiresAt: latest.expiresAt,
    };
  }

  async submit(attemptId: string, candidateId: string): Promise<CandidateAttemptDto> {
    const attempt = await this.findOwned(attemptId, candidateId, { withAnswers: false });
    if (attempt.status !== AttemptStatus.InProgress) {
      throw new ConflictException('This attempt has already been submitted');
    }

    // A submit that lands after the deadline (e.g. the client's auto-submit) is recorded as such.
    const reason =
      Date.now() >= attempt.expiresAt.getTime() ? SubmitReason.TimerExpired : SubmitReason.Manual;
    const finalized = await this.finalize(attemptId, reason);
    if (!finalized) {
      throw new ConflictException('This attempt has already been submitted');
    }
    return this.getForCandidate(attemptId, candidateId);
  }

  /** Used by proctoring: loads an owned attempt that can still accept events. */
  async getOwnedInProgress(attemptId: string, candidateId: string): Promise<AttemptRecord> {
    const attempt = await this.findOwned(attemptId, candidateId, { withAnswers: false });
    await this.assertAcceptingChanges(attempt);
    return attempt;
  }

  /** Atomically adds violations to an open attempt. Returns the new total, or null if it closed. */
  async incrementViolations(attemptId: Types.ObjectId, count: number): Promise<number | null> {
    const updated = await this.attemptModel
      .findOneAndUpdate(
        { _id: attemptId, status: AttemptStatus.InProgress },
        { $inc: { violationCount: count } },
        { new: true, projection: { violationCount: 1 } },
      )
      .lean()
      .exec();
    return updated?.violationCount ?? null;
  }

  // ---------------------------------------------------------------------------
  // Finalisation and scoring
  // ---------------------------------------------------------------------------

  /**
   * Closes an attempt exactly once. The status flip is a single conditional
   * update, so concurrent submits (double click, timer, violation limit,
   * sweeper) cannot produce two submissions: only the first caller gets the
   * document back, everyone else gets null.
   *
   * Answers are frozen once the status flips, so scoring afterwards sees the
   * final state even if a save was racing with the submit.
   */
  async finalize(attemptId: string | Types.ObjectId, reason: SubmitReason): Promise<AttemptRecord | null> {
    const now = new Date();
    const claimed = await this.attemptModel
      .findOneAndUpdate(
        { _id: attemptId, status: AttemptStatus.InProgress },
        { $set: { status: AttemptStatus.Submitted, submittedAt: now, submitReason: reason } },
        { new: true },
      )
      .lean<AttemptRecord>()
      .exec();
    if (!claimed) {
      return null;
    }
    return this.scoreAndStore(claimed);
  }

  /** Scores a submitted attempt and stores the result. Idempotent. */
  async scoreAndStore(attempt: AttemptRecord): Promise<AttemptRecord> {
    const [assessment, questions] = await Promise.all([
      this.assessmentsService.findById(attempt.assessment),
      this.questionsService.findWithAnswerKey(attempt.assessment),
    ]);
    const summary = this.score(attempt, questions, assessment?.negativeMarking ?? false);
    const result = this.toStoredResult(summary);

    const updated = await this.attemptModel
      .findOneAndUpdate({ _id: attempt._id }, { $set: { result } }, { new: true })
      .lean<AttemptRecord>()
      .exec();
    return updated ?? { ...attempt, result };
  }

  /** Closes attempts whose deadline passed without a submit (closed tab, lost connection). */
  async sweepExpired(batchSize = 50): Promise<number> {
    const cutoff = new Date(Date.now() - this.graceMs);
    const expired = await this.attemptModel
      .find({ status: AttemptStatus.InProgress, expiresAt: { $lte: cutoff } })
      .select('_id')
      .limit(batchSize)
      .lean()
      .exec();

    let closed = 0;
    for (const { _id } of expired) {
      if (await this.finalize(_id, SubmitReason.TimerExpired)) {
        closed += 1;
      }
    }

    // Recover attempts that were claimed but never scored (process crash between the two writes).
    const unscored = await this.attemptModel
      .find({ status: AttemptStatus.Submitted, result: null })
      .limit(batchSize)
      .lean<AttemptRecord[]>()
      .exec();
    for (const attempt of unscored) {
      await this.scoreAndStore(attempt);
    }

    if (closed > 0) {
      this.logger.log(`Auto-submitted ${closed} expired attempt(s)`);
    }
    return closed;
  }

  // ---------------------------------------------------------------------------
  // Admin views
  // ---------------------------------------------------------------------------

  async getForAdmin(attemptId: string, adminId: string): Promise<AdminAttemptDto> {
    const { attempt, assessment } = await this.findForAdmin(attemptId, adminId);
    const [questions, candidate] = await Promise.all([
      this.questionsService.findWithAnswerKey(attempt.assessment),
      this.usersService.findById(attempt.candidate.toString()),
    ]);

    const outcomes = new Map(
      (attempt.result?.questions ?? []).map((q) => [q.question.toString(), q]),
    );

    return {
      id: attempt._id.toString(),
      status: attempt.status,
      startedAt: attempt.startedAt,
      expiresAt: attempt.expiresAt,
      submittedAt: attempt.submittedAt,
      submitReason: attempt.submitReason,
      violationCount: attempt.violationCount,
      candidate: candidate
        ? { id: candidate.id, name: candidate.name, email: candidate.email }
        : { id: attempt.candidate.toString(), name: 'Deleted user', email: '' },
      assessment: {
        id: assessment._id.toString(),
        title: assessment.title,
        durationMinutes: assessment.durationMinutes,
        negativeMarking: assessment.negativeMarking,
        maxViolations: assessment.proctoring.maxViolations,
      },
      result: attempt.result ? this.toResultSummary(attempt.result) : null,
      questions: questions.map((question) => {
        const id = question._id.toString();
        const admin = QuestionsService.toAdminResponse(question);
        const answer = attempt.answers?.[id];
        const outcome = outcomes.get(id);
        return {
          ...admin,
          answer: answer
            ? {
                selectedOptionIds: answer.selectedOptionIds.map(String),
                text: answer.text,
                savedAt: answer.savedAt,
              }
            : null,
          outcome: outcome?.outcome ?? null,
          awarded: outcome?.awarded ?? null,
          feedback: outcome?.feedback ?? '',
        };
      }),
    };
  }

  /** Manual grade for a short answer. Recomputes the total. */
  async gradeAnswer(
    attemptId: string,
    questionId: string,
    adminId: string,
    dto: GradeAnswerDto,
  ): Promise<AdminAttemptDto> {
    const { attempt, assessment } = await this.findForAdmin(attemptId, adminId);
    if (attempt.status !== AttemptStatus.Submitted || !attempt.result) {
      throw new ConflictException('Only submitted attempts can be graded');
    }

    const questions = await this.questionsService.findWithAnswerKey(attempt.assessment);
    const question = questions.find((q) => q._id.toString() === questionId);
    if (!question) {
      throw new NotFoundException('Question not found in this assessment');
    }
    if (question.type !== QuestionType.ShortAnswer) {
      throw new BadRequestException('Objective questions are scored automatically');
    }
    if (!attempt.answers?.[questionId]?.text.trim()) {
      throw new BadRequestException('The candidate did not answer this question');
    }
    if (dto.awarded > question.marks) {
      throw new BadRequestException(`awarded cannot exceed ${question.marks}`);
    }

    const reviews = this.existingReviews(attempt.result);
    reviews.set(questionId, { awarded: dto.awarded, feedback: dto.feedback ?? '' });
    const summary = this.score(attempt, questions, assessment.negativeMarking, reviews);

    // Optimistic concurrency: reject if someone else graded in between.
    const updated = await this.attemptModel
      .updateOne(
        { _id: attempt._id, updatedAt: attempt.updatedAt },
        { $set: { result: this.toStoredResult(summary) } },
      )
      .exec();
    if (updated.matchedCount === 0) {
      throw new ConflictException('This attempt was updated by someone else. Reload and try again.');
    }
    return this.getForAdmin(attemptId, adminId);
  }

  /** Loads an attempt if it belongs to an assessment owned by the admin. */
  async findForAdmin(
    attemptId: string,
    adminId: string,
  ): Promise<{ attempt: AttemptRecord; assessment: AssessmentRecord }> {
    const attempt = await this.attemptModel.findById(attemptId).lean<AttemptRecord>().exec();
    if (!attempt) {
      throw new NotFoundException('Attempt not found');
    }
    try {
      const assessment = await this.assessmentsService.getOwned(attempt.assessment.toString(), adminId);
      return { attempt, assessment };
    } catch (error) {
      if (error instanceof NotFoundException) {
        throw new NotFoundException('Attempt not found');
      }
      throw error;
    }
  }

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------

  /**
   * Ownership check. Another candidate's attempt is indistinguishable from a
   * missing one, so ids cannot be probed.
   */
  private async findOwned(
    attemptId: string,
    candidateId: string,
    { withAnswers = true } = {},
  ): Promise<AttemptRecord> {
    const query = this.attemptModel.findOne({ _id: attemptId, candidate: candidateId });
    if (!withAnswers) {
      query.select('-answers -result.questions');
    }
    const attempt = await query.lean<AttemptRecord>().exec();
    if (!attempt) {
      throw new NotFoundException('Attempt not found');
    }
    return attempt;
  }

  private isPastGrace(expiresAt: Date): boolean {
    return Date.now() > expiresAt.getTime() + this.graceMs;
  }

  private async assertAcceptingChanges(attempt: AttemptRecord): Promise<void> {
    if (attempt.status !== AttemptStatus.InProgress) {
      throw new ConflictException('This attempt has already been submitted');
    }
    if (this.isPastGrace(attempt.expiresAt)) {
      await this.finalize(attempt._id, SubmitReason.TimerExpired);
      throw new ConflictException('Time is up. Your attempt has been submitted.');
    }
  }

  private normaliseAnswer(
    question: { type: QuestionType; options: { _id: Types.ObjectId }[] },
    dto: SaveAnswerDto,
  ): { selectedOptionIds: Types.ObjectId[]; text: string } {
    if (question.type === QuestionType.ShortAnswer) {
      if (dto.selectedOptionIds?.length) {
        throw new BadRequestException('Short answer questions do not take options');
      }
      return { selectedOptionIds: [], text: dto.text ?? '' };
    }

    if (dto.text) {
      throw new BadRequestException('Choice questions do not take a text answer');
    }
    const selected = dto.selectedOptionIds ?? [];
    if (question.type === QuestionType.SingleChoice && selected.length > 1) {
      throw new BadRequestException('Select at most one option');
    }
    const validIds = new Set(question.options.map((o) => o._id.toString()));
    if (!selected.every((id) => validIds.has(id))) {
      throw new BadRequestException('Selected option does not belong to this question');
    }
    return { selectedOptionIds: selected.map((id) => new Types.ObjectId(id)), text: '' };
  }

  private score(
    attempt: AttemptRecord,
    questions: QuestionWithKey[],
    negativeMarking: boolean,
    reviews: Map<string, ManualReview> = this.existingReviews(attempt.result),
  ): ScoreSummary {
    const answers: Record<string, ScorableAnswer> = {};
    for (const [questionId, answer] of Object.entries(attempt.answers ?? {})) {
      answers[questionId] = {
        selectedOptionIds: answer.selectedOptionIds.map(String),
        text: answer.text,
      };
    }
    return calculateScore(
      questions.map((q) => ({
        id: q._id.toString(),
        type: q.type,
        marks: q.marks,
        negativeMarks: q.negativeMarks,
        correctOptionIds: q.correctOptionIds.map(String),
      })),
      answers,
      { negativeMarking, reviews },
    );
  }

  private existingReviews(result: AttemptResult | null): Map<string, ManualReview> {
    const reviews = new Map<string, ManualReview>();
    for (const q of result?.questions ?? []) {
      if (q.outcome === QuestionOutcome.Reviewed) {
        reviews.set(q.question.toString(), { awarded: q.awarded, feedback: q.feedback });
      }
    }
    return reviews;
  }

  private toStoredResult(summary: ScoreSummary): AttemptResult {
    return {
      score: summary.score,
      maxScore: summary.maxScore,
      correctCount: summary.correctCount,
      incorrectCount: summary.incorrectCount,
      unansweredCount: summary.unansweredCount,
      pendingReviewCount: summary.pendingReviewCount,
      questions: summary.questions.map((q) => ({
        question: new Types.ObjectId(q.questionId),
        outcome: q.outcome,
        awarded: q.awarded,
        maxMarks: q.maxMarks,
        feedback: q.feedback,
      })),
    };
  }

  private toResultSummary(result: AttemptResult): ResultSummaryDto {
    return {
      score: result.score,
      maxScore: result.maxScore,
      correctCount: result.correctCount,
      incorrectCount: result.incorrectCount,
      unansweredCount: result.unansweredCount,
      pendingReviewCount: result.pendingReviewCount,
    };
  }

  private toCandidateView(
    attempt: AttemptRecord,
    assessment: AssessmentRecord,
    questions: Awaited<ReturnType<QuestionsService['findForCandidate']>>,
  ): CandidateAttemptDto {
    const answers: CandidateAttemptDto['answers'] = {};
    for (const [questionId, answer] of Object.entries(attempt.answers ?? {})) {
      answers[questionId] = {
        selectedOptionIds: answer.selectedOptionIds.map(String),
        text: answer.text,
        seq: answer.seq,
        savedAt: answer.savedAt,
      };
    }

    return {
      id: attempt._id.toString(),
      assignmentId: attempt.assignment.toString(),
      status: attempt.status,
      startedAt: attempt.startedAt,
      expiresAt: attempt.expiresAt,
      submittedAt: attempt.submittedAt,
      submitReason: attempt.submitReason,
      serverTime: new Date(),
      violationCount: attempt.violationCount,
      assessment: {
        id: assessment._id.toString(),
        title: assessment.title,
        instructions: assessment.instructions,
        durationMinutes: assessment.durationMinutes,
        negativeMarking: assessment.negativeMarking,
        status: assessment.status,
        proctoring: {
          trackedEvents: assessment.proctoring.trackedEvents,
          maxViolations: assessment.proctoring.maxViolations,
          requireFullscreen: assessment.proctoring.requireFullscreen,
        },
      },
      questions: questions.map(
        (q): CandidateQuestionDto => ({
          id: q._id.toString(),
          type: q.type,
          prompt: q.prompt,
          options: q.options.map((o) => ({ id: o._id.toString(), text: o.text })),
          marks: q.marks,
          negativeMarks: assessment.negativeMarking ? q.negativeMarks : 0,
        }),
      ),
      answers: attempt.status === AttemptStatus.InProgress ? answers : {},
      result: attempt.result ? this.toResultSummary(attempt.result) : null,
    };
  }
}
