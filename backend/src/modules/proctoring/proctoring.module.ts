import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AssessmentsModule } from '../assessments/assessments.module';
import { AttemptsModule } from '../attempts/attempts.module';
import { AdminProctoringController, CandidateProctoringController } from './proctoring.controller';
import { ProctoringService } from './proctoring.service';
import { ProctoringEvent, ProctoringEventSchema } from './schemas/proctoring-event.schema';

@Module({
  imports: [
    MongooseModule.forFeature([{ name: ProctoringEvent.name, schema: ProctoringEventSchema }]),
    AssessmentsModule,
    AttemptsModule,
  ],
  controllers: [CandidateProctoringController, AdminProctoringController],
  providers: [ProctoringService],
})
export class ProctoringModule {}
