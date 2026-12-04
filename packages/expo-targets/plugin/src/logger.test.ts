import { afterEach, describe, expect, spyOn, test } from 'bun:test';

import { Logger, resetLoggerState } from './logger';

describe('Logger', () => {
  afterEach(() => resetLoggerState());

  test('warn and error always print', () => {
    const warn = spyOn(console, 'warn').mockImplementation(() => {});
    const error = spyOn(console, 'error').mockImplementation(() => {});
    const logger = new Logger(false);
    logger.warn('missing wrapper');
    logger.error('boom');
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]?.[0])).toContain('missing wrapper');
    expect(String(error.mock.calls[0]?.[0])).toContain('boom');
    warn.mockRestore();
    error.mockRestore();
  });

  test('log prints only in debug mode', () => {
    const log = spyOn(console, 'log').mockImplementation(() => {});
    new Logger(false).log('quiet');
    expect(log).not.toHaveBeenCalled();
    new Logger(true).log('loud');
    expect(log).toHaveBeenCalledTimes(1);
    log.mockRestore();
  });

  test('logSparse prints the target count once without debug', () => {
    const log = spyOn(console, 'log').mockImplementation(() => {});
    const logger = new Logger(false);
    logger.logSparse(true, 'Found 2 target(s)');
    logger.logSparse(true, 'Found 2 target(s)');
    expect(log).toHaveBeenCalledTimes(1);
    log.mockRestore();
  });
});
