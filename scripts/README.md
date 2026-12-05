# Scripts

**Source of truth for** repo-root maintenance scripts under `scripts/`.

<!-- doc-meta: owner=eng | last-reviewed=2026-12-05 -->

| Script | Purpose |
| --- | --- |
| `scaffold-examples.ts` | Scaffold helper for example hosts |
| `generated/*` | Gitignored scratch output of `scaffold-examples.ts` |
| `write-example-readme-stubs.ts` | Regenerate thin per-host `examples/*/README.md` stubs from REQUIRED_V2 |
| `gen-frameworks-table.ts` | Regenerates the frameworks table in `docs/configuration.md` from the plugin ledger (`--check` fails on drift) |
| `release-version.sh` | CI: computes and applies the publish version bump |
| `release-changelog.ts` | CI (from `release-version.sh`): moves `## [Unreleased]` in CHANGELOG.md under the new version, or files the merged PR title |
| `docs-guard.test.ts` | Fails if `docs/api.md` / `docs/widgets.md` teach fake `target.set` / `widget.set` |

Biome budgets are relaxed for `scripts/**` (see [CONTRIBUTING.md](../CONTRIBUTING.md)).
