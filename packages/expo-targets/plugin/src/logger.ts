// Module-level flag to prevent duplicate "Found X target(s)" logs
let hasLoggedTargetCount = false;

const PREFIX = '[expo-targets]';

export class Logger {
  private readonly debug: boolean;

  constructor(debug = false) {
    this.debug = debug;
    // Reset flag when debug is enabled to allow full logging
    if (debug) {
      hasLoggedTargetCount = false;
    }
  }

  /** Verbose output; only printed with `debug: true`. */
  log(message: string): void {
    if (this.debug) {
      console.log(`${PREFIX} ${message}`);
    }
  }

  /** One-line status in Expo's prebuild style (`✔ message | detail`). */
  logSparse(success: boolean, message: string, detail?: string): void {
    // Prevent duplicate "Found X target(s)" logs across multiple plugin invocations
    if (
      !this.debug &&
      message.startsWith('Found') &&
      message.includes('target(s)')
    ) {
      if (hasLoggedTargetCount) {
        return;
      }
      hasLoggedTargetCount = true;
    }

    const symbol = success ? '✔' : '✖';
    const detailStr = detail ? ` | ${detail}` : '';
    console.log(`${symbol} ${PREFIX} ${message}${detailStr}`);
  }

  warn(message: string): void {
    console.warn(`⚠ ${PREFIX} ${message}`);
  }

  error(message: string): void {
    console.error(`✖ ${PREFIX} ${message}`);
  }
}

// Reset flag for testing / new processes
export function resetLoggerState(): void {
  hasLoggedTargetCount = false;
}
