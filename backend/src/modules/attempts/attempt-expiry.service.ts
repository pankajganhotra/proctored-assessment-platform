import { Injectable, Logger, OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AppConfig } from '../../config/configuration';
import { AttemptsService } from './attempts.service';

/**
 * Background safety net for the timer. The client submits when its countdown
 * reaches zero, and any read of an expired attempt closes it, but a candidate
 * who simply closes the tab would otherwise stay "in progress" forever.
 */
@Injectable()
export class AttemptExpiryService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(AttemptExpiryService.name);
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    private readonly attemptsService: AttemptsService,
    private readonly config: ConfigService<AppConfig, true>,
  ) {}

  onApplicationBootstrap(): void {
    const seconds = this.config.get('attempts', { infer: true }).sweepIntervalSeconds;
    if (seconds <= 0) {
      return;
    }
    this.timer = setInterval(() => void this.tick(), seconds * 1000);
    this.timer.unref();
  }

  onApplicationShutdown(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  private async tick(): Promise<void> {
    if (this.running) {
      return;
    }
    this.running = true;
    try {
      await this.attemptsService.sweepExpired();
    } catch (error) {
      this.logger.error('Expiry sweep failed', error instanceof Error ? error.stack : String(error));
    } finally {
      this.running = false;
    }
  }
}
