/**
 * Release step for CHANGELOG.md, run by scripts/release-version.sh.
 *
 * Moves everything under `## [Unreleased]` into `## [<version>] - <date>` and
 * leaves an empty `## [Unreleased]` on top. When nobody wrote an Unreleased
 * entry, the merged PR's title becomes the entry, filed by its conventional
 * commit type (feat: Added, fix: Fixed, anything else: Changed).
 *
 * Usage: bun scripts/release-changelog.ts <version>
 * Env: PR_TITLE, PR_NUMBER, GITHUB_REPOSITORY (all optional).
 */
import fs from 'node:fs';

const UNRELEASED = '## [Unreleased]';

export interface ReleaseInput {
  changelog: string;
  version: string;
  date: string;
  prTitle?: string;
  prNumber?: string;
  repository?: string;
}

function sectionFor(type: string): string {
  if (type === 'feat') return 'Added';
  if (type === 'fix') return 'Fixed';
  return 'Changed';
}

/** `feat(ios)!: Thing` → `### Added` + `- **Breaking:** Thing (#12)`. */
export function entryFromTitle({
  prTitle,
  prNumber,
  repository,
}: Pick<ReleaseInput, 'prTitle' | 'prNumber' | 'repository'>): string {
  const title = (prTitle ?? '').trim();
  const match = title.match(/^(\w+)(\([^)]*\))?(!)?:\s*(.+)$/);
  const type = match?.[1] ?? '';
  const breaking = Boolean(match?.[3]);
  const subject = (match?.[4] ?? title).replace(/\s*\(#\d+\)$/, '');
  const text = subject.charAt(0).toUpperCase() + subject.slice(1);
  const link =
    prNumber && repository
      ? ` ([#${prNumber}](https://github.com/${repository}/pull/${prNumber}))`
      : '';
  return `### ${sectionFor(type)}\n\n- ${breaking ? '**Breaking:** ' : ''}${text}${link}`;
}

/** Return the changelog with the release section cut, or unchanged when the version is already there. */
export function releaseChangelog(input: ReleaseInput): string {
  const { changelog, version, date } = input;
  if (changelog.includes(`## [${version}]`)) {
    return changelog;
  }
  const start = changelog.indexOf(UNRELEASED);
  if (start === -1) {
    throw new Error(`CHANGELOG.md has no "${UNRELEASED}" heading`);
  }
  const bodyStart = start + UNRELEASED.length;
  const next = changelog.indexOf('\n## [', bodyStart);
  const bodyEnd = next === -1 ? changelog.length : next;
  const notes = changelog.slice(bodyStart, bodyEnd).trim();
  const body = notes || (input.prTitle ? entryFromTitle(input) : '');
  if (!body) {
    return changelog;
  }
  return (
    `${changelog.slice(0, start)}${UNRELEASED}\n\n## [${version}] - ${date}\n\n${body}\n` +
    changelog.slice(bodyEnd)
  );
}

if (import.meta.main) {
  const version = process.argv[2];
  if (!version) {
    console.error('usage: bun scripts/release-changelog.ts <version>');
    process.exit(1);
  }
  const file = 'CHANGELOG.md';
  const changelog = fs.readFileSync(file, 'utf8');
  const next = releaseChangelog({
    changelog,
    version,
    date: new Date().toISOString().slice(0, 10),
    prTitle: process.env.PR_TITLE,
    prNumber: process.env.PR_NUMBER,
    repository: process.env.GITHUB_REPOSITORY,
  });
  if (next !== changelog) {
    fs.writeFileSync(file, next);
    console.log(`CHANGELOG.md: released ${version}`);
  }
}
