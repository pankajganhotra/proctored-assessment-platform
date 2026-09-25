export type Role = 'admin' | 'candidate';
export type AssessmentStatus = 'draft' | 'published' | 'archived';
export type QuestionType = 'single_choice' | 'multiple_choice' | 'short_answer';
export type AttemptStatus = 'in_progress' | 'submitted';
export type SubmitReason = 'manual' | 'timer_expired' | 'violation_limit';
export type QuestionOutcome = 'correct' | 'incorrect' | 'unanswered' | 'pending_review' | 'reviewed';
export type ProctoringEventType =
  | 'tab_switch'
  | 'window_blur'
  | 'fullscreen_exit'
  | 'copy_attempt'
  | 'paste_attempt'
  | 'right_click_attempt';

export const PROCTORING_EVENT_TYPES: ProctoringEventType[] = [
  'tab_switch',
  'window_blur',
  'fullscreen_exit',
  'copy_attempt',
  'paste_attempt',
  'right_click_attempt',
];

export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
  createdAt: string;
}

export interface AuthResponse {
  accessToken: string;
  expiresIn: string;
  user: User;
}

export interface ProctoringSettings {
  trackedEvents: ProctoringEventType[];
  maxViolations: number;
  requireFullscreen: boolean;
}

export interface Assessment {
  id: string;
  title: string;
  description: string;
  instructions: string;
  durationMinutes: number;
  status: AssessmentStatus;
  negativeMarking: boolean;
  proctoring: ProctoringSettings;
  questionCount: number;
  totalMarks: number;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AdminQuestion {
  id: string;
  type: QuestionType;
  prompt: string;
  options: { id: string; text: string; isCorrect: boolean }[];
  marks: number;
  negativeMarks: number;
  referenceAnswer: string;
  order: number;
}

export interface AssessmentDetail extends Assessment {
  questions: AdminQuestion[];
}

export interface AssessmentInput {
  title: string;
  description?: string;
  instructions?: string;
  durationMinutes: number;
  negativeMarking?: boolean;
  proctoring?: Partial<ProctoringSettings>;
}

export interface QuestionInput {
  type: QuestionType;
  prompt: string;
  options?: { text: string; isCorrect: boolean }[];
  marks: number;
  negativeMarks?: number;
  referenceAnswer?: string;
}

export interface AttemptSummary {
  id: string;
  status: AttemptStatus;
  startedAt: string;
  expiresAt: string;
  submittedAt: string | null;
  submitReason: SubmitReason | null;
  violationCount: number;
  score: number | null;
  maxScore: number | null;
  pendingReview: number;
}

export interface AdminAssignment {
  id: string;
  candidate: { id: string; name: string; email: string };
  dueAt: string | null;
  createdAt: string;
  attempt: AttemptSummary | null;
}

export interface AssignResult {
  assigned: number;
  alreadyAssigned: string[];
  invalidCandidateIds: string[];
}

export interface CandidateAssignment {
  id: string;
  dueAt: string | null;
  assignedAt: string;
  assessment: {
    id: string;
    title: string;
    description: string;
    instructions: string;
    durationMinutes: number;
    questionCount: number;
    totalMarks: number;
    status: AssessmentStatus;
    requireFullscreen: boolean;
    maxViolations: number;
    negativeMarking: boolean;
  };
  attempt: AttemptSummary | null;
  canStart: boolean;
}

export interface CandidateQuestion {
  id: string;
  type: QuestionType;
  prompt: string;
  options: { id: string; text: string }[];
  marks: number;
  negativeMarks: number;
}

export interface SavedAnswer {
  selectedOptionIds: string[];
  text: string;
  seq: number;
  savedAt: string;
}

export interface ResultSummary {
  score: number;
  maxScore: number;
  correctCount: number;
  incorrectCount: number;
  unansweredCount: number;
  pendingReviewCount: number;
}

export interface CandidateAttempt {
  id: string;
  assignmentId: string;
  status: AttemptStatus;
  startedAt: string;
  expiresAt: string;
  submittedAt: string | null;
  submitReason: SubmitReason | null;
  serverTime: string;
  violationCount: number;
  assessment: {
    id: string;
    title: string;
    instructions: string;
    durationMinutes: number;
    negativeMarking: boolean;
    status: AssessmentStatus;
    proctoring: ProctoringSettings;
  };
  questions: CandidateQuestion[];
  answers: Record<string, SavedAnswer>;
  result: ResultSummary | null;
}

export interface SaveAnswerResponse {
  questionId: string;
  applied: boolean;
  seq: number;
  savedAt: string;
  serverTime: string;
  expiresAt: string;
}

export interface RecordEventsResponse {
  accepted: number;
  violationCount: number;
  maxViolations: number;
  remainingViolations: number | null;
  attemptSubmitted: boolean;
  serverTime: string;
}

export interface AdminAttemptQuestion extends AdminQuestion {
  answer: { selectedOptionIds: string[]; text: string; savedAt: string } | null;
  outcome: QuestionOutcome | null;
  awarded: number | null;
  feedback: string;
}

export interface AdminAttempt {
  id: string;
  status: AttemptStatus;
  startedAt: string;
  expiresAt: string;
  submittedAt: string | null;
  submitReason: SubmitReason | null;
  violationCount: number;
  candidate: { id: string; name: string; email: string };
  assessment: {
    id: string;
    title: string;
    durationMinutes: number;
    negativeMarking: boolean;
    maxViolations: number;
  };
  result: ResultSummary | null;
  questions: AdminAttemptQuestion[];
}

export interface ProctoringEvent {
  id: string;
  type: ProctoringEventType;
  occurredAt: string;
  receivedAt: string;
  countsAsViolation: boolean;
  details: string;
}

export interface ProctoringTimeline {
  attemptId: string;
  violationCount: number;
  countsByType: Partial<Record<ProctoringEventType, number>>;
  events: ProctoringEvent[];
}
