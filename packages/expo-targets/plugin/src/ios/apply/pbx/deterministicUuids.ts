import { createHash } from 'node:crypto';

/**
 * Run `fn` with the project's `generateUuid` replaced by a deterministic
 * generator: sha1(seed:n) truncated to Xcode's 24 hex chars, skipping ids that
 * are already taken. The `xcode` library otherwise mints random ids for every
 * target, phase, group and build file, so each prebuild rewrote
 * project.pbxproj even when nothing changed.
 */
export function withDeterministicUuids<T>(
  project: unknown,
  seed: string,
  fn: () => T
): T {
  const xcodeProject = project as {
    generateUuid: () => string;
    allUuids: () => string[];
  };
  const original = xcodeProject.generateUuid;
  let counter = 0;
  xcodeProject.generateUuid = function generateUuid() {
    const taken = new Set(xcodeProject.allUuids());
    for (;;) {
      const id = createHash('sha1')
        .update(`expo-targets:${seed}:${counter++}`)
        .digest('hex')
        .slice(0, 24)
        .toUpperCase();
      if (!taken.has(id)) {
        return id;
      }
    }
  };
  try {
    return fn();
  } finally {
    xcodeProject.generateUuid = original;
  }
}
