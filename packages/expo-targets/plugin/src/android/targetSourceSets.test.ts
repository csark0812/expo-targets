import { describe, expect, test } from 'bun:test';
import { buildSourceSetBlock, upsertSourceSetBlock } from './targetSourceSets';

const GRADLE = `android {
    namespace "com.example"
    sourceSets {
        main {
            java.srcDirs += ['src/extra']
        }
    }
}
`;

describe('target source sets', () => {
  const block = buildSourceSetBlock({
    targetName: 'Weather',
    relativePath: '../../targets/weather/android',
    hasRes: true,
    hasLayouts: true,
  });

  test('block lists java, res and layouts', () => {
    expect(block).toContain(
      "java.srcDirs += ['../../targets/weather/android']"
    );
    expect(block).toContain(
      "res.srcDirs += ['../../targets/weather/android/res', '../../targets/weather/android/layouts']"
    );
  });

  test('omits res when there is none', () => {
    const plain = buildSourceSetBlock({
      targetName: 'Share',
      relativePath: 'x',
      hasRes: false,
      hasLayouts: false,
    });
    expect(plain).not.toContain('res.srcDirs');
  });

  test('appends once and rewrites in place', () => {
    const once = upsertSourceSetBlock(GRADLE, 'Weather', block);
    const twice = upsertSourceSetBlock(once, 'Weather', block);
    expect(twice).toBe(once);
    expect(once.startsWith(GRADLE.trimEnd())).toBe(true);

    const other = buildSourceSetBlock({
      targetName: 'Share',
      relativePath: 'y',
      hasRes: false,
      hasLayouts: false,
    });
    const both = upsertSourceSetBlock(once, 'Share', other);
    const changed = upsertSourceSetBlock(
      both,
      'Weather',
      block.replace('/layouts', '/views')
    );
    expect(changed.match(/@generated begin/g)?.length).toBe(2);
    expect(changed).toContain('/views');
    expect(changed).not.toContain('/layouts');
  });
});
