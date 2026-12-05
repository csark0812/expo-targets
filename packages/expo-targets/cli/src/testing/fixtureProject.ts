import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

const roots: string[] = [];

/**
 * Write a throwaway Expo project. Adds a minimal package.json (which
 * `@expo/config` requires, as every real project has one) unless given.
 */
export function makeFixtureProject(
  files: Record<string, string>,
  prefix = 'expo-targets-'
): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  roots.push(root);
  const all = {
    'package.json': JSON.stringify({ name: 'fixture', version: '1.0.0' }),
    ...files,
  };
  for (const [rel, content] of Object.entries(all)) {
    const full = path.join(root, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content);
  }
  return root;
}

/** Remove every fixture made so far (call from `afterEach`). */
export function cleanupFixtureProjects(): void {
  for (const root of roots.splice(0)) {
    fs.rmSync(root, { recursive: true, force: true });
  }
}
