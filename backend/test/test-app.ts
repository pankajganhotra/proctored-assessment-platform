import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { App } from 'supertest/types';

export interface TestContext {
  app: INestApplication<App>;
  mongo: MongoMemoryServer;
  http: () => ReturnType<typeof request>;
}

/**
 * Boots the real application against a throwaway in-memory MongoDB. Env vars
 * are set before the app module is loaded because config is read at import.
 */
export async function createTestApp(): Promise<TestContext> {
  const mongo = await MongoMemoryServer.create();
  process.env.NODE_ENV = 'test';
  process.env.MONGODB_URI = mongo.getUri('assessment_e2e');
  process.env.JWT_SECRET = 'e2e-secret-with-enough-length';
  process.env.EXPIRY_SWEEP_INTERVAL_SECONDS = '0';
  process.env.SUBMISSION_GRACE_SECONDS = '0';

  const { AppModule } = await import('../src/app.module');
  const { configureApp } = await import('../src/app.setup');

  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = moduleRef.createNestApplication<INestApplication<App>>();
  configureApp(app);
  await app.init();

  return { app, mongo, http: () => request(app.getHttpServer()) };
}

export async function closeTestApp(ctx: TestContext | undefined): Promise<void> {
  await ctx?.app.close();
  await ctx?.mongo.stop();
}
