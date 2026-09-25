import type { AssessmentStatus, ProctoringEventType, QuestionType, SubmitReason } from '../api/types';

export const QUESTION_TYPE_LABELS: Record<QuestionType, string> = {
  single_choice: 'Single choice',
  multiple_choice: 'Multiple choice',
  short_answer: 'Short answer',
};

export const EVENT_LABELS: Record<ProctoringEventType, string> = {
  tab_switch: 'Tab switch',
  window_blur: 'Window lost focus',
  fullscreen_exit: 'Exited fullscreen',
  copy_attempt: 'Copy attempt',
  paste_attempt: 'Paste attempt',
  right_click_attempt: 'Right-click attempt',
};

export const SUBMIT_REASON_LABELS: Record<SubmitReason, string> = {
  manual: 'Submitted by candidate',
  timer_expired: 'Auto-submitted: time up',
  violation_limit: 'Auto-submitted: violation limit',
};

export const STATUS_LABELS: Record<AssessmentStatus, string> = {
  draft: 'Draft',
  published: 'Published',
  archived: 'Archived',
};

const dateTime = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const time = new Intl.DateTimeFormat(undefined, { timeStyle: 'medium' });

export const formatDateTime = (value: string | null | undefined) => (value ? dateTime.format(new Date(value)) : '—');
export const formatTime = (value: string) => time.format(new Date(value));

/** 125000 -> "02:05", 3725000 -> "1:02:05" */
export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const mm = String(minutes).padStart(2, '0');
  const ss = String(seconds).padStart(2, '0');
  return hours > 0 ? `${hours}:${mm}:${ss}` : `${mm}:${ss}`;
}

/** Offset from the attempt start, e.g. "+04:12". */
export const formatOffset = (from: string, to: string) =>
  `+${formatCountdown(new Date(to).getTime() - new Date(from).getTime())}`;

export const formatMarks = (value: number) => (Number.isInteger(value) ? String(value) : value.toFixed(2).replace(/0$/, ''));

export const plural = (count: number, word: string) => `${formatMarks(count)} ${word}${count === 1 ? '' : 's'}`;
