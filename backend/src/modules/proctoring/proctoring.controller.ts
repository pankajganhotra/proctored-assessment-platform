import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { Role } from '../../common/enums/role.enum';
import { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { ParseObjectIdPipe } from '../../common/pipes/parse-object-id.pipe';
import {
  ProctoringTimelineDto,
  RecordEventsDto,
  RecordEventsResponseDto,
} from './dto/proctoring.dto';
import { ProctoringService } from './proctoring.service';

@ApiTags('candidate')
@ApiBearerAuth()
@Roles(Role.Candidate)
@Controller('candidate/attempts/:attemptId/events')
export class CandidateProctoringController {
  constructor(private readonly proctoringService: ProctoringService) {}

  /** Reports browser events (tab switch, blur, fullscreen exit, copy, paste, right click). */
  @Post()
  record(
    @Param('attemptId', ParseObjectIdPipe) attemptId: string,
    @Body() dto: RecordEventsDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<RecordEventsResponseDto> {
    return this.proctoringService.record(attemptId, user.id, dto);
  }
}

@ApiTags('attempts (admin)')
@ApiBearerAuth()
@Roles(Role.Admin)
@Controller('admin/attempts/:attemptId/events')
export class AdminProctoringController {
  constructor(private readonly proctoringService: ProctoringService) {}

  /** Proctoring timeline of an attempt, oldest first. */
  @Get()
  timeline(
    @Param('attemptId', ParseObjectIdPipe) attemptId: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<ProctoringTimelineDto> {
    return this.proctoringService.timeline(attemptId, user.id);
  }
}
