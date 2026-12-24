import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { watchPool } from './pool-monitor.js';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

const pool = (waitingCount: number) => ({ waitingCount, totalCount: 10, options: { max: 10 } });

describe('watchPool', () => {
  it('says nothing while no request is waiting for a connection', () => {
    const warn = vi.fn();
    const stop = watchPool(pool(0), { warn });
    vi.advanceTimersByTime(60_000);
    expect(warn).not.toHaveBeenCalled();
    stop();
  });

  it('warns when requests are waiting, naming the pool size and what to do', () => {
    const warn = vi.fn();
    const stop = watchPool(pool(7), { warn });
    vi.advanceTimersByTime(5_000);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]![0])).toMatch(/7 requests are waiting for one of its 10 connections.*DATABASE_POOL_MAX/);
    stop();
  });

  it('warns at most once a minute, however long the pool stays busy', () => {
    const warn = vi.fn();
    let clock = 0;
    const stop = watchPool(pool(3), { warn }, () => clock);
    for (let seconds = 5; seconds <= 180; seconds += 5) {
      clock = seconds * 1000;
      vi.advanceTimersByTime(5_000);
    }
    expect(warn.mock.calls.length).toBeGreaterThanOrEqual(2);
    expect(warn.mock.calls.length).toBeLessThanOrEqual(4);
    stop();
  });

  it('stops watching when told to', () => {
    const warn = vi.fn();
    const stop = watchPool(pool(5), { warn });
    stop();
    vi.advanceTimersByTime(120_000);
    expect(warn).not.toHaveBeenCalled();
  });
});
