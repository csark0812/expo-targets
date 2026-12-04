import fs from 'node:fs';
import path from 'node:path';

/**
 * Write `content` to `filePath` (creating parent dirs) unless the file already
 * holds exactly that content. Prebuild and config evaluation run often;
 * rewriting identical files bumps mtimes, which wakes Metro/TS watchers and
 * makes Xcode recompile. Returns true when the file was written.
 */
export function writeFileIfChanged(
  filePath: string,
  content: string | Buffer
): boolean {
  const next = typeof content === 'string' ? Buffer.from(content) : content;
  try {
    if (fs.readFileSync(filePath).equals(next)) {
      return false;
    }
  } catch {
    // Missing or unreadable: write it.
  }
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, next);
  return true;
}
