import { describe, expect, test } from 'bun:test';
import * as fs from 'node:fs';
import * as path from 'node:path';

import { findTargetBlock, listTargetBlocks, maskRuby } from './rubyBlocks';

const expoPodfile = fs.readFileSync(
  path.join(__dirname, '../../../../__fixtures__/podfile/expo-sdk.Podfile'),
  'utf-8'
);

describe('maskRuby', () => {
  test('blanks comments and string bodies but keeps offsets', () => {
    const src = "x = 'end' # [fence-end]\ny";
    const masked = maskRuby(src);
    expect(masked).toHaveLength(src.length);
    expect(masked).not.toContain('end');
    expect(masked.endsWith('\ny')).toBe(true);
  });
});

describe('listTargetBlocks', () => {
  test('ignores modifier ifs and fence comments ending in -end', () => {
    const src = `${expoPodfile.replace(
      '  post_install do |installer|',
      '  # [expo-targets-resource-bundle-signing-end]\n  post_install do |installer|'
    )}\ntarget 'Widget' do\n  platform :ios, '17.0'\nend\n`;
    const app = findTargetBlock(src, 'App');
    expect(app).toBeDefined();
    // The host block closes at the real final `end`, before the sibling.
    expect(src.slice(app!.end).trimStart().startsWith("target 'Widget'")).toBe(
      true
    );
    const widget = findTargetBlock(src, 'Widget');
    expect(widget?.depth).toBe(0);
  });

  test('reports nesting depth', () => {
    const src =
      "target 'App' do\n  target 'Share' do\n    inherit! :search_paths\n  end\nend\n";
    const blocks = listTargetBlocks(src);
    expect(blocks.map((b) => [b.name, b.depth])).toEqual([
      ['App', 0],
      ['Share', 1],
    ]);
  });
});
