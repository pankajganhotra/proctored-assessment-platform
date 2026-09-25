import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { FilterQuery, Model, Types } from 'mongoose';
import {
  AssessmentResponseDto,
  CreateAssessmentDto,
  ListAssessmentsQueryDto,
  UpdateAssessmentDto,
} from './dto/assessment.dto';
import { AdminQuestionResponseDto, CreateQuestionDto } from './dto/question.dto';
import { validateQuestionShape } from './question-rules';
import { QuestionsService } from './questions.service';
import { Assessment, AssessmentDocument, AssessmentStatus } from './schemas/assessment.schema';

export type AssessmentRecord = Assessment & { _id: Types.ObjectId };

export interface AssessmentDetail extends AssessmentResponseDto {
  questions: AdminQuestionResponseDto[];
}

@Injectable()
export class AssessmentsService {
  constructor(
    @InjectModel(Assessment.name) private readonly assessmentModel: Model<AssessmentDocument>,
    private readonly questionsService: QuestionsService,
  ) {}

  static toResponse(assessment: AssessmentRecord): AssessmentResponseDto {
    return {
      id: assessment._id.toString(),
      title: assessment.title,
      description: assessment.description,
      instructions: assessment.instructions,
      durationMinutes: assessment.durationMinutes,
      status: assessment.status,
      negativeMarking: assessment.negativeMarking,
      proctoring: {
        trackedEvents: assessment.proctoring.trackedEvents,
        maxViolations: assessment.proctoring.maxViolations,
        requireFullscreen: assessment.proctoring.requireFullscreen,
      },
      questionCount: assessment.questionCount,
      totalMarks: assessment.totalMarks,
      publishedAt: assessment.publishedAt,
      createdAt: assessment.createdAt,
      updatedAt: assessment.updatedAt,
    };
  }

  async create(dto: CreateAssessmentDto, adminId: string): Promise<AssessmentResponseDto> {
    const created = await this.assessmentModel.create({ ...dto, createdBy: adminId });
    return AssessmentsService.toResponse(created.toObject());
  }

  async list(adminId: string, query: ListAssessmentsQueryDto): Promise<AssessmentResponseDto[]> {
    const filter: FilterQuery<AssessmentDocument> = { createdBy: adminId };
    if (query.status) {
      filter.status = query.status;
    }
    const rows = await this.assessmentModel
      .find(filter)
      .sort({ updatedAt: -1 })
      .lean<AssessmentRecord[]>()
      .exec();
    return rows.map(AssessmentsService.toResponse);
  }

  /**
   * Loads an assessment only if the admin owns it. Other admins' assessments
   * are reported as missing so their existence is not disclosed.
   */
  async getOwned(id: string, adminId: string): Promise<AssessmentRecord> {
    const assessment = await this.assessmentModel
      .findOne({ _id: id, createdBy: adminId })
      .lean<AssessmentRecord>()
      .exec();
    if (!assessment) {
      throw new NotFoundException('Assessment not found');
    }
    return assessment;
  }

  async findById(id: string | Types.ObjectId): Promise<AssessmentRecord | null> {
    return this.assessmentModel.findById(id).lean<AssessmentRecord>().exec();
  }

  async getDetail(id: string, adminId: string): Promise<AssessmentDetail> {
    const assessment = await this.getOwned(id, adminId);
    const questions = await this.questionsService.findWithAnswerKey(id);
    return {
      ...AssessmentsService.toResponse(assessment),
      questions: questions.map(QuestionsService.toAdminResponse),
    };
  }

  async update(
    id: string,
    adminId: string,
    dto: UpdateAssessmentDto,
  ): Promise<AssessmentResponseDto> {
    await this.getOwnedDraft(id, adminId);

    const { proctoring, ...rest } = dto;
    const $set: Record<string, unknown> = { ...rest };
    // Merge proctoring field by field so a partial update keeps the other settings.
    for (const [key, value] of Object.entries(proctoring ?? {})) {
      if (value !== undefined) {
        $set[`proctoring.${key}`] = value;
      }
    }

    const updated = await this.assessmentModel
      .findOneAndUpdate(
        { _id: id, createdBy: adminId, status: AssessmentStatus.Draft },
        { $set },
        { new: true, runValidators: true },
      )
      .lean<AssessmentRecord>()
      .exec();
    if (!updated) {
      throw new ConflictException('Only draft assessments can be edited');
    }
    return AssessmentsService.toResponse(updated);
  }

