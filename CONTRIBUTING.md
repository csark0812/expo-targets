# Contributing

**Source of truth for** human contributors (install, CI, Biome, release).

<!-- doc-meta: owner=eng | last-reviewed=2026-12-05 -->

Agents: start with [AGENTS.md](./AGENTS.md), then this file for install / CI / release detail.

## Prerequisites

- **Bun** (workspace package manager)
- **Node ≥ 22** (publish / OIDC tooling)
- **macOS + Xcode** only when you run example hosts / agent-device
- **agent-device 0.21.46-et.1** — pinned to the reviewed public fork release asset while three upstream capability PRs are pending (screen lock and watchOS simulators now ship upstream). See [examples/.agent-device/AUTH.md](./examples/.agent-device/AUTH.md) for operator-only APNs and FCM credentials.

The root `package.json` `"version"` field is vestigial (private workspace). The published version lives on `packages/expo-targets`.

## Install → build

```bash
bun install
bun run build
```

## CI gate (must stay green)

Matches [`.github/workflows/test.yml`](./.github/workflows/test.yml):

| Check | Command |
| --- | --- |
| Lint | `bunx biome ci . --error-on-warnings` |
| Types | `bun run typecheck` |
| Unit (L1/L2) | `bun run test:unit` |
| Integration (L3) | `bun run test:integration` |
| Build | `bun run build` |
| Secrets | gitleaks (CI action) |

agent-device operator matrix is **not** CI-gated — see [examples/.agent-device/PR_PROOF.md](./examples/.agent-device/PR_PROOF.md).

## Biome budgets

Enforced via Biome (see `biome.json`):

| Rule | Budget |
| --- | --- |
| `noExcessiveCognitiveComplexity` | 10 |
| lines per function | 40 |
| max params | 3 |
| nested callbacks | 3 |

Exemptions: `examples/.agent-device/**`, `scripts/**` (and any paths Biome already ignores). Prefer extracting helpers over raising budgets.

## Test taxonomy

| Level | Where | CI? |
| --- | --- | --- |
| L1/L2 unit | Colocated `*.test.ts` under packages | Yes (`test:unit`) |
| L3 integration | `*.integration.test.ts` (pbx pipeline, Linux) | Yes (`test:integration`) |
| agent-device | `examples/.agent-device/` journeys | Operator-only |

## Generated / sealed trees

- Do **not** commit generated `ios/` or `android/` from example prebuilds.
- Never edit `ios/*/ExpoTargetsGenerated/` — sealed CNG output (gitignored). Deepen under `targets/*/ios/`.

## Docs

Canonical files: [`.skeleton/registry.md`](./.skeleton/registry.md). After doc edits:

```bash
bun run audit:self
bun run validate:changed
```

## Pull requests

- Prefer focused PRs. Docs truth and fences can ship together when they are one refresh.
- Labels **`major`** / **`minor`** on the PR drive publish semver on merge to `main` (else **patch**). See Release below.

## Release

Publishing is [`.github/workflows/publish.yml`](./.github/workflows/publish.yml):

- Triggers on **merged PR to `main`** or **`workflow_dispatch`** (optional explicit version / bump type).
- Uses npm **trusted publishers** + OIDC (`id-token: write`) — no long-lived npm token for publish.
- **Publishes:** `expo-targets` (includes `npx expo-targets add|doctor|generate|sync|…`).
- **Does not publish separately:** `@expo-targets/cli` workspace package (dev mirror).
- Semver from PR labels: `major` → major, `minor` → minor, else patch. Manual dispatch can set version or bump type.
- Bumps package version, moves `## [Unreleased]` in `CHANGELOG.md` under the new version (or adds the PR title when it is empty), tags `v*`, builds, then `npm publish`. Write user-facing notes under `## [Unreleased]` in your PR.
- **Legacy `create-expo-target`:** removed from the monorepo. Publish a one-shot redirect tarball from a throwaway folder when you need it (`npx create-expo-target` → print “use `npx expo-targets add`” + exit 1). Do not keep that package in-repo.

## Related

- [AGENTS.md](./AGENTS.md)
- [docs/deprecations.md](./docs/deprecations.md) — no orphan ExtensionTypes
- [packages/expo-targets/plugin/README.md](./packages/expo-targets/plugin/README.md) — Adding an ExtensionType
