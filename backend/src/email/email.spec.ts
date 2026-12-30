import type { ConfigService } from '@nestjs/config';
import { describe, expect, it, vi } from 'vitest';
import type { Env } from '../config/env.js';
import { EmailNotConfiguredError, EmailService, type MailClient } from './email.service.js';
import { chooseLogoSource, isPubliclyReachable } from './logo-source.js';
import { escapeHtml, htmlToText, renderTemplate } from './template-renderer.js';
import { EMAIL_TEMPLATE_META, describeDuration, type EmailTemplateName, type EmailTemplates } from './templates.js';

function service(overrides: Partial<Record<keyof Env, string>> = {}, client: MailClient | null = null) {
  const values: Record<string, string | undefined> = {
    EMAIL_FROM: 'Vireo Trading <no-reply@test.example>',
    APP_URL: 'http://localhost:3000',
    ...overrides,
  };
  return new EmailService({ get: (key: string) => values[key] } as unknown as ConfigService<Env, true>, client);
}

const SAMPLES: { [K in EmailTemplateName]: EmailTemplates[K] } = {
  'verify-email': { email: 'a@example.com', url: 'https://app.example/verify-email?token=abc', expiresIn: '24 hours' },
  welcome: { url: 'https://app.example/dashboard' },
  'password-reset': { email: 'a@example.com', url: 'https://app.example/reset-password?token=abc', expiresIn: '1 hour' },
  'password-changed': { email: 'a@example.com', url: 'https://app.example/forgot-password' },
  'admin-invite': { name: 'Ada Admin', url: 'https://admin.example/accept-invite?token=abc', expiresIn: '48 hours' },
  'feedback-reply': { name: 'Ada', url: 'https://app.example/support' },
  'team-reply': { name: 'Ada', url: 'https://app.example/support' },
  'admin-password-reset': { name: 'Ada Admin', url: 'https://admin.example/reset-password?token=abc', expiresIn: '1 hour' },
  'team-chat': { from: 'trader@example.com', message: 'The fib levels look off\nand this is a second line' },
  'team-feedback': { from: 'trader@example.com', kind: 'An idea', tool: 'fib-retracement', rating: 'Good', message: 'Add alerts' },
  'team-survey': { answers: 'markets: gold, btc\nwish: more tools' },
};

describe('renderTemplate', () => {
  it('escapes values so they cannot inject markup', () => {
    const html = renderTemplate('<p>{{name}}</p>', { name: '<script>alert(1)</script> & "x"' });
    expect(html).toBe('<p>&lt;script&gt;alert(1)&lt;/script&gt; &amp; &quot;x&quot;</p>');
  });

  it('only puts trusted HTML where triple braces are used', () => {
    expect(renderTemplate('{{{content}}}', {}, { content: '<b>ok</b>' })).toBe('<b>ok</b>');
    expect(() => renderTemplate('{{{content}}}', {})).toThrow(/content/);
  });

  it('handles if / else blocks', () => {
    const template = '{{#if logo}}IMG{{else}}TEXT{{/if}}';
    expect(renderTemplate(template, { logo: 'x' })).toBe('IMG');
    expect(renderTemplate(template, { logo: undefined })).toBe('TEXT');
  });

  it('refuses to render when a value is missing', () => {
    expect(() => renderTemplate('Hello {{name}}', {})).toThrow(/name/);
  });

  it('escapeHtml covers the five characters', () => {
    expect(escapeHtml(`&<>"'`)).toBe('&amp;&lt;&gt;&quot;&#39;');
  });
});

describe('htmlToText', () => {
  it('keeps links readable and strips markup', () => {
    const text = htmlToText('<p>Hi <strong>there</strong></p><p><a href="https://x.example/a?b=1&amp;c=2">Confirm</a></p>');
    expect(text).toContain('Hi there');
    expect(text).toContain('Confirm (https://x.example/a?b=1&c=2)');
    expect(text).not.toContain('<');
  });
});

describe('describeDuration', () => {
  it('speaks in minutes and hours', () => {
    expect(describeDuration(60 * 60_000)).toBe('1 hour');
    expect(describeDuration(24 * 60 * 60_000)).toBe('24 hours');
    expect(describeDuration(45 * 60_000)).toBe('45 minutes');
    expect(describeDuration(1000)).toBe('1 minute');
  });
});

