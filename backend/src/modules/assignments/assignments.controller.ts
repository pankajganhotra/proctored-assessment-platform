import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { Role } from '../../common/enums/role.enum';
import { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { ParseObjectIdPipe } from '../../common/pipes/parse-object-id.pipe';
import { AssignmentsService } from './assignments.service';
import {
  AdminAssignmentDto,
  CandidateAssignmentDto,
  CreateAssignmentsDto,
  CreateAssignmentsResultDto,
} from './dto/assignment.dto';

@ApiTags('assignments (admin)')
@ApiBearerAuth()
@Roles(Role.Admin)
@Controller('admin/assessments/:assessmentId/assignments')
export class AdminAssignmentsController {
  constructor(private readonly assignmentsService: AssignmentsService) {}

  /** Assigns a published assessment to candidates. Safe to repeat: existing assignments are skipped. */
  @Post()
  assign(
    @Param('assessmentId', ParseObjectIdPipe) assessmentId: string,
    @Body() dto: CreateAssignmentsDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<CreateAssignmentsResultDto> {
    return this.assignmentsService.assign(assessmentId, user.id, dto);
  }

  /** Assigned candidates with their attempt status and score: the submissions overview. */
  @Get()
  list(
    @Param('assessmentId', ParseObjectIdPipe) assessmentId: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<AdminAssignmentDto[]> {
    return this.assignmentsService.listForAssessment(assessmentId, user.id);
  }

  @Delete(':assignmentId')
  @HttpCode(HttpStatus.NO_CONTENT)
  revoke(
    @Param('assessmentId', ParseObjectIdPipe) assessmentId: string,
    @Param('assignmentId', ParseObjectIdPipe) assignmentId: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<void> {
    return this.assignmentsService.revoke(assessmentId, assignmentId, user.id);
  }
}

@ApiTags('candidate')
@ApiBearerAuth()
@Roles(Role.Candidate)
@Controller('candidate/assignments')
export class CandidateAssignmentsController {
  constructor(private readonly assignmentsService: AssignmentsService) {}

  /** Assessments assigned to the calling candidate. */
  @Get()
  list(@CurrentUser() user: AuthenticatedUser): Promise<CandidateAssignmentDto[]> {
    return this.assignmentsService.listForCandidate(user.id);
  }
}
