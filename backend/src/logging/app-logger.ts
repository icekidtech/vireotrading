import { createWriteStream, mkdirSync, type WriteStream } from 'node:fs';
import { dirname } from 'node:path';
import type { LoggerService } from '@nestjs/common';
import { createPainter, type Painter } from './ansi.js';
import { requestContext } from './request-context.js';

export type LogLevel = 'verbose' | 'debug' | 'log' | 'warn' | 'error' | 'fatal';
export const LOG_LEVELS: readonly LogLevel[] = ['verbose', 'debug', 'log', 'warn', 'error', 'fatal'];
const RANK: Record<LogLevel, number> = { verbose: 0, debug: 1, log: 2, warn: 3, error: 4, fatal: 5 };

export interface AppLoggerOptions {
  /** Messages below this level are dropped. */
  level: LogLevel;
  /** `pretty`: coloured, for people at a terminal. `json`: one object per line, for log collectors. */
  format: 'pretty' | 'json';
  colors: boolean;
  /** Also append every line, as JSON, to this file. */
  filePath?: string;
  /** Where console lines go. Defaults to the process's stdout; tests pass a collector. */
  writeLine?: (line: string) => void;
}

export interface RequestLogEntry {
  method: string;
  path: string;
  status: number;
  durationMs: number;
  bytes?: number;
  ip?: string;
  requestId: string;
  userId?: string;
  /** Why a request failed, when the server knows (the same message the client was sent). */
  reason?: string;
  userAgent?: string;
  /** The client went away before the response finished. */
  aborted?: boolean;
}

type Fields = Record<string, unknown>;

const SENSITIVE_KEY = /pass(word)?|token|secret|authorization|cookie|api[-_]?key|credential/i;
/** Identifiers and fingerprints (`userId`, `tokenFamilyId`, `emailHash`) are safe to log even if their name mentions a token. */
const SAFE_SUFFIX = /(Id|ID|_id|Hash|_hash)$/;
const MAX_FIELD_LENGTH = 500;

/** Defence in depth: nothing that looks like a secret is ever written, even by mistake. */
export function sanitize(value: unknown, depth = 0): unknown {
  if (typeof value === 'string') return value.length > MAX_FIELD_LENGTH ? `${value.slice(0, MAX_FIELD_LENGTH)}…` : value;
  if (value === null || typeof value !== 'object' || depth > 3) return value;
  if (Array.isArray(value)) return value.slice(0, 20).map((item) => sanitize(item, depth + 1));
  const clean: Fields = {};
  for (const [key, inner] of Object.entries(value)) {
    clean[key] = SENSITIVE_KEY.test(key) && !SAFE_SUFFIX.test(key) ? '[redacted]' : sanitize(inner, depth + 1);
  }
  return clean;
}

const CONTEXT_PATTERN = /^[\w .:-]{1,60}$/;

/**
 * The application's logger: coloured and readable at a terminal, JSON lines in production, and an
 * optional file. It also replaces Nest's own logger, so startup, errors and our own messages share
 * one format. Request bodies, passwords, tokens and cookies are never logged.
 */
export class AppLogger implements LoggerService {
  private readonly paint: Painter;
  private readonly file?: WriteStream;
  private fileFailed = false;

  constructor(private readonly options: AppLoggerOptions) {
    this.paint = createPainter(options.format === 'pretty' && options.colors);
    if (options.filePath) {
      mkdirSync(dirname(options.filePath), { recursive: true });
      this.file = createWriteStream(options.filePath, { flags: 'a', mode: 0o600 });
      this.file.on('error', (error) => {
        if (this.fileFailed) return;
        this.fileFailed = true;
        process.stderr.write(`Logging to ${options.filePath} failed: ${error.message}. Continuing on the console.\n`);
      });
    }
  }

  // ---- Nest's LoggerService ----

  log(message: unknown, ...params: unknown[]) {
    this.write('log', message, params);
  }
  error(message: unknown, ...params: unknown[]) {
    this.write('error', message, params);
  }
  warn(message: unknown, ...params: unknown[]) {
    this.write('warn', message, params);
  }
  debug(message: unknown, ...params: unknown[]) {
    this.write('debug', message, params);
  }
  verbose(message: unknown, ...params: unknown[]) {
    this.write('verbose', message, params);
  }
  fatal(message: unknown, ...params: unknown[]) {
    this.write('fatal', message, params);
  }

  // ---- our own ----

  /** One line per HTTP request: green for success, cyan for redirects, yellow for client errors, red for failures. */
  request(entry: RequestLogEntry) {
    const level: LogLevel = entry.status >= 500 ? 'error' : entry.status >= 400 || entry.aborted ? 'warn' : 'log';
    const { method, path, status, durationMs, ...rest } = entry;
    this.emit(level, `${method} ${path} ${status} ${durationMs}ms`, 'HTTP', { ...rest, method, path, status, durationMs }, undefined, entry);
  }

  /** Something about who can do what: sign-ins, failed attempts, token theft. Magenta tag, coloured by severity. */
  security(level: 'log' | 'warn' | 'error', event: string, fields: Fields = {}) {
    this.emit(level, event, 'Security', { security: true, ...fields });
  }

