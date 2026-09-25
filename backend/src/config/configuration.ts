import * as Joi from 'joi';

export const envValidationSchema = Joi.object({
  NODE_ENV: Joi.string().valid('development', 'production', 'test').default('development'),
  PORT: Joi.number().port().default(4000),
  MONGODB_URI: Joi.string()
    .uri({ scheme: ['mongodb', 'mongodb+srv'] })
    .required(),
  JWT_SECRET: Joi.string().min(16).required(),
  JWT_EXPIRES_IN: Joi.string().default('8h'),
  CORS_ORIGIN: Joi.string().default('http://localhost:5173'),
  SUBMISSION_GRACE_SECONDS: Joi.number().min(0).max(60).default(5),
  EXPIRY_SWEEP_INTERVAL_SECONDS: Joi.number().min(0).default(15),
});

export interface AppConfig {
  env: string;
  port: number;
  mongodbUri: string;
  jwt: { secret: string; expiresIn: string };
  corsOrigins: string[];
  attempts: { graceSeconds: number; sweepIntervalSeconds: number };
}

export default (): AppConfig => ({
  env: process.env.NODE_ENV ?? 'development',
  port: Number(process.env.PORT ?? 4000),
  mongodbUri: process.env.MONGODB_URI as string,
  jwt: {
    secret: process.env.JWT_SECRET as string,
    expiresIn: process.env.JWT_EXPIRES_IN ?? '8h',
  },
  corsOrigins: (process.env.CORS_ORIGIN ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
  attempts: {
    graceSeconds: Number(process.env.SUBMISSION_GRACE_SECONDS ?? 5),
    sweepIntervalSeconds: Number(process.env.EXPIRY_SWEEP_INTERVAL_SECONDS ?? 15),
  },
});
