import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Role } from '../../common/enums/role.enum';
import { AssessmentsService } from '../assessments/assessments.service';
import { Assessment, AssessmentStatus } from '../assessments/schemas/assessment.schema';
import { AttemptRecord, toAttemptSummary } from '../attempts/attempt-summary';
import { AttemptStatus } from '../attempts/schemas/attempt.schema';
import { UsersService } from '../users/users.service';
import {
  AdminAssignmentDto,
  CandidateAssignmentDto,
  CreateAssignmentsDto,
  CreateAssignmentsResultDto,
} from './dto/assignment.dto';
import { Assignment, AssignmentDocument } from './schemas/assignment.schema';

export type AssignmentRecord = Assignment & { _id: Types.ObjectId };

const ATTEMPTS_COLLECTION = 'attempts';

@Injectable()
export class AssignmentsService {
  constructor(
    @InjectModel(Assignment.name) private readonly assignmentModel: Model<AssignmentDocument>,
    private readonly assessmentsService: AssessmentsService,
    private readonly usersService: UsersService,
  ) {}

  async assign(
    assessmentId: string,
    adminId: string,
    dto: CreateAssignmentsDto,
  ): Promise<CreateAssignmentsResultDto> {
    const assessment = await this.assessmentsService.getOwned(assessmentId, adminId);
    if (assessment.status !== AssessmentStatus.Published) {
      throw new ConflictException('Only published assessments can be assigned');
    }

    const validIds = new Set(
      await this.usersService.findExistingIdsByRole(dto.candidateIds, Role.Candidate),
    );
    const invalidCandidateIds = dto.candidateIds.filter((id) => !validIds.has(id));

    const existing = await this.assignmentModel
      .find({ assessment: assessmentId, candidate: { $in: [...validIds] } })
      .select('candidate')
      .lean()
      .exec();
    const alreadyAssigned = existing.map((row) => row.candidate.toString());
    const alreadySet = new Set(alreadyAssigned);
    const toCreate = [...validIds].filter((id) => !alreadySet.has(id));

    let assigned = 0;
    if (toCreate.length > 0) {
      try {
        const inserted = await this.assignmentModel.insertMany(
          toCreate.map((candidate) => ({
            assessment: assessmentId,
            candidate,
            assignedBy: adminId,
            dueAt: dto.dueAt ?? null,
          })),
          { ordered: false },
        );
        assigned = inserted.length;
      } catch (error) {
        // A concurrent request may have assigned some of the same candidates;
        // the unique index rejects those and the rest still go through.
        const partial = error as { insertedDocs?: unknown[]; code?: number };
        if (partial.code !== 11000) {
          throw error;
        }
        assigned = partial.insertedDocs?.length ?? 0;
      }
    }

    return { assigned, alreadyAssigned, invalidCandidateIds };
  }

  async listForAssessment(assessmentId: string, adminId: string): Promise<AdminAssignmentDto[]> {
    await this.assessmentsService.getOwned(assessmentId, adminId);

    const rows = await this.assignmentModel
      .aggregate<
        AssignmentRecord & {
          candidateDoc: { _id: Types.ObjectId; name: string; email: string } | undefined;
          attemptDoc: AttemptRecord | undefined;
        }
      >([
        { $match: { assessment: new Types.ObjectId(assessmentId) } },
        { $sort: { createdAt: -1 } },
        {
          $lookup: {
            from: 'users',
            localField: 'candidate',
            foreignField: '_id',
            pipeline: [{ $project: { name: 1, email: 1 } }],
            as: 'candidateDoc',
          },
        },
        {
          $lookup: {
            from: ATTEMPTS_COLLECTION,
            localField: '_id',
            foreignField: 'assignment',
            pipeline: [{ $project: { answers: 0, 'result.questions': 0 } }],
            as: 'attemptDoc',
          },
        },
        { $set: { candidateDoc: { $first: '$candidateDoc' }, attemptDoc: { $first: '$attemptDoc' } } },
      ])
      .exec();

    return rows.map((row) => ({
      id: row._id.toString(),
      candidate: row.candidateDoc
        ? { id: row.candidateDoc._id.toString(), name: row.candidateDoc.name, email: row.candidateDoc.email }
        : { id: row.candidate.toString(), name: 'Deleted user', email: '' },
      dueAt: row.dueAt,
      createdAt: row.createdAt,
      attempt: row.attemptDoc ? toAttemptSummary(row.attemptDoc) : null,
    }));
  }

