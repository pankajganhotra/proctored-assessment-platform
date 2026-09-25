import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AssessmentsController } from './assessments.controller';
import { AssessmentsService } from './assessments.service';
import { QuestionsService } from './questions.service';
import { Assessment, AssessmentSchema } from './schemas/assessment.schema';
import { Question, QuestionSchema } from './schemas/question.schema';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Assessment.name, schema: AssessmentSchema },
      { name: Question.name, schema: QuestionSchema },
    ]),
  ],
  controllers: [AssessmentsController],
  providers: [AssessmentsService, QuestionsService],
  exports: [AssessmentsService, QuestionsService],
})
export class AssessmentsModule {}
