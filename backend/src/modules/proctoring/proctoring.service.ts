import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { AssessmentsService } from '../assessments/assessments.service';
import { AttemptsService } from '../attempts/attempts.service';
import { SubmitReason } from '../attempts/schemas/attempt.schema';
import {
  ProctoringTimelineDto,
  RecordEventsDto,
  RecordEventsResponseDto,
} from './dto/proctoring.dto';
import { ProctoringEvent, ProctoringEventDocument } from './schemas/proctoring-event.schema';

@Injectable()
export class ProctoringService {
  constructor(
    @InjectModel(ProctoringEvent.name)
    private readonly eventModel: Model<ProctoringEventDocument>,
    private readonly attemptsService: AttemptsService,
    private readonly assessmentsService: AssessmentsService,
  ) {}

  /**
   * Stores a batch of browser events for an open attempt, counts the tracked
   * ones as violations and closes the attempt when the configured limit is hit.
   */
  async record(
    attemptId: string,
    candidateId: string,
    dto: RecordEventsDto,
  ): Promise<RecordEventsResponseDto> {
    const attempt = await this.attemptsService.getOwnedInProgress(attemptId, candidateId);
    const assessment = await this.assessmentsService.findById(attempt.assessment);
    if (!assessment) {
      throw new NotFoundException('Assessment not found');
    }

    const { trackedEvents, maxViolations } = assessment.proctoring;
    const tracked = new Set(trackedEvents);
    const now = new Date();

    const docs = dto.events.map((event) => ({
      attempt: attempt._id,
      assessment: attempt.assessment,
      candidate: attempt.candidate,
      type: event.type,
      // Client clocks are not trusted beyond keeping events inside the attempt window.
      occurredAt: new Date(
        Math.min(Math.max(event.occurredAt.getTime(), attempt.startedAt.getTime()), now.getTime()),
      ),
      receivedAt: now,
      countsAsViolation: tracked.has(event.type),
      details: event.details ?? '',
    }));
    await this.eventModel.insertMany(docs);

    const newViolations = docs.filter((d) => d.countsAsViolation).length;
    let violationCount = attempt.violationCount;
    if (newViolations > 0) {
      violationCount =
        (await this.attemptsService.incrementViolations(attempt._id, newViolations)) ?? violationCount;
    }

    let attemptSubmitted = false;
    if (maxViolations > 0 && violationCount >= maxViolations) {
      attemptSubmitted =
        (await this.attemptsService.finalize(attempt._id, SubmitReason.ViolationLimit)) !== null;
    }

    return {
      accepted: docs.length,
      violationCount,
      maxViolations,
      remainingViolations: maxViolations > 0 ? Math.max(0, maxViolations - violationCount) : null,
      attemptSubmitted,
      serverTime: new Date(),
    };
  }

  async timeline(attemptId: string, adminId: string): Promise<ProctoringTimelineDto> {
    const { attempt } = await this.attemptsService.findForAdmin(attemptId, adminId);
    const events = await this.eventModel
      .find({ attempt: attempt._id })
      .sort({ occurredAt: 1, _id: 1 })
      .lean()
      .exec();

    const countsByType: ProctoringTimelineDto['countsByType'] = {};
    for (const event of events) {
      countsByType[event.type] = (countsByType[event.type] ?? 0) + 1;
    }

    return {
      attemptId: attempt._id.toString(),
      violationCount: attempt.violationCount,
      countsByType,
      events: events.map((event) => ({
        id: event._id.toString(),
        type: event.type,
        occurredAt: event.occurredAt,
        receivedAt: event.receivedAt,
        countsAsViolation: event.countsAsViolation,
        details: event.details,
      })),
    };
  }
}
