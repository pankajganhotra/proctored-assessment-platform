import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { Role } from '../../common/enums/role.enum';
import { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { ParseObjectIdPipe } from '../../common/pipes/parse-object-id.pipe';
import { AssessmentDetail, AssessmentsService } from './assessments.service';
import {
  AssessmentResponseDto,
  CreateAssessmentDto,
  ListAssessmentsQueryDto,
  UpdateAssessmentDto,
} from './dto/assessment.dto';
import {
  AdminQuestionResponseDto,
  CreateQuestionDto,
  ReorderQuestionsDto,
} from './dto/question.dto';

@ApiTags('assessments (admin)')
@ApiBearerAuth()
@Roles(Role.Admin)
@Controller('admin/assessments')
export class AssessmentsController {
  constructor(private readonly assessmentsService: AssessmentsService) {}

  @Post()
  create(
    @Body() dto: CreateAssessmentDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<AssessmentResponseDto> {
    return this.assessmentsService.create(dto, user.id);
  }

  /** Lists assessments created by the calling admin. */
  @Get()
  list(
    @Query() query: ListAssessmentsQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<AssessmentResponseDto[]> {
    return this.assessmentsService.list(user.id, query);
  }

  /** Assessment with all questions, including the answer key. */
  @Get(':id')
  get(
    @Param('id', ParseObjectIdPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<AssessmentDetail> {
    return this.assessmentsService.getDetail(id, user.id);
  }

  /** Draft only. */
  @Patch(':id')
  update(
    @Param('id', ParseObjectIdPipe) id: string,
    @Body() dto: UpdateAssessmentDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<AssessmentResponseDto> {
    return this.assessmentsService.update(id, user.id, dto);
  }

  /** Draft only. */
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(
    @Param('id', ParseObjectIdPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<void> {
    return this.assessmentsService.remove(id, user.id);
  }

  /** Locks the assessment and makes it assignable. Requires at least one question. */
  @Post(':id/publish')
  @HttpCode(HttpStatus.OK)
  publish(
    @Param('id', ParseObjectIdPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<AssessmentResponseDto> {
    return this.assessmentsService.publish(id, user.id);
  }

  /** Stops new attempts from starting. Existing results stay available. */
  @Post(':id/archive')
  @HttpCode(HttpStatus.OK)
  archive(
    @Param('id', ParseObjectIdPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<AssessmentResponseDto> {
    return this.assessmentsService.archive(id, user.id);
  }

  @Post(':id/questions')
  addQuestion(
    @Param('id', ParseObjectIdPipe) id: string,
    @Body() dto: CreateQuestionDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<AdminQuestionResponseDto> {
    return this.assessmentsService.addQuestion(id, user.id, dto);
  }

  /** Replaces the question content. Option ids are regenerated. */
  @Put(':id/questions/:questionId')
  replaceQuestion(
    @Param('id', ParseObjectIdPipe) id: string,
    @Param('questionId', ParseObjectIdPipe) questionId: string,
    @Body() dto: CreateQuestionDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<AdminQuestionResponseDto> {
    return this.assessmentsService.replaceQuestion(id, questionId, user.id, dto);
  }

  @Delete(':id/questions/:questionId')
  @HttpCode(HttpStatus.NO_CONTENT)
  removeQuestion(
    @Param('id', ParseObjectIdPipe) id: string,
    @Param('questionId', ParseObjectIdPipe) questionId: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<void> {
    return this.assessmentsService.removeQuestion(id, questionId, user.id);
  }

  @Put(':id/questions-order')
  reorderQuestions(
    @Param('id', ParseObjectIdPipe) id: string,
    @Body() dto: ReorderQuestionsDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<AssessmentDetail> {
    return this.assessmentsService.reorderQuestions(id, user.id, dto.questionIds);
  }
}
