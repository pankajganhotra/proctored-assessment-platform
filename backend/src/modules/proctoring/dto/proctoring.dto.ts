import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsDate,
  IsEnum,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { ProctoringEventType } from '../../../common/enums/proctoring-event-type.enum';

export class ProctoringEventInputDto {
  @IsEnum(ProctoringEventType)
  type: ProctoringEventType;

  @Type(() => Date)
  @IsDate()
  occurredAt: Date;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  details?: string;
}

export class RecordEventsDto {
  /** Events are batched by the client; at most 50 per request. */
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => ProctoringEventInputDto)
  events: ProctoringEventInputDto[];
}

export class RecordEventsResponseDto {
  accepted: number;
  violationCount: number;
  /** 0 means no limit. */
  maxViolations: number;
  /** Violations left before auto-submit, or null when there is no limit. */
  remainingViolations: number | null;
  /** True when this batch pushed the attempt over the limit and it was submitted. */
  attemptSubmitted: boolean;
  serverTime: Date;
}

export class ProctoringEventDto {
  id: string;
  type: ProctoringEventType;
  occurredAt: Date;
  receivedAt: Date;
  countsAsViolation: boolean;
  details: string;
}

export class ProctoringTimelineDto {
  attemptId: string;
  violationCount: number;
  countsByType: Partial<Record<ProctoringEventType, number>>;
  events: ProctoringEventDto[];
}
