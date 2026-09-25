import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { Role } from '../../common/enums/role.enum';
import { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { ParseObjectIdPipe } from '../../common/pipes/parse-object-id.pipe';
import { AttemptsService } from './attempts.service';
import {
  AdminAttemptDto,
  CandidateAttemptDto,
  GradeAnswerDto,
  SaveAnswerDto,
  SaveAnswerResponseDto,
} from './dto/attempt.dto';

@ApiTags('candidate')
@ApiBearerAuth()
@Roles(Role.Candidate)
@Controller('candidate')
export class CandidateAttemptsController {
  constructor(private readonly attemptsService: AttemptsService) {}

  /** Starts the attempt, or returns the existing one so the candidate can resume. */
  @Post('assignments/:assignmentId/start')
  @HttpCode(HttpStatus.OK)
  start(
    @Param('assignmentId', ParseObjectIdPipe) assignmentId: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<CandidateAttemptDto> {
    return this.attemptsService.start(assignmentId, user.id);
  }

  /** Current state of the attempt: questions, saved answers and server time for the timer. */
  @Get('attempts/:attemptId')
  get(
    @Param('attemptId', ParseObjectIdPipe) attemptId: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<CandidateAttemptDto> {
    return this.attemptsService.getForCandidate(attemptId, user.id);
  }

  /** Autosave endpoint. Idempotent per `seq`. */
  @Put('attempts/:attemptId/answers/:questionId')
  saveAnswer(
    @Param('attemptId', ParseObjectIdPipe) attemptId: string,
    @Param('questionId', ParseObjectIdPipe) questionId: string,
    @Body() dto: SaveAnswerDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<SaveAnswerResponseDto> {
    return this.attemptsService.saveAnswer(attemptId, questionId, user.id, dto);
  }

  /** Submits the attempt. A second submit is rejected with 409. */
  @Post('attempts/:attemptId/submit')
  @HttpCode(HttpStatus.OK)
  submit(
    @Param('attemptId', ParseObjectIdPipe) attemptId: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<CandidateAttemptDto> {
    return this.attemptsService.submit(attemptId, user.id);
  }
}

@ApiTags('attempts (admin)')
@ApiBearerAuth()
@Roles(Role.Admin)
@Controller('admin/attempts')
export class AdminAttemptsController {
  constructor(private readonly attemptsService: AttemptsService) {}

  /** Submission detail: every question with the candidate's answer, outcome and marks. */
  @Get(':attemptId')
  get(
    @Param('attemptId', ParseObjectIdPipe) attemptId: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<AdminAttemptDto> {
    return this.attemptsService.getForAdmin(attemptId, user.id);
  }

  /** Grades a short answer and recalculates the score. */
  @Put(':attemptId/questions/:questionId/grade')
  grade(
    @Param('attemptId', ParseObjectIdPipe) attemptId: string,
    @Param('questionId', ParseObjectIdPipe) questionId: string,
    @Body() dto: GradeAnswerDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<AdminAttemptDto> {
    return this.attemptsService.gradeAnswer(attemptId, questionId, user.id, dto);
  }
}
