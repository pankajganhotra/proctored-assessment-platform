import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AssessmentsModule } from '../assessments/assessments.module';
import { AssignmentsModule } from '../assignments/assignments.module';
import { UsersModule } from '../users/users.module';
import { AttemptExpiryService } from './attempt-expiry.service';
import { AdminAttemptsController, CandidateAttemptsController } from './attempts.controller';
import { AttemptsService } from './attempts.service';
import { Attempt, AttemptSchema } from './schemas/attempt.schema';

@Module({
  imports: [
    MongooseModule.forFeature([{ name: Attempt.name, schema: AttemptSchema }]),
    AssessmentsModule,
    AssignmentsModule,
    UsersModule,
  ],
  controllers: [CandidateAttemptsController, AdminAttemptsController],
  providers: [AttemptsService, AttemptExpiryService],
  exports: [AttemptsService],
})
export class AttemptsModule {}
