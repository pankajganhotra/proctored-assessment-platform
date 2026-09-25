import { PartialType } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { ProctoringEventType } from '../../../common/enums/proctoring-event-type.enum';
import { AssessmentStatus } from '../schemas/assessment.schema';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class ProctoringSettingsDto {
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsEnum(ProctoringEventType, { each: true })
  trackedEvents?: ProctoringEventType[];

  /** 0 disables the limit. Reaching the limit submits the attempt automatically. */
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100)
  maxViolations?: number;

  @IsOptional()
  @IsBoolean()
  requireFullscreen?: boolean;
}

export class CreateAssessmentDto {
  @IsString()
  @MinLength(3)
  @MaxLength(200)
  @Transform(trim)
  title: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  @Transform(trim)
  description?: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  @Transform(trim)
  instructions?: string;

  @IsInt()
  @Min(1)
  @Max(600)
  durationMinutes: number;

  @IsOptional()
  @IsBoolean()
  negativeMarking?: boolean;

  @IsOptional()
  @ValidateNested()
  @Type(() => ProctoringSettingsDto)
  proctoring?: ProctoringSettingsDto;
}

export class UpdateAssessmentDto extends PartialType(CreateAssessmentDto) {}

export class ListAssessmentsQueryDto {
  @IsOptional()
  @IsEnum(AssessmentStatus)
  status?: AssessmentStatus;
}

export class AssessmentResponseDto {
  id: string;
  title: string;
  description: string;
  instructions: string;
  durationMinutes: number;
  status: AssessmentStatus;
  negativeMarking: boolean;
  proctoring: {
    trackedEvents: ProctoringEventType[];
    maxViolations: number;
    requireFullscreen: boolean;
  };
  questionCount: number;
  totalMarks: number;
  publishedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}
