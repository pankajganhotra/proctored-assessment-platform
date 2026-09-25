import { AssessmentStatus } from '../assessments/schemas/assessment.schema';
import { AttemptStatus } from '../attempts/schemas/attempt.schema';
import { AssignmentsService } from './assignments.service';

describe('AssignmentsService.canStart', () => {
  const now = new Date('2026-01-01T10:00:00Z');
  const later = new Date('2026-01-01T11:00:00Z');
  const earlier = new Date('2026-01-01T09:00:00Z');

  it('allows starting a published assessment with no deadline', () => {
    expect(AssignmentsService.canStart({ dueAt: null }, AssessmentStatus.Published, undefined, now)).toBe(true);
  });

  it('blocks starting after the due date', () => {
    expect(AssignmentsService.canStart({ dueAt: earlier }, AssessmentStatus.Published, undefined, now)).toBe(false);
  });

  it('blocks starting an archived assessment', () => {
    expect(AssignmentsService.canStart({ dueAt: later }, AssessmentStatus.Archived, undefined, now)).toBe(false);
  });

  it('allows resuming an in-progress attempt before it expires', () => {
    const attempt = { status: AttemptStatus.InProgress, expiresAt: later };
    expect(AssignmentsService.canStart({ dueAt: null }, AssessmentStatus.Archived, attempt, now)).toBe(true);
  });

  it('blocks resuming an expired or submitted attempt', () => {
    expect(
      AssignmentsService.canStart({ dueAt: null }, AssessmentStatus.Published, { status: AttemptStatus.InProgress, expiresAt: earlier }, now),
    ).toBe(false);
    expect(
      AssignmentsService.canStart({ dueAt: null }, AssessmentStatus.Published, { status: AttemptStatus.Submitted, expiresAt: later }, now),
    ).toBe(false);
  });
});
