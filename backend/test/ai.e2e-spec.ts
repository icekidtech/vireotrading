import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { providersFromConfig } from '../src/ai/ai.module.js';
import { anthropicProvider, createProviders, groqProvider, requireProviders, type AiProvider } from '../src/ai/ai.providers.js';
import { usableMarks } from '../src/ai/ai.service.js';
import type { Mark } from '../src/ai/ai.schemas.js';
import { ACCEPTED, createApp } from './create-app.js';

const candles = Array.from({ length: 10 }, (_, i) => ({ time: 1000 + i, open: 100, high: 110, low: 90, close: 100 }));
const mark = (changes: Partial<Mark>): Mark => ({ kind: 'trend-line', startTime: 1000, startPrice: 95, endTime: 1005, endPrice: 105, bias: 'none', reason: 'x', ...changes });

describe('what the AI marks', () => {
  it('keeps a mark on real candles near their prices', () => {
    expect(usableMarks([mark({})], candles)).toHaveLength(1);
    expect(usableMarks([mark({ kind: 'horizontal-line', endTime: 0, endPrice: 0 })], candles)).toHaveLength(1);
  });

  it('drops made-up times, far-off prices and shapes with no size', () => {
    const bad = [
      mark({ startTime: 999 }),
      mark({ endTime: 2000 }),
      mark({ endPrice: 500 }),
      mark({ startPrice: -1 }),
      mark({ startTime: 1005, endTime: 1000 }),
      mark({ endTime: 1000 }),
      mark({ kind: 'rectangle', endPrice: 95 }),
    ];
    expect(usableMarks(bad, candles)).toEqual([]);
  });
});

describe('AI assistant (e2e)', () => {
  const parse = vi.fn();
  const create = vi.fn();
  let ctx: Awaited<ReturnType<typeof createApp>>;
  let auth: { Authorization: string };
  const http = () => request(ctx.app.getHttpServer());
  const ask = (body: object) => http().post('/ai/marks').set(auth).send(body);
  const question = { symbol: 'BTCUSD', timeframe: '1h', instruction: 'mark the support' };

  beforeAll(async () => {
    ctx = await createApp({
      aiProviders: [
        groqProvider({ chat: { completions: { create } } } as never, 'openai/gpt-oss-120b'),
        anthropicProvider({ beta: { messages: { parse } } } as never, 'claude-opus-5-6'),
      ],
    });
    const email = `ai-${Date.now()}@example.com`;
    const password = 'a-long-test-password-1';
    await http().post('/auth/register').send({ email, password, ...ACCEPTED }).expect(201);
    const login = await http().post('/auth/login').send({ email, password }).expect(200);
    auth = { Authorization: `Bearer ${login.body.accessToken}` };
  });
  afterAll(async () => ctx.app.close());
  // The first provider is down unless a test says otherwise.
  create.mockRejectedValue(Object.assign(new Error('down'), { status: 500 }));

  it('needs a signed-in user and a sensible request, and calls no model otherwise', async () => {
    await http().post('/ai/marks').send(question).expect(401);
    await ask({ ...question, instruction: '  ' }).expect(400);
    await ask({ ...question, instruction: 'x'.repeat(501) }).expect(400);
    await ask({ ...question, timeframe: '2h' }).expect(400);
    expect(parse).not.toHaveBeenCalled();
  });

  it("sends the server's own candles and returns only marks that fit them", async () => {
    parse.mockImplementationOnce(async (params: { messages: { content: string }[] }) => {
      const rows = params.messages[0]!.content.split('\n').filter((line) => /^\d+,/.test(line)).map((line) => line.split(',').map(Number));
      const [time, , , low] = rows[0]!;
      const good: Mark = { kind: 'horizontal-line', startTime: time!, startPrice: low!, endTime: time!, endPrice: low!, bias: 'none', reason: 'the low' };
      return { stop_reason: 'end_turn', parsed_output: { reply: 'Marked the low.', marks: [good, { ...good, startTime: 1 }] } };
    });
    const res = await ask(question).expect(200);
    expect(res.body.reply).toBe('Marked the low.');
    expect(res.body.marks).toHaveLength(1);
    expect(parse.mock.calls[0]![0]).toMatchObject({ model: 'claude-opus-5-6', fallbacks: 'default' });
  });

  it('uses the first provider that answers, and sends the free one fewer candles', async () => {
    create.mockResolvedValueOnce({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({ reply: 'From Groq.', marks: [] }) } }] });
    const calls = parse.mock.calls.length;
    const res = await ask(question).expect(200);
    expect(res.body).toMatchObject({ provider: 'groq', reply: 'From Groq.' });
    expect(parse.mock.calls.length).toBe(calls);
    const sent = create.mock.calls.at(-1)![0];
    expect(sent.response_format.json_schema.strict).toBe(true);
    expect(sent.messages[1].content.split('\n').filter((line: string) => /^\d+,/.test(line)).length).toBeLessThanOrEqual(100);
  });

  it('answers a refusal or a failure with an ordinary error, then limits how often one person can ask', async () => {
    parse.mockResolvedValueOnce({ stop_reason: 'refusal', parsed_output: null });
    parse.mockRejectedValueOnce(new Error('secret detail'));
    const first = (await ask(question).expect(503)).body.message as string;
    const second = (await ask(question).expect(503)).body.message as string;
    for (const message of [first, second]) {
      expect(message).toBe('We are having a network problem. Please try again in a moment.');
      expect(message).not.toMatch(/refusal|secret|key|set up|provider|groq|openai|anthropic|claude/i); // nothing about why, or who
    }

    parse.mockResolvedValue({ stop_reason: 'end_turn', parsed_output: { reply: 'ok', marks: [] } });
    const statuses: number[] = [];
    for (let i = 0; i < 6; i++) statuses.push((await ask(question)).status);
    expect(statuses).toContain(429);
  });

  it('says whether asking works, and never which companies answer', async () => {
    expect((await http().get('/ai/status').set(auth).expect(200)).body).toEqual({ available: true });
  });
});

