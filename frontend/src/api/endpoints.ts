import { api } from './client';
import type {
  AdminAssignment,
  AdminAttempt,
  AdminQuestion,
  Assessment,
  AssessmentDetail,
  AssessmentInput,
  AssessmentStatus,
  AssignResult,
  AuthResponse,
  CandidateAssignment,
  CandidateAttempt,
  ProctoringEventType,
  ProctoringTimeline,
  QuestionInput,
  RecordEventsResponse,
  SaveAnswerResponse,
  User,
} from './types';

export const authApi = {
  login: (email: string, password: string) => api.post<AuthResponse>('/auth/login', { email, password }),
  register: (name: string, email: string, password: string) =>
    api.post<AuthResponse>('/auth/register', { name, email, password }),
  me: () => api.get<User>('/auth/me'),
};

export const adminApi = {
  listCandidates: (search = '') =>
    api.get<User[]>(`/admin/users?role=candidate${search ? `&search=${encodeURIComponent(search)}` : ''}`),

  listAssessments: (status?: AssessmentStatus) =>
    api.get<Assessment[]>(`/admin/assessments${status ? `?status=${status}` : ''}`),
  getAssessment: (id: string) => api.get<AssessmentDetail>(`/admin/assessments/${id}`),
  createAssessment: (input: AssessmentInput) => api.post<Assessment>('/admin/assessments', input),
  updateAssessment: (id: string, input: Partial<AssessmentInput>) =>
    api.patch<Assessment>(`/admin/assessments/${id}`, input),
  deleteAssessment: (id: string) => api.delete<void>(`/admin/assessments/${id}`),
  publishAssessment: (id: string) => api.post<Assessment>(`/admin/assessments/${id}/publish`),
  archiveAssessment: (id: string) => api.post<Assessment>(`/admin/assessments/${id}/archive`),

  addQuestion: (assessmentId: string, input: QuestionInput) =>
    api.post<AdminQuestion>(`/admin/assessments/${assessmentId}/questions`, input),
  replaceQuestion: (assessmentId: string, questionId: string, input: QuestionInput) =>
    api.put<AdminQuestion>(`/admin/assessments/${assessmentId}/questions/${questionId}`, input),
  deleteQuestion: (assessmentId: string, questionId: string) =>
    api.delete<void>(`/admin/assessments/${assessmentId}/questions/${questionId}`),
  reorderQuestions: (assessmentId: string, questionIds: string[]) =>
    api.put<AssessmentDetail>(`/admin/assessments/${assessmentId}/questions-order`, { questionIds }),

  listAssignments: (assessmentId: string) =>
    api.get<AdminAssignment[]>(`/admin/assessments/${assessmentId}/assignments`),
  assign: (assessmentId: string, candidateIds: string[], dueAt?: string) =>
    api.post<AssignResult>(`/admin/assessments/${assessmentId}/assignments`, { candidateIds, dueAt }),
  revokeAssignment: (assessmentId: string, assignmentId: string) =>
    api.delete<void>(`/admin/assessments/${assessmentId}/assignments/${assignmentId}`),

  getAttempt: (attemptId: string) => api.get<AdminAttempt>(`/admin/attempts/${attemptId}`),
  getTimeline: (attemptId: string) => api.get<ProctoringTimeline>(`/admin/attempts/${attemptId}/events`),
  gradeAnswer: (attemptId: string, questionId: string, awarded: number, feedback: string) =>
    api.put<AdminAttempt>(`/admin/attempts/${attemptId}/questions/${questionId}/grade`, { awarded, feedback }),
};

export const candidateApi = {
  listAssignments: () => api.get<CandidateAssignment[]>('/candidate/assignments'),
  start: (assignmentId: string) => api.post<CandidateAttempt>(`/candidate/assignments/${assignmentId}/start`),
  getAttempt: (attemptId: string) => api.get<CandidateAttempt>(`/candidate/attempts/${attemptId}`),
  saveAnswer: (
    attemptId: string,
    questionId: string,
    answer: { selectedOptionIds?: string[]; text?: string; seq: number },
  ) => api.put<SaveAnswerResponse>(`/candidate/attempts/${attemptId}/answers/${questionId}`, answer),
  submit: (attemptId: string) => api.post<CandidateAttempt>(`/candidate/attempts/${attemptId}/submit`),
  recordEvents: (
    attemptId: string,
    events: { type: ProctoringEventType; occurredAt: string; details?: string }[],
  ) => api.post<RecordEventsResponse>(`/candidate/attempts/${attemptId}/events`, { events }),
};