  /** Only possible while the candidate has not started; afterwards the attempt is part of the record. */
  async revoke(assessmentId: string, assignmentId: string, adminId: string): Promise<void> {
    await this.assessmentsService.getOwned(assessmentId, adminId);
    const assignment = await this.assignmentModel
      .findOne({ _id: assignmentId, assessment: assessmentId })
      .lean()
      .exec();
    if (!assignment) {
      throw new NotFoundException('Assignment not found');
    }
    const started = await this.assignmentModel.db
      .collection(ATTEMPTS_COLLECTION)
      .countDocuments({ assignment: assignment._id }, { limit: 1 });
    if (started > 0) {
      throw new ConflictException('The candidate has already started this assessment');
    }
    await this.assignmentModel.deleteOne({ _id: assignment._id }).exec();
  }

  async listForCandidate(candidateId: string): Promise<CandidateAssignmentDto[]> {
    const rows = await this.assignmentModel
      .aggregate<
        AssignmentRecord & {
          assessmentDoc: (Assessment & { _id: Types.ObjectId }) | undefined;
          attemptDoc: AttemptRecord | undefined;
        }
      >([
        { $match: { candidate: new Types.ObjectId(candidateId) } },
        { $sort: { createdAt: -1 } },
        {
          $lookup: {
            from: 'assessments',
            localField: 'assessment',
            foreignField: '_id',
            as: 'assessmentDoc',
          },
        },
        {
          $lookup: {
            from: ATTEMPTS_COLLECTION,
            localField: '_id',
            foreignField: 'assignment',
            pipeline: [{ $project: { answers: 0, 'result.questions': 0 } }],
            as: 'attemptDoc',
          },
        },
        {
          $set: {
            assessmentDoc: { $first: '$assessmentDoc' },
            attemptDoc: { $first: '$attemptDoc' },
          },
        },
        { $match: { assessmentDoc: { $exists: true } } },
      ])
      .exec();

    const now = new Date();
    return rows.map((row) => {
      const assessment = row.assessmentDoc!;
      const attempt = row.attemptDoc;
      return {
        id: row._id.toString(),
        dueAt: row.dueAt,
        assignedAt: row.createdAt,
        assessment: {
          id: assessment._id.toString(),
          title: assessment.title,
          description: assessment.description,
          instructions: assessment.instructions,
          durationMinutes: assessment.durationMinutes,
          questionCount: assessment.questionCount,
          totalMarks: assessment.totalMarks,
          status: assessment.status,
          requireFullscreen: assessment.proctoring.requireFullscreen,
          maxViolations: assessment.proctoring.maxViolations,
          negativeMarking: assessment.negativeMarking,
        },
        attempt: attempt ? toAttemptSummary(attempt) : null,
        canStart: AssignmentsService.canStart(row, assessment.status, attempt, now),
      };
    });
  }

  /** Loads an assignment only if it belongs to the candidate. */
  async getForCandidate(assignmentId: string, candidateId: string): Promise<AssignmentRecord> {
    const assignment = await this.assignmentModel
      .findOne({ _id: assignmentId, candidate: candidateId })
      .lean<AssignmentRecord>()
      .exec();
    if (!assignment) {
      throw new NotFoundException('Assignment not found');
    }
    return assignment;
  }

  static canStart(
    assignment: Pick<Assignment, 'dueAt'>,
    assessmentStatus: AssessmentStatus,
    attempt: Pick<AttemptRecord, 'status' | 'expiresAt'> | undefined,
    now: Date,
  ): boolean {
    if (attempt) {
      return attempt.status === AttemptStatus.InProgress && attempt.expiresAt > now;
    }
    const pastDue = assignment.dueAt !== null && assignment.dueAt <= now;
    return assessmentStatus === AssessmentStatus.Published && !pastDue;
  }
}
