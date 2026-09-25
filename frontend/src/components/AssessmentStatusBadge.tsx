import type { AssessmentStatus } from '../api/types';
import { STATUS_LABELS } from '../utils/format';
import { StatusBadge } from './Feedback';

const TONES = { draft: 'neutral', published: 'success', archived: 'warning' } as const;

export function AssessmentStatusBadge({ status }: { status: AssessmentStatus }) {
  return <StatusBadge tone={TONES[status]}>{STATUS_LABELS[status]}</StatusBadge>;
}
