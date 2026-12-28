import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InMemoryCacheStore } from '../../test/support/in-memory-cache.js';
import { describeAnswers, MAX_CHAT_EMAILS_PER_PERSON_PER_HOUR, MAX_TEAM_EMAILS_PER_HOUR, SupportNotifier } from './support-notifier.js';

function setup(team: string[], options: { throws?: boolean; configured?: boolean } = {}) {
  const sent: { name: string; to: string | string[]; values: Record<string, string> }[] = [];
  const email = {
    isConfigured: () => options.configured ?? true,
    sendInBackground: (name: string, to: string | string[], values: Record<string, string>) => {
      if (options.throws) throw new Error('boom');
      sent.push({ name, to, values });
    },
  };
  const config = { get: () => team };
  const notifier = new SupportNotifier(config as never, email as never, new InMemoryCacheStore());
  return { notifier, sent };
}
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('SupportNotifier', () => {
  beforeEach(() => vi.useFakeTimers({ toFake: ['Date'] }));
  afterEach(() => vi.useRealTimers());

  it('emails the whole team about a chat message, feedback and a survey', async () => {
    const { notifier, sent } = setup(['a@example.com', 'b@example.com']);
    notifier.chat({ id: 'u1', email: 't@example.com' }, 'hello');
    notifier.feedback({ email: 't@example.com' }, { source: 'form', category: 'idea', message: 'Add alerts' });
    notifier.feedback({ email: 't@example.com' }, { source: 'tool', tool: 'rectangle', rating: 'up' });
    notifier.survey({ markets: ['gold'], gap: 4, wish: 'more' });
    await flush();
    expect(sent.map((s) => s.name).sort()).toEqual(['team-chat', 'team-feedback', 'team-feedback', 'team-survey']);
    expect(sent.every((s) => s.to.length === 2)).toBe(true);
    const feedback = sent.filter((s) => s.name === 'team-feedback').map((s) => s.values);
    expect(feedback[0]).toMatchObject({ from: 't@example.com', kind: 'An idea', tool: '', rating: '', message: 'Add alerts' });
    expect(feedback[1]).toMatchObject({ kind: 'How a tool went', tool: 'rectangle', rating: 'Good', message: '(no message, only a rating)' });
    expect(sent.find((s) => s.name === 'team-survey')!.values.answers).toBe('markets: gold\ngap: 4\nwish: more');
  });

  it('sends nothing, and fails nothing, when nobody is on the list', async () => {
    const { notifier, sent } = setup([]);
    notifier.chat({ id: 'u1', email: 't@example.com' }, 'hello');
    notifier.survey({ wish: 'x' });
    await flush();
    expect(sent).toEqual([]);
  });

  it('never throws at the person who wrote, whatever goes wrong with the email', async () => {
    const { notifier } = setup(['a@example.com'], { throws: true });
    expect(() => notifier.chat({ id: 'u1', email: 't@example.com' }, 'hello')).not.toThrow();
    expect(() => notifier.survey({ wish: 'x' })).not.toThrow();
    await flush();
  });

  it('emails about only so many messages from one person an hour, and only so many in all', async () => {
    const { notifier, sent } = setup(['a@example.com']);
    for (let i = 0; i < MAX_CHAT_EMAILS_PER_PERSON_PER_HOUR + 5; i++) notifier.chat({ id: 'u1', email: 't@example.com' }, `m${i}`);
    await flush();
    expect(sent).toHaveLength(MAX_CHAT_EMAILS_PER_PERSON_PER_HOUR);
    notifier.chat({ id: 'u2', email: 'o@example.com' }, 'someone else is still heard');
    await flush();
    expect(sent).toHaveLength(MAX_CHAT_EMAILS_PER_PERSON_PER_HOUR + 1);

    for (let i = 0; i < MAX_TEAM_EMAILS_PER_HOUR + 10; i++) notifier.survey({ wish: `s${i}` });
    await flush();
    expect(sent.length).toBe(MAX_TEAM_EMAILS_PER_HOUR); // the guard for the whole hour holds

    vi.setSystemTime(Date.now() + 3_700_000); // the next hour starts afresh
    notifier.survey({ wish: 'after' });
    await flush();
    expect(sent.at(-1)!.values.answers).toBe('wish: after');
  });
});

describe('describeAnswers', () => {
  it('writes one "question: answer" per line, joining lists', () => {
    expect(describeAnswers({ markets: ['gold', 'btc'], gap: 4, wish: 'a\nb' })).toBe('markets: gold, btc\ngap: 4\nwish: a\nb');
  });
});
