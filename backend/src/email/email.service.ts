import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Resend } from 'resend';
import type { Env } from '../config/env.js';
import { htmlToText, renderTemplate } from './template-renderer.js';
import { EMAIL_TEMPLATE_META, type EmailTemplateName, type EmailTemplates } from './templates.js';

/** The Resend client, or null when email is not configured. Tests replace it with a recording double. */
export const RESEND_CLIENT = Symbol('RESEND_CLIENT');
export type MailClient = Pick<Resend, 'emails'>;

/** Thrown when an email is requested but no Resend key or sender address is set. Nothing is sent. */
export class EmailNotConfiguredError extends Error {
  constructor() {
    super('Email is not configured: set RESEND_API_KEY and EMAIL_FROM.');
  }
}

const TEMPLATE_DIR = join(import.meta.dirname, 'templates');

/**
 * The logo travels inside each email as an inline attachment (referenced as cid:vireo-logo), so there
 * is no web address that can go missing, and it shows in Gmail, Outlook and Apple Mail. (Email apps
 * do not display SVG, so it is a PNG.)
 */
export const LOGO_CONTENT_ID = 'vireo-logo';
const LOGO_FILE = join(import.meta.dirname, 'assets', 'vireo-logo.png');

@Injectable()
export class EmailService {
  private readonly logger = new Logger(EmailService.name);
  private readonly layout: string;
  private readonly bodies = new Map<EmailTemplateName, string>();
  private readonly logo: Buffer;
  private readonly from?: string;

  constructor(
    config: ConfigService<Env, true>,
    @Inject(RESEND_CLIENT) private readonly client: MailClient | null,
  ) {
    this.from = config.get('EMAIL_FROM', { infer: true });

    // Read every template now, so a missing file stops startup instead of failing on someone's sign-up.
    this.layout = readFileSync(join(TEMPLATE_DIR, 'layout.html'), 'utf8');
    this.logo = readFileSync(LOGO_FILE);
    for (const name of Object.keys(EMAIL_TEMPLATE_META) as EmailTemplateName[]) {
      this.bodies.set(name, readFileSync(join(TEMPLATE_DIR, `${name}.html`), 'utf8'));
    }
  }

  /** Whether emails can be sent. Callers check this first, so they can answer honestly when it is false. */
  isConfigured(): boolean {
    return this.client !== null && Boolean(this.from);
  }

  /** The finished subject, HTML and plain text for a template. */
  render<T extends EmailTemplateName>(name: T, values: EmailTemplates[T]) {
    const meta = EMAIL_TEMPLATE_META[name];
    const body = renderTemplate(this.bodies.get(name)!, values as Record<string, string>);
    const html = renderTemplate(
      this.layout,
      { subject: meta.subject, preheader: meta.preheader, year: String(new Date().getUTCFullYear()) },
      { content: body },
    );
    return { subject: meta.subject, html, text: htmlToText(body) };
  }

  /** Sends one email. Throws if email is not configured or Resend refuses it. */
  async send<T extends EmailTemplateName>(name: T, to: string, values: EmailTemplates[T]): Promise<void> {
    if (!this.client || !this.from) throw new EmailNotConfiguredError();
    const { subject, html, text } = this.render(name, values);

    const { error } = await this.client.emails.send({
      from: this.from,
      to,
      subject,
      html,
      text,
      attachments: [{ filename: 'vireo-logo.png', content: this.logo, contentType: 'image/png', contentId: LOGO_CONTENT_ID }],
    });
    if (error) {
      // The message can name the recipient, so log only what is needed to debug: the template and Resend's error.
      this.logger.error(`Resend refused the "${name}" email: ${error.name}: ${error.message}`);
      throw new Error(`Could not send the "${name}" email`);
    }
  }

  /**
   * Sends without making the caller wait or fail. For emails that follow an action that already
   * succeeded (a sign-up, a password change): if the email fails, the action still stands.
   */
  sendInBackground<T extends EmailTemplateName>(name: T, to: string, values: EmailTemplates[T]): void {
    if (!this.isConfigured()) {
      this.logger.warn(`Skipped the "${name}" email: email is not configured`);
      return;
    }
    this.send(name, to, values).catch(() => {
      // Already logged in send().
    });
  }
}