describe('which AI providers are used', () => {
  const env = { AI_PROVIDERS: ['groq', 'openai', 'anthropic'] as ('groq' | 'openai' | 'anthropic')[], GROQ_MODEL: 'g', OPENAI_MODEL: 'o', ANTHROPIC_MODEL: 'a', GROQ_API_KEY: undefined, OPENAI_API_KEY: undefined, ANTHROPIC_API_KEY: undefined };
  const ids = (providers: AiProvider[]) => providers.map((p) => p.id);

  it('takes those with a key, in the order set', () => {
    expect(ids(createProviders(env))).toEqual([]);
    expect(ids(createProviders({ ...env, ANTHROPIC_API_KEY: 'k', GROQ_API_KEY: 'k' }))).toEqual(['groq', 'anthropic']);
    expect(ids(createProviders({ ...env, AI_PROVIDERS: ['openai', 'groq'], OPENAI_API_KEY: 'k', GROQ_API_KEY: 'k', ANTHROPIC_API_KEY: 'k' }))).toEqual(['openai', 'groq']);
  });
});

describe('starting without an AI provider', () => {
  const provider = { id: 'groq', candles: 100, ask: async () => ({ reply: '', marks: [] }) } as unknown as AiProvider;

  it('stops the server with a message that says what to set, rather than starting without it', () => {
    expect(() => requireProviders([])).toThrow(/GROQ_API_KEY.*OPENAI_API_KEY.*ANTHROPIC_API_KEY/);
    expect(requireProviders([provider])).toEqual([provider]);
  });
});

describe('the AI module at startup', () => {
  const config = (values: Record<string, unknown>) => ({ get: (key: string) => ({ AI_PROVIDERS: ['groq', 'openai', 'anthropic'], GROQ_MODEL: 'g', OPENAI_MODEL: 'o', ANTHROPIC_MODEL: 'a', ...values })[key] }) as never;

  it('refuses to start with no key at all, and with a key for a provider that is not in the list', () => {
    expect(() => providersFromConfig(config({}))).toThrow(/No AI provider is set up/);
    expect(() => providersFromConfig(config({ AI_PROVIDERS: ['openai'], GROQ_API_KEY: 'k' }))).toThrow(/No AI provider is set up/);
  });

  it('starts with one key, and lists them in the order set', () => {
    expect(providersFromConfig(config({ GROQ_API_KEY: 'k' })).map((p) => p.id)).toEqual(['groq']);
    expect(providersFromConfig(config({ GROQ_API_KEY: 'k', ANTHROPIC_API_KEY: 'k' })).map((p) => p.id)).toEqual(['groq', 'anthropic']);
  });
});
