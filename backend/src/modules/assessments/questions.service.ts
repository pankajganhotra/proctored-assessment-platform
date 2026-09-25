import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { QuestionType } from '../../common/enums/question-type.enum';
import { AdminQuestionResponseDto, CreateQuestionDto } from './dto/question.dto';
import { Question, QuestionDocument } from './schemas/question.schema';

export type QuestionWithKey = Question & { _id: Types.ObjectId };

const ANSWER_KEY_FIELDS = '+correctOptionIds +referenceAnswer';

@Injectable()
export class QuestionsService {
  constructor(
    @InjectModel(Question.name) private readonly questionModel: Model<QuestionDocument>,
  ) {}

  static toAdminResponse(question: QuestionWithKey): AdminQuestionResponseDto {
    const correct = new Set((question.correctOptionIds ?? []).map((id) => id.toString()));
    return {
      id: question._id.toString(),
      type: question.type,
      prompt: question.prompt,
      options: question.options.map((option) => ({
        id: option._id.toString(),
        text: option.text,
        isCorrect: correct.has(option._id.toString()),
      })),
      marks: question.marks,
      negativeMarks: question.negativeMarks,
      referenceAnswer: question.referenceAnswer ?? '',
      order: question.order,
    };
  }

  /** Includes the answer key. Only for admin views and scoring. */
  findWithAnswerKey(assessmentId: string | Types.ObjectId): Promise<QuestionWithKey[]> {
    return this.questionModel
      .find({ assessment: assessmentId })
      .select(ANSWER_KEY_FIELDS)
      .sort({ order: 1, _id: 1 })
      .lean<QuestionWithKey[]>()
      .exec();
  }

  /** Candidate-safe projection: the answer key is excluded by the schema. */
  findForCandidate(assessmentId: string | Types.ObjectId) {
    return this.questionModel
      .find({ assessment: assessmentId })
      .select('type prompt options marks negativeMarks order')
      .sort({ order: 1, _id: 1 })
      .lean()
      .exec();
  }

  findOneForCandidate(assessmentId: string | Types.ObjectId, questionId: string) {
    return this.questionModel
      .findOne({ _id: questionId, assessment: assessmentId })
      .select('type options')
      .lean()
      .exec();
  }

  async create(assessmentId: string, dto: CreateQuestionDto): Promise<QuestionWithKey> {
    const last = await this.questionModel
      .findOne({ assessment: assessmentId })
      .sort({ order: -1 })
      .select('order')
      .lean()
      .exec();
    const created = await this.questionModel.create({
      assessment: assessmentId,
      order: last ? last.order + 1 : 0,
      ...this.buildContent(dto),
    });
    return this.getWithKey(assessmentId, created._id.toString());
  }

  async replace(
    assessmentId: string,
    questionId: string,
    dto: CreateQuestionDto,
  ): Promise<QuestionWithKey> {
    const result = await this.questionModel
      .updateOne({ _id: questionId, assessment: assessmentId }, { $set: this.buildContent(dto) }, { runValidators: true })
      .exec();
    if (result.matchedCount === 0) {
      throw new NotFoundException('Question not found');
    }
    return this.getWithKey(assessmentId, questionId);
  }

  async remove(assessmentId: string, questionId: string): Promise<void> {
    const result = await this.questionModel
      .deleteOne({ _id: questionId, assessment: assessmentId })
      .exec();
    if (result.deletedCount === 0) {
      throw new NotFoundException('Question not found');
    }
  }

  async removeAllForAssessment(assessmentId: string): Promise<void> {
    await this.questionModel.deleteMany({ assessment: assessmentId }).exec();
  }

  async listIds(assessmentId: string): Promise<string[]> {
    const rows = await this.questionModel
      .find({ assessment: assessmentId })
      .select('_id')
      .lean()
      .exec();
    return rows.map((row) => row._id.toString());
  }

  async reorder(assessmentId: string, orderedIds: string[]): Promise<void> {
    await this.questionModel.bulkWrite(
      orderedIds.map((id, index) => ({
        updateOne: {
          filter: { _id: new Types.ObjectId(id), assessment: new Types.ObjectId(assessmentId) },
          update: { $set: { order: index } },
        },
      })),
    );
  }

  async computeTotals(assessmentId: string): Promise<{ questionCount: number; totalMarks: number }> {
    const [totals] = await this.questionModel
      .aggregate<{ questionCount: number; totalMarks: number }>([
        { $match: { assessment: new Types.ObjectId(assessmentId) } },
        { $group: { _id: null, questionCount: { $sum: 1 }, totalMarks: { $sum: '$marks' } } },
        { $project: { _id: 0, questionCount: 1, totalMarks: 1 } },
      ])
      .exec();
    return totals ?? { questionCount: 0, totalMarks: 0 };
  }

  private async getWithKey(assessmentId: string, questionId: string): Promise<QuestionWithKey> {
    const question = await this.questionModel
      .findOne({ _id: questionId, assessment: assessmentId })
      .select(ANSWER_KEY_FIELDS)
      .lean<QuestionWithKey>()
      .exec();
    if (!question) {
      throw new NotFoundException('Question not found');
    }
    return question;
  }

  /** Maps the authoring payload onto the stored shape, generating option ids. */
  private buildContent(dto: CreateQuestionDto) {
    const isShortAnswer = dto.type === QuestionType.ShortAnswer;
    const options = isShortAnswer
      ? []
      : (dto.options ?? []).map((option) => ({ _id: new Types.ObjectId(), ...option }));

    return {
      type: dto.type,
      prompt: dto.prompt,
      options: options.map(({ _id, text }) => ({ _id, text })),
      correctOptionIds: options.filter((o) => o.isCorrect).map((o) => o._id),
      marks: dto.marks,
      negativeMarks: isShortAnswer ? 0 : (dto.negativeMarks ?? 0),
      referenceAnswer: dto.referenceAnswer ?? '',
    };
  }
}
