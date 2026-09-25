import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { getConnectionToken } from '@nestjs/mongoose';
import { Connection } from 'mongoose';
import { AppModule } from '../app.module';
import { ProctoringEventType } from '../common/enums/proctoring-event-type.enum';
import { QuestionType } from '../common/enums/question-type.enum';
import { Role } from '../common/enums/role.enum';
import { AssessmentsService } from '../modules/assessments/assessments.service';
import { CreateAssessmentDto } from '../modules/assessments/dto/assessment.dto';
import { CreateQuestionDto } from '../modules/assessments/dto/question.dto';
import { AssignmentsService } from '../modules/assignments/assignments.service';
import { UserResponseDto } from '../modules/users/dto/user-response.dto';
import { UsersService } from '../modules/users/users.service';

const logger = new Logger('Seed');
// The app context runs with warnings only, so progress goes straight to stdout.
const log = (message: string) => console.log(message);

const SEED_USERS = {
  admin: { name: 'Priya Admin', email: 'admin@example.com', password: 'Admin@123', role: Role.Admin },
  candidates: [
    { name: 'Arjun Mehta', email: 'candidate1@example.com', password: 'Candidate@123' },
    { name: 'Sara Khan', email: 'candidate2@example.com', password: 'Candidate@123' },
    { name: 'Leo Fernandes', email: 'candidate3@example.com', password: 'Candidate@123' },
  ],
};

const single = (prompt: string, options: string[], correct: number, marks = 2, negativeMarks = 0.5): CreateQuestionDto => ({
  type: QuestionType.SingleChoice,
  prompt,
  marks,
  negativeMarks,
  options: options.map((text, index) => ({ text, isCorrect: index === correct })),
});

const multiple = (prompt: string, options: string[], correct: number[], marks = 3, negativeMarks = 1): CreateQuestionDto => ({
  type: QuestionType.MultipleChoice,
  prompt,
  marks,
  negativeMarks,
  options: options.map((text, index) => ({ text, isCorrect: correct.includes(index) })),
});

const short = (prompt: string, referenceAnswer: string, marks = 5): CreateQuestionDto => ({
  type: QuestionType.ShortAnswer,
  prompt,
  marks,
  referenceAnswer,
});

const ASSESSMENTS: { data: CreateAssessmentDto; questions: CreateQuestionDto[]; publish: boolean; assignTo: number[] }[] = [
  {
    data: {
      title: 'JavaScript Fundamentals',
      description: 'Core language concepts: scope, types, async behaviour.',
      instructions:
        'Answer every question. Your answers are saved automatically. Switching tabs, leaving fullscreen, copying or pasting are recorded. After 5 violations the attempt is submitted automatically.',
      durationMinutes: 20,
      negativeMarking: true,
      proctoring: {
        trackedEvents: Object.values(ProctoringEventType),
        maxViolations: 5,
        requireFullscreen: true,
      },
    },
    questions: [
      single('What does `typeof null` return?', ['"null"', '"object"', '"undefined"', '"number"'], 1),
      single('Which keyword declares a block-scoped variable that cannot be reassigned?', ['var', 'let', 'const', 'static'], 2),
      multiple('Which of these are falsy values?', ['0', '"0"', 'NaN', '[]', '""'], [0, 2, 4]),
      multiple('Which methods return a new array without mutating the original?', ['map', 'push', 'filter', 'splice', 'slice'], [0, 2, 4]),
      single('What is logged by `console.log(0.1 + 0.2 === 0.3)`?', ['true', 'false', 'undefined', 'It throws'], 1),
      short('Explain the difference between the microtask and macrotask queues.', 'Microtasks (promise callbacks, queueMicrotask) run after the current task and before the next macrotask (timers, I/O); the microtask queue is drained completely each time.'),
    ],
    publish: true,
    assignTo: [0, 1, 2],
  },
  {
    data: {
      title: 'Quick Timer Demo',
      description: 'Two minute assessment for trying out timer expiry and auto-submit.',
      instructions: 'You have two minutes. When the timer reaches zero the attempt is submitted for you.',
      durationMinutes: 2,
      negativeMarking: false,
      proctoring: {
        trackedEvents: [ProctoringEventType.TabSwitch, ProctoringEventType.FullscreenExit],
        maxViolations: 0,
        requireFullscreen: false,
      },
    },
    questions: [
      single('HTTP status code for "Not Found"?', ['400', '401', '404', '500'], 2, 1, 0),
      short('Name one advantage of server-side timers over client-side timers.', 'The client clock cannot be tampered with to gain extra time.', 2),
    ],
    publish: true,
    assignTo: [0, 1],
  },
  {
    data: {
      title: 'REST API Design (draft)',
      description: 'Work in progress. Not yet published.',
      durationMinutes: 30,
      negativeMarking: false,
    },
    questions: [
      single('Which method is idempotent?', ['POST', 'PUT', 'PATCH', 'None'], 1, 2, 0),
    ],
    publish: false,
    assignTo: [],
  },
];

async function seed() {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Refusing to seed a production database');
  }

  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });
  try {
    const connection = app.get<Connection>(getConnectionToken());
    log(`Resetting database "${connection.name}"`);
    await connection.dropDatabase();
    // Recreate indexes (unique constraints) that were dropped with the database.
    await Promise.all(Object.values(connection.models).map((model) => model.syncIndexes()));

    const users = app.get(UsersService);
    const assessments = app.get(AssessmentsService);
    const assignments = app.get(AssignmentsService);

    const admin = await users.create(SEED_USERS.admin);
    const candidates: UserResponseDto[] = [];
    for (const candidate of SEED_USERS.candidates) {
      candidates.push(await users.create({ ...candidate, role: Role.Candidate }));
    }

    for (const spec of ASSESSMENTS) {
      const assessment = await assessments.create(spec.data, admin.id);
      for (const question of spec.questions) {
        await assessments.addQuestion(assessment.id, admin.id, question);
      }
      if (spec.publish) {
        await assessments.publish(assessment.id, admin.id);
      }
      if (spec.assignTo.length > 0) {
        await assignments.assign(assessment.id, admin.id, {
          candidateIds: spec.assignTo.map((index) => candidates[index].id),
        });
      }
      log(`Created "${spec.data.title}" with ${spec.questions.length} question(s)`);
    }

    log('Seed complete. Sign in with:');
    log(`  admin      ${SEED_USERS.admin.email} / ${SEED_USERS.admin.password}`);
    for (const candidate of SEED_USERS.candidates) {
      log(`  candidate  ${candidate.email} / ${candidate.password}`);
    }
  } finally {
    await app.close();
  }
}

seed().catch((error) => {
  logger.error(error instanceof Error ? error.stack : error);
  process.exit(1);
});
