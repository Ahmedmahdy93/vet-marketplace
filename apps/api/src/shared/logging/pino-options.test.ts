import { pino } from 'pino';
import { describe, expect, it } from 'vitest';
import { loggingSettings, pinoOptions, REDACTED, REDACTED_KEYS } from './pino-options.js';

function capture(): { lines: Record<string, unknown>[]; write: (line: string) => void } {
  const lines: Record<string, unknown>[] = [];
  return {
    lines,
    write: (line: string) => {
      lines.push(JSON.parse(line) as Record<string, unknown>);
    },
  };
}

describe('logging settings', () => {
  it('defaults to info, and to pretty output only in a terminal outside production', () => {
    expect(loggingSettings('api', {}, true)).toEqual({
      process: 'api',
      level: 'info',
      pretty: true,
    });
    expect(loggingSettings('api', {}, false).pretty).toBe(false);
    expect(loggingSettings('api', { NODE_ENV: 'production' }, true).pretty).toBe(false);
    expect(loggingSettings('worker', { LOG_PRETTY: '1', NODE_ENV: 'production' }, false)).toEqual({
      process: 'worker',
      level: 'info',
      pretty: true,
    });
    expect(loggingSettings('api', { LOG_PRETTY: '0' }, true).pretty).toBe(false);
    expect(loggingSettings('api', { LOG_LEVEL: 'debug' }, false).level).toBe('debug');
  });

  it('rejects a level pino does not know', () => {
    expect(() => loggingSettings('api', { LOG_LEVEL: 'loud' }, false)).toThrow('LOG_LEVEL');
  });
});

describe('pino options', () => {
  const sink = capture();
  const logger = pino(pinoOptions({ process: 'api', level: 'info', pretty: false }), sink);

  it('writes JSON lines with the process name, an ISO time and the error chain', () => {
    const cause = new Error('inner');
    logger.error({ err: new Error('outer', { cause }) }, 'failed');
    const line = sink.lines.at(-1);
    expect(line).toMatchObject({ level: 50, process: 'api', msg: 'failed' });
    expect(line?.time).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(line).not.toHaveProperty('pid');
    expect(line?.err).toMatchObject({ message: 'outer', cause: { message: 'inner' } });
  });

  it('redacts credentials, codes, tokens and contact data at every depth that matters', () => {
    for (const key of REDACTED_KEYS) {
      logger.info({
        [key]: 'top',
        user: { [key]: 'one', profile: { [key]: 'two', more: { [key]: 'three' } } },
        list: [{ [key]: 'in-array' }],
      });
      const line = sink.lines.at(-1) as {
        user: { profile: { more: Record<string, unknown> } & Record<string, unknown> } & Record<
          string,
          unknown
        >;
        list: Record<string, unknown>[];
      } & Record<string, unknown>;
      expect(line[key], key).toBe(REDACTED);
      expect(line.user[key], key).toBe(REDACTED);
      expect(line.user.profile[key], key).toBe(REDACTED);
      expect(line.user.profile.more[key], key).toBe(REDACTED);
      expect(line.list[0]?.[key], key).toBe(REDACTED);
    }
  });

  it('leaves other fields alone', () => {
    logger.info({ orderId: 'o-1', amount: '150.75', req: { headers: { accept: 'json' } } });
    expect(sink.lines.at(-1)).toMatchObject({
      orderId: 'o-1',
      amount: '150.75',
      req: { headers: { accept: 'json' } },
    });
  });

  it('redacts authorization and cookie headers wherever a request is logged', () => {
    logger.info({
      req: { headers: { authorization: 'Bearer x', cookie: 'a=b' } },
      res: { headers: { 'set-cookie': 'a=b' } },
    });
    expect(sink.lines.at(-1)).toMatchObject({
      req: { headers: { authorization: REDACTED, cookie: REDACTED } },
      res: { headers: { 'set-cookie': REDACTED } },
    });
  });
});
