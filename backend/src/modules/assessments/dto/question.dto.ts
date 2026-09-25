import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsEnum,
  IsMongoId,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { QuestionType } from '../../../common/enums/question-type.enum';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class QuestionOptionInputDto {
  @IsString()
  @MinLength(1)
  @MaxLength(1000)
  @Transform(trim)
  text: string;

  @IsBoolean()
  isCorrect: boolean;
}

export class CreateQuestionDto {
  @IsEnum(QuestionType)
  type: QuestionType;

  @IsString()
  @MinLength(1)
  @MaxLength(5000)
  @Transform(trim)
  prompt: string;

  /** Required for choice questions (2-10 options), must be empty for short answers. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => QuestionOptionInputDto)
  options?: QuestionOptionInputDto[];

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.5)
  @Max(100)
  marks: number;

  /** Deducted for a wrong objective answer when the assessment has negative marking on. */
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(100)
  negativeMarks?: number;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  @Transform(trim)
  referenceAnswer?: string;
}

export class ReorderQuestionsDto {
  /** Every question id of the assessment, in the desired order. */
  @IsArray()
  @ArrayMinSize(1)
  @ArrayUnique()
  @IsMongoId({ each: true })
  questionIds: string[];
}

export class AdminQuestionOptionDto {
  id: string;
  text: string;
  isCorrect: boolean;
}

export class AdminQuestionResponseDto {
  id: string;
  type: QuestionType;
  prompt: string;
  options: AdminQuestionOptionDto[];
  marks: number;
  negativeMarks: number;
  referenceAnswer: string;
  order: number;
}