describe('EmailService templates', () => {
  it.each(Object.keys(EMAIL_TEMPLATE_META) as EmailTemplateName[])('renders "%s" completely', (name) => {
    const { subject, html, text } = service().render(name, SAMPLES[name] as never);
    expect(subject).toBe(EMAIL_TEMPLATE_META[name].subject);
    expect(html).not.toMatch(/\{\{/); // nothing left unfilled
    expect(html).toContain('<!doctype html>');
    expect(html).toContain(escapeHtml(EMAIL_TEMPLATE_META[name].preheader));
    expect(html).toContain('src="data:image/png;base64,'); // local app: the logo is embedded
    expect(html).not.toContain('cid:');
    expect(html).toContain('Vireo Trading</td>'); // the brand name is live text, so it shows even if the image is blocked
    expect(html).toContain('info@vireofinance.app');
    expect(text).not.toContain('<');
    expect(text.length).toBeGreaterThan(40);
    const url = (SAMPLES[name] as { url?: string }).url;
    if (url) {
      expect(html).toContain(url);
      expect(text).toContain(url);
    }
  });

  it('shows what a trader wrote as text, never as markup, in the emails to the team', () => {
    const hostile = '<script>x()</script> <b>bold</b> & "q"';
    const chat = service().render('team-chat', { from: 'a@example.com', message: hostile });
    const feedback = service().render('team-feedback', { from: 'a@example.com', kind: 'An idea', tool: '', rating: '', message: hostile });
    const survey = service().render('team-survey', { answers: `wish: ${hostile}` });
    for (const { html } of [chat, feedback, survey]) {
      expect(html).not.toContain('<script>');
      expect(html).not.toContain('<b>bold</b>');
      expect(html).toContain('&lt;script&gt;x()&lt;/script&gt;');
    }
    expect(feedback.html).not.toContain('Tool:'); // left out when there is none
    expect(feedback.html).not.toContain('How it is:');
  });

  it('cannot be tricked by a hostile address', () => {
    const { html } = service().render('verify-email', { ...SAMPLES['verify-email'], email: '"><script>x()</script>@example.com' });
    expect(html).not.toContain('<script>');
  });
});

describe('logo source', () => {
  it('uses the app\'s own public copy when the app is on a public https address', () => {
    const service = chooseLogoSource('https://app.vireofinance.app/', 'data:embedded');
    expect(service).toEqual({ src: 'https://app.vireofinance.app/brand/vireo-mark.png', hosted: true });
  });

  it.each(['http://localhost:3000', 'https://localhost:3000', 'http://app.example.com', 'https://192.168.1.5', 'https://box.local', 'not a url'])(
    'embeds the logo when %s could not be reached by a mail reader',
    (url) => {
      expect(isPubliclyReachable(url)).toBe(false);
      expect(chooseLogoSource(url, 'data:embedded')).toEqual({ src: 'data:embedded', hosted: false });
    },
  );

  it('puts the hosted address into the email when the app is public', () => {
    const { html } = service({ APP_URL: 'https://app.vireofinance.app' }).render('welcome', SAMPLES.welcome);
    expect(html).toContain('src="https://app.vireofinance.app/brand/vireo-mark.png"');
    expect(html).not.toContain('data:image');
  });
});

describe('EmailService sending', () => {
  it('refuses to send when email is not configured', async () => {
    const unconfigured = service({}, null);
    expect(unconfigured.isConfigured()).toBe(false);
    await expect(unconfigured.send('welcome', 'a@example.com', SAMPLES.welcome)).rejects.toBeInstanceOf(EmailNotConfiguredError);
  });

  it('is not configured without a sender address', () => {
    const client = { emails: { send: vi.fn() } } as unknown as MailClient;
    expect(service({ EMAIL_FROM: undefined }, client).isConfigured()).toBe(false);
  });

  it('sends the rendered subject, html and text to the recipient', async () => {
    const send = vi.fn().mockResolvedValue({ data: { id: '1' }, error: null });
    const mailer = service({}, { emails: { send } } as unknown as MailClient);
    await mailer.send('welcome', 'a@example.com', SAMPLES.welcome);
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        from: 'Vireo Trading <no-reply@test.example>',
        to: 'a@example.com',
        subject: 'Welcome to Vireo Trading',
        html: expect.stringContaining('Welcome to Vireo Trading'),
        text: expect.stringContaining('https://app.example/dashboard'),
      }),
    );
  });

  it('fails, without leaking Resend details to the caller, when Resend refuses', async () => {
    const send = vi.fn().mockResolvedValue({ data: null, error: { name: 'validation_error', message: 'bad domain' } });
    const mailer = service({}, { emails: { send } } as unknown as MailClient);
    await expect(mailer.send('welcome', 'a@example.com', SAMPLES.welcome)).rejects.toThrow('Could not send the "welcome" email');
  });
});
