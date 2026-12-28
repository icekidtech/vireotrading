import { Inject, Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CACHE_STORE, type CacheStore } from '../cache/cache.store.js';
import type { Env } from '../config/env.js';
import { EmailService } from '../email/email.service.js';
import type { FeedbackBody } from './support.schemas.js';

/** Most emails to the team in an hour, of every kind together: a guard for the inbox and for the email plan, not a limit people will meet. */
export const MAX_TEAM_EMAILS_PER_HOUR = 120;
/** Most chat messages from one person that are emailed in an hour. Their messages are all kept either way. */
export const MAX_CHAT_EMAILS_PER_PERSON_PER_HOUR = 20;

const CATEGORY_LABELS: Record<string, string> = { idea: 'An idea', problem: 'Something is wrong', question: 'A question', other: 'Something else' };

type Answer = string | string[] | number;

/** "Ada Lovelace (ada@example.com)", or just the address for someone who has not given a name. */
export function describeSender(user: { email: string; name?: string | null }): string {
  return user.name ? `${user.name} (${user.email})` : user.email;
}

/** The answers one per line, "question: answer". Question ids are plain words; the answers are the person's own and are escaped by the template. */
export function describeAnswers(answers: Record<string, Answer>): string {
  return Object.entries(answers)
    .map(([question, answer]) => `${question}: ${Array.isArray(answer) ? answer.join(', ') : answer}`)
    .join('\n');
}

/**
 * Tells the team by email when a trader writes in the chat, sends feedback, or finishes the survey. The addresses are
 * SUPPORT_TEAM_EMAILS. Telling the team never makes the person's own request fail or wait: what they sent is already
 * saved, and the email is a courtesy on top. There is no reply-to on purpose: answers are given in the app, not by email.
 */
@Injectable()
export class SupportNotifier implements OnApplicationBootstrap {
  private readonly logger = new Logger(SupportNotifier.name);
  private readonly team: string[];

  constructor(
    config: ConfigService<Env, true>,
    private readonly email: EmailService,
    @Inject(CACHE_STORE) private readonly cache: CacheStore,
  ) {
    this.team = config.get('SUPPORT_TEAM_EMAILS', { infer: true });
  }

  onApplicationBootstrap() {
    if (this.team.length === 0) this.logger.warn('SUPPORT_TEAM_EMAILS is empty: nobody is emailed about new chat messages, feedback or survey answers');
    else if (!this.email.isConfigured()) this.logger.warn('Email is not configured (RESEND_API_KEY, EMAIL_FROM): the team cannot be emailed about new chat messages, feedback or survey answers');
    else this.logger.log(`The team is emailed about new chat messages, feedback and survey answers (${this.team.length} ${this.team.length === 1 ? 'address' : 'addresses'})`);
  }

  /** Whether an email may go out now, within the hourly guard. */
  private async allowed(): Promise<boolean> {
    if (this.team.length === 0) return false;
    const used = await this.cache.increment(`support:team-emails:${Math.floor(Date.now() / 3_600_000)}`, 3600);
    if (used > MAX_TEAM_EMAILS_PER_HOUR) {
      if (used === MAX_TEAM_EMAILS_PER_HOUR + 1) this.logger.warn(`More than ${MAX_TEAM_EMAILS_PER_HOUR} emails to the team this hour: the rest are kept in the app but not emailed`);
      return false;
    }
    return true;
  }

  /** Runs a notification without letting it affect the caller: it never throws and nothing waits for it. */
  private later(task: () => Promise<void>): void {
    void task().catch((error: unknown) => this.logger.warn(`Could not email the team: ${error instanceof Error ? error.name : 'unknown error'}`));
  }

  chat(from: { id: string; email: string; name?: string | null }, message: string): void {
    this.later(async () => {
      const used = await this.cache.increment(`support:chat-emails:${from.id}:${Math.floor(Date.now() / 3_600_000)}`, 3600);
      if (used > MAX_CHAT_EMAILS_PER_PERSON_PER_HOUR || !(await this.allowed())) return;
      this.email.sendInBackground('team-chat', this.team, { from: describeSender(from), message });
    });
  }

  feedback(from: { email: string; name?: string | null }, body: FeedbackBody): void {
    this.later(async () => {
      if (!(await this.allowed())) return;
      this.email.sendInBackground('team-feedback', this.team, {
        from: describeSender(from),
        kind: body.source === 'tool' ? 'How a tool went' : (CATEGORY_LABELS[body.category ?? ''] ?? 'Feedback'),
        tool: body.tool ?? '',
        rating: body.rating === 'up' ? 'Good' : body.rating === 'down' ? 'Not good' : '',
        message: body.message || '(no message, only a rating)',
      });
    });
  }

  survey(answers: Record<string, Answer>): void {
    this.later(async () => {
      if (!(await this.allowed())) return;
      this.email.sendInBackground('team-survey', this.team, { answers: describeAnswers(answers) });
    });
  }
}