  /** Flush and close the log file. */
  close(): Promise<void> {
    const file = this.file;
    if (!file) return Promise.resolve();
    return new Promise((resolve) => file.end(resolve));
  }

  // ---- internals ----

  private write(level: LogLevel, message: unknown, params: unknown[]) {
    if (RANK[level] < RANK[this.options.level]) return;
    const parsed = this.parse(message, params);
    this.emit(level, parsed.message, parsed.context, parsed.fields, parsed.stack);
  }

  /** Nest calls `log(message, context)`, `error(message, stack, context)`, or passes objects for structured fields. */
  private parse(message: unknown, params: unknown[]) {
    let text: string;
    let stack: string | undefined;
    const fields: Fields = {};

    if (message instanceof Error) {
      text = message.message;
      stack = message.stack;
    } else if (typeof message === 'string') {
      text = message;
    } else if (message !== null && typeof message === 'object') {
      text = typeof (message as Fields).message === 'string' ? ((message as Fields).message as string) : 'log';
      Object.assign(fields, message);
    } else {
      text = String(message);
    }

    let context: string | undefined;
    for (const param of params) {
      if (param instanceof Error) stack ??= param.stack;
      else if (typeof param === 'string' && param.includes('\n')) stack ??= param;
      else if (typeof param === 'string' && context === undefined && CONTEXT_PATTERN.test(param)) context = param;
      else if (param !== null && typeof param === 'object') Object.assign(fields, param);
    }
    return { message: text, context, fields, stack };
  }

  private emit(level: LogLevel, message: string, context: string | undefined, fields: Fields = {}, stack?: string, request?: RequestLogEntry) {
    if (RANK[level] < RANK[this.options.level]) return;
    const ambient = requestContext.getStore();
    const time = new Date();
    const safe = sanitize({
      ...(ambient ? { requestId: ambient.requestId, ...(ambient.userId && { userId: ambient.userId }) } : {}),
      ...fields,
    }) as Fields;

    const record = { time: time.toISOString(), level, ...(context && { context }), message, ...safe, ...(stack && { stack }) };
    const json = JSON.stringify(record);
    this.file?.write(`${json}\n`);
    (this.options.writeLine ?? writeToStdout)(this.options.format === 'json' ? json : this.pretty(time, level, context, message, safe, stack, request));
  }

  private pretty(time: Date, level: LogLevel, context: string | undefined, message: string, fields: Fields, stack?: string, request?: RequestLogEntry) {
    const p = this.paint;
    const stamp = p.gray(time.toISOString().slice(11, 23));
    const tag = this.levelTag(level);

    if (request) return `${stamp} ${tag} ${this.requestLine(request)}`;

    const where = context ? ` ${context === 'Security' ? p.magenta(`[${context}]`) : p.gray(`[${context}]`)}` : '';
    const body = context === 'Security' ? this.byLevel(level, message) : message;
    const extras = this.fieldsText(fields, ['security']);
    return `${stamp} ${tag}${where} ${body}${extras ? ` ${p.gray(extras)}` : ''}${stack ? `\n${p.red(stack)}` : ''}`;
  }

  private requestLine(entry: RequestLogEntry) {
    const p = this.paint;
    const status = this.statusColour(entry.status)(String(entry.status));
    const slow = entry.durationMs >= 2000 ? p.red : entry.durationMs >= 500 ? p.yellow : p.gray;
    const parts = [
      p.blue(p.bold(entry.method.padEnd(6))),
      p.white(entry.path),
      entry.aborted ? p.yellow('aborted') : status,
      slow(`${entry.durationMs}ms`),
    ];
    const who = [entry.ip && `ip=${entry.ip}`, entry.userId && `user=${entry.userId}`, `req=${entry.requestId.slice(0, 8)}`].filter(Boolean).join(' ');
    parts.push(p.gray(who));
    if (entry.reason) parts.push(this.statusColour(entry.status)(`“${entry.reason}”`));
    return parts.join(' ');
  }

  private statusColour(status: number): (text: string) => string {
    const p = this.paint;
    if (status >= 500) return (t) => p.red(p.bold(t));
    if (status >= 400) return p.yellow;
    if (status >= 300) return p.cyan;
    return p.green;
  }

  private levelTag(level: LogLevel) {
    const p = this.paint;
    switch (level) {
      case 'fatal':
        return p.bgRed(p.white(' FATAL '));
      case 'error':
        return p.red(p.bold('ERROR'));
      case 'warn':
        return p.yellow(p.bold('WARN '));
      case 'log':
        return p.green('INFO ');
      case 'debug':
        return p.magenta('DEBUG');
      default:
        return p.cyan('TRACE');
    }
  }

  private byLevel(level: LogLevel, text: string) {
    const p = this.paint;
    if (level === 'error' || level === 'fatal') return p.red(p.bold(text));
    if (level === 'warn') return p.yellow(text);
    return p.green(text);
  }

  private fieldsText(fields: Fields, skip: string[] = []) {
    return Object.entries(fields)
      .filter(([key, value]) => !skip.includes(key) && key !== 'requestId' && value !== undefined)
      .map(([key, value]) => `${key}=${typeof value === 'string' ? value : JSON.stringify(value)}`)
      .join(' ');
  }
}

function writeToStdout(line: string) {
  process.stdout.write(`${line}\n`);
}
