import { Controller, Get, Headers } from '@nestjs/common';
import { Public } from '@nestjs/authentication';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.js';
import { NewsService } from '../news/news.service.js';
import { AccountDeletionService } from '../users/account-deletion.service.js';
import { requireCronSecret } from './cron-secret.js';

/**
 * The upkeep that needs a clock: refreshing the news, and deleting the accounts whose 30 days are up. On a server that stays running both
 * have timers of their own. On Vercel there are none, so a scheduled job calls this (with CRON_SECRET as a bearer token), as often as the
 * news should refresh: every call is cheap when nothing is due.
 */
@Controller('maintenance')
export class MaintenanceController {
  private readonly secret: string | undefined;

  constructor(
    private readonly news: NewsService,
    private readonly deletion: AccountDeletionService,
    config: ConfigService<Env, true>,
  ) {
    this.secret = config.get('CRON_SECRET', { infer: true });
  }

  @Public()
  @Get('run')
  async run(@Headers('authorization') authorization: string | undefined) {
    requireCronSecret(this.secret, authorization);
    await this.news.tick();
    return { ok: true, deleted: await this.deletion.purgeDue() };
  }
}