  async remove(id: string, adminId: string): Promise<void> {
    await this.getOwnedDraft(id, adminId);
    await this.assessmentModel
      .deleteOne({ _id: id, createdBy: adminId, status: AssessmentStatus.Draft })
      .exec();
    await this.questionsService.removeAllForAssessment(id);
  }

  async publish(id: string, adminId: string): Promise<AssessmentResponseDto> {
    const assessment = await this.getOwnedDraft(id, adminId);
    if (assessment.questionCount === 0) {
      throw new BadRequestException('Add at least one question before publishing');
    }
    return this.transition(id, adminId, AssessmentStatus.Draft, {
      status: AssessmentStatus.Published,
      publishedAt: new Date(),
    });
  }

  /** Archived assessments stay visible for review but can no longer be assigned or started. */
  async archive(id: string, adminId: string): Promise<AssessmentResponseDto> {
    await this.getOwned(id, adminId);
    return this.transition(id, adminId, AssessmentStatus.Published, {
      status: AssessmentStatus.Archived,
    });
  }

  async addQuestion(
    id: string,
    adminId: string,
    dto: CreateQuestionDto,
  ): Promise<AdminQuestionResponseDto> {
    await this.getOwnedDraft(id, adminId);
    this.assertQuestionShape(dto);
    const question = await this.questionsService.create(id, dto);
    await this.refreshTotals(id);
    return QuestionsService.toAdminResponse(question);
  }

  async replaceQuestion(
    id: string,
    questionId: string,
    adminId: string,
    dto: CreateQuestionDto,
  ): Promise<AdminQuestionResponseDto> {
    await this.getOwnedDraft(id, adminId);
    this.assertQuestionShape(dto);
    const question = await this.questionsService.replace(id, questionId, dto);
    await this.refreshTotals(id);
    return QuestionsService.toAdminResponse(question);
  }

  async removeQuestion(id: string, questionId: string, adminId: string): Promise<void> {
    await this.getOwnedDraft(id, adminId);
    await this.questionsService.remove(id, questionId);
    await this.refreshTotals(id);
  }

  async reorderQuestions(id: string, adminId: string, questionIds: string[]): Promise<AssessmentDetail> {
    await this.getOwnedDraft(id, adminId);
    const existing = new Set(await this.questionsService.listIds(id));
    const sameSet =
      existing.size === questionIds.length && questionIds.every((qid) => existing.has(qid));
    if (!sameSet) {
      throw new BadRequestException('questionIds must list every question of the assessment exactly once');
    }
    await this.questionsService.reorder(id, questionIds);
    return this.getDetail(id, adminId);
  }

  private async getOwnedDraft(id: string, adminId: string): Promise<AssessmentRecord> {
    const assessment = await this.getOwned(id, adminId);
    if (assessment.status !== AssessmentStatus.Draft) {
      throw new ConflictException(
        'Published assessments are locked so every candidate is graded against the same questions',
      );
    }
    return assessment;
  }

  private async transition(
    id: string,
    adminId: string,
    from: AssessmentStatus,
    $set: Partial<Assessment>,
  ): Promise<AssessmentResponseDto> {
    const updated = await this.assessmentModel
      .findOneAndUpdate({ _id: id, createdBy: adminId, status: from }, { $set }, { new: true })
      .lean<AssessmentRecord>()
      .exec();
    if (!updated) {
      throw new ConflictException(`Only ${from} assessments can be moved to ${$set.status}`);
    }
    return AssessmentsService.toResponse(updated);
  }

  private assertQuestionShape(dto: CreateQuestionDto): void {
    const problems = validateQuestionShape(dto);
    if (problems.length > 0) {
      throw new BadRequestException(problems);
    }
  }

  private async refreshTotals(id: string): Promise<void> {
    const totals = await this.questionsService.computeTotals(id);
    await this.assessmentModel.updateOne({ _id: id }, { $set: totals }).exec();
  }
}
