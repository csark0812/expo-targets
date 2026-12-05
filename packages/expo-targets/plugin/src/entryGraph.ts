import * as fs from 'node:fs';
import * as path from 'node:path';

/** Always keep these npm names even when the entry does not import them. */
export const CORE_KEEP_PACKAGES = [
  'react',
  'react-native',
  'expo',
  'expo-modules-core',
  'expo-targets',
] as const;

const CORE_SET: ReadonlySet<string> = new Set(CORE_KEEP_PACKAGES);

/**
 * Native packages `expo` loads at runtime from its side-effect entry
 * (`expo/src/Expo.fx.tsx` runs `import 'expo-asset'`). `expo` is core and not
 * followed, so these are seeded as imports: they and their dependencies
 * (`expo-constants`) stay linked. Stripping them crashes every RN extension
 * with "Cannot find native module 'ExpoAsset'".
 */
export const EXPO_RUNTIME_PACKAGES = ['expo-asset'] as const;

/**
 * Metro resolves platform files first, so `./Foo` may exist only as
 * `Foo.ios.tsx`. Scanning every platform variant can only over-keep.
 */
const SOURCE_SUFFIXES = ['', '.ios', '.android', '.native'].flatMap(
  (platform) => ['.ts', '.tsx', '.js', '.jsx'].map((ext) => `${platform}${ext}`)
);

/**
 * Static `from '…'`, side-effect `import '…'`, dynamic `import('…')` and
 * `require('…')` specifiers. Comments are not stripped, so this can only
 * over-keep (never strip a package the entry really imports).
 */
const IMPORT_RE =
  /(?:\bfrom\s+|\bimport\s*\(?\s*|\brequire\s*\(\s*)['"](@?[^'"]+)['"]/g;

function packageRoot(specifier: string): string {
  if (specifier.startsWith('@')) {
    const parts = specifier.split('/');
    return parts.length >= 2 ? `${parts[0]}/${parts[1]}` : specifier;
  }
  return specifier.split('/')[0] ?? specifier;
}

/** Every existing file `./spec` can resolve to, across platform variants. */
function resolveLocal(fromDir: string, spec: string): string[] {
  const base = path.resolve(fromDir, spec);
  const candidates = [
    base,
    ...SOURCE_SUFFIXES.map((suffix) => `${base}${suffix}`),
    ...SOURCE_SUFFIXES.map((suffix) => path.join(base, `index${suffix}`)),
  ];
  return candidates.filter((c) => fs.existsSync(c) && fs.statSync(c).isFile());
}

function collectSpecifiersFromSource(opts: {
  source: string;
  file: string;
  queue: string[];
}): string[] {
  const roots: string[] = [];
  for (const match of opts.source.matchAll(IMPORT_RE)) {
    const spec = match[1];
    if (!spec) continue;
    if (spec.startsWith('.') || spec.startsWith('/')) {
      opts.queue.push(...resolveLocal(path.dirname(opts.file), spec));
      continue;
    }
    roots.push(packageRoot(spec));
  }
  return roots;
}

/** Package roots imported from `entryRel` (and local relative files). */
export function collectImportsFromEntry(
  projectRoot: string,
  entryRel: string
): Set<string> {
  const seen = new Set<string>();
  const visited = new Set<string>();
  const queue: string[] = [path.resolve(projectRoot, entryRel)];

  while (queue.length > 0) {
    const file = queue.pop();
    if (!file || visited.has(file) || !fs.existsSync(file)) {
      continue;
    }
    visited.add(file);
    let source: string;
    try {
      source = fs.readFileSync(file, 'utf8');
    } catch {
      continue;
    }
    for (const root of collectSpecifiersFromSource({
      source,
      file,
      queue,
    })) {
      seen.add(root);
    }
  }

  return seen;
}

/** `node_modules/<name>/package.json` as Node would find it from `fromDir`. */
function findPackageJson(fromDir: string, name: string): string | null {
  let dir = fromDir;
  while (true) {
    const candidate = path.join(dir, 'node_modules', name, 'package.json');
    if (fs.existsSync(candidate)) {
      return candidate;
    }
    const parent = path.dirname(dir);
    if (parent === dir) {
      return null;
    }
    dir = parent;
  }
}

/** Names in `dependencies` + `peerDependencies` of a package.json, or [] if unreadable. */
function readDependencyNames(pkgJson: string): string[] {
  try {
    const pkg = JSON.parse(fs.readFileSync(pkgJson, 'utf8')) as {
      dependencies?: Record<string, string>;
      peerDependencies?: Record<string, string>;
    };
    return Object.keys({ ...pkg.dependencies, ...pkg.peerDependencies });
  } catch {
    return [];
  }
}

/**
 * Expand `roots` with every package reachable through `dependencies` and
 * `peerDependencies`. A JS-only package the entry imports (e.g.
 * `@react-navigation/native-stack`) often needs native peers
 * (`react-native-screens`), which must stay linked in the extension.
 * Core packages are kept but not followed: their native deps were never
 * needed by extensions, and following `expo` would keep nearly everything.
 */
export function withTransitiveDependencies(
  projectRoot: string,
  roots: Iterable<string>
): Set<string> {
  const seen = new Set<string>();
  const queue = [...roots].map((name) => ({ name, fromDir: projectRoot }));
  for (let next = queue.pop(); next; next = queue.pop()) {
    if (seen.has(next.name)) {
      continue;
    }
    seen.add(next.name);
    const pkgJson = CORE_SET.has(next.name)
      ? null
      : findPackageJson(next.fromDir, next.name);
    if (!pkgJson) {
      continue;
    }
    const fromDir = path.dirname(pkgJson);
    for (const dep of readDependencyNames(pkgJson)) {
      queue.push({ name: dep, fromDir });
    }
  }
  return seen;
}

/**
 * Invert: autolinked − (core ∪ usedByEntry⁺ ∪ linkedPackages), where
 * usedByEntry⁺ also holds the dependencies and peers of imported packages
 * and of `EXPO_RUNTIME_PACKAGES`.
 * Empty `autolinked` means "could not resolve" — strip nothing from invert.
 */
export function unusedAutolinkedPackages(opts: {
  projectRoot: string;
  entry: string;
  autolinked: readonly string[];
  linkedPackages?: readonly string[];
}): string[] {
  if (opts.autolinked.length === 0) {
    return [];
  }
  const imported = withTransitiveDependencies(opts.projectRoot, [
    ...collectImportsFromEntry(opts.projectRoot, opts.entry),
    ...EXPO_RUNTIME_PACKAGES,
  ]);
  const keep = new Set<string>([
    ...CORE_KEEP_PACKAGES,
    ...imported,
    ...(opts.linkedPackages ?? []),
  ]);
  return [...new Set(opts.autolinked.filter((pkg) => !keep.has(pkg)))];
}
