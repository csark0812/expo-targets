import { describe, expect, test } from 'bun:test';

import { entryFromTitle, releaseChangelog } from './release-changelog';

const HEAD = '# Changelog\n\nIntro.\n\n';
const OLD = '## [1.0.0] - 2026-01-01\n\n### Added\n\n- First\n';

function release(changelog: string, extra: Record<string, string> = {}) {
  return releaseChangelog({
    changelog,
    version: '1.1.0',
    date: '2026-12-05',
    repository: 'acme/lib',
    ...extra,
  });
}

describe('releaseChangelog', () => {
  test('moves Unreleased notes under the new version', () => {
    const out = release(
      `${HEAD}## [Unreleased]\n\n### Fixed\n\n- A bug\n\n${OLD}`
    );
    expect(out).toBe(
      `${HEAD}## [Unreleased]\n\n## [1.1.0] - 2026-12-05\n\n### Fixed\n\n- A bug\n\n${OLD}`
    );
  });

  test('falls back to the PR title when Unreleased is empty', () => {
    const out = release(`${HEAD}## [Unreleased]\n\n${OLD}`, {
      prTitle: 'feat(ios): synchronized folders',
      prNumber: '118',
    });
    expect(out).toContain(
      '## [1.1.0] - 2026-12-05\n\n### Added\n\n- Synchronized folders ([#118](https://github.com/acme/lib/pull/118))\n'
    );
  });

  test('is a no-op when the version exists or there is nothing to say', () => {
    const existing = `${HEAD}## [Unreleased]\n\n## [1.1.0] - 2026-12-01\n`;
    expect(release(existing, { prTitle: 'fix: x' })).toBe(existing);
    const empty = `${HEAD}## [Unreleased]\n\n${OLD}`;
    expect(release(empty)).toBe(empty);
  });
});

describe('entryFromTitle', () => {
  test('maps types and marks breaking changes', () => {
    expect(entryFromTitle({ prTitle: 'fix: crash on launch' })).toBe(
      '### Fixed\n\n- Crash on launch'
    );
    expect(entryFromTitle({ prTitle: 'chore(deps)!: Expo SDK 59' })).toBe(
      '### Changed\n\n- **Breaking:** Expo SDK 59'
    );
    expect(entryFromTitle({ prTitle: 'Plain title (#9)' })).toBe(
      '### Changed\n\n- Plain title'
    );
  });
});
