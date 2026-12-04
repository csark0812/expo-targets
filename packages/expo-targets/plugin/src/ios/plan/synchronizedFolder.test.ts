import { describe, expect, test } from 'bun:test';
import * as path from 'node:path';

import { Logger } from '../../logger';
import type { TargetWorkspace } from '../observe/workspace';
import { planSynchronizedFolder } from './synchronizedFolder';
import type { IOSTargetProps, SwiftFilePlan } from './types';

const ROOT = '/tmp/project';
const FOLDER = path.join(ROOT, 'targets/my-widget/ios');

function props(synchronizedFolder: boolean | undefined): IOSTargetProps {
  return {
    type: 'widget',
    name: 'MyWidget',
    directory: 'targets/my-widget',
    configPath: path.join(ROOT, 'targets/my-widget/target.config.json'),
    logger: new Logger(false),
    synchronizedFolder,
  } as IOSTargetProps;
}

function workspace(folderEntries: string[]): TargetWorkspace {
  return {
    type: 'widget',
    targetDirectory: FOLDER,
    folderEntries,
  } as TargetWorkspace;
}

function swift(file: string, sourcePath = path.join(FOLDER, file)) {
  return { file, sourcePath, referencePath: '' } as SwiftFilePlan;
}

function plan({
  enabled = true,
  entries,
  swiftFiles,
  requiresCode = true,
}: {
  enabled?: boolean;
  entries: string[];
  swiftFiles: SwiftFilePlan[];
  requiresCode?: boolean;
}) {
  return planSynchronizedFolder({
    props: props(enabled),
    workspace: workspace(entries),
    swiftFiles,
    bundleResources: [],
    platformProjectRoot: path.join(ROOT, 'ios'),
    requiresCode,
  });
}

describe('planSynchronizedFolder', () => {
  test('is off unless the target opts in and compiles code', () => {
    expect(plan({ enabled: false, entries: [], swiftFiles: [] })).toBe(
      undefined
    );
    expect(plan({ requiresCode: false, entries: [], swiftFiles: [] })).toBe(
      undefined
    );
  });

  test('references the folder relative to ios/', () => {
    expect(plan({ entries: [], swiftFiles: [] })?.referencePath).toBe(
      '../targets/my-widget/ios'
    );
  });
});

describe('planSynchronizedFolder: exceptions', () => {
  test('keeps planned Swift and plain resources, excepts the rest', () => {
    const result = plan({
      entries: [
        '.DS_Store',
        'Assets.xcassets',
        'Info.plist',
        'MyWidget.entitlements',
        'MyWidgetBundle.swift',
        'Tests/WidgetTests.swift',
        'Views/Row.swift',
        'Widget.swift',
        'data.json',
        'pods.rb',
      ],
      swiftFiles: [
        swift('Widget.swift'),
        swift('Views/Row.swift'),
        swift(
          'MyWidgetBundle.swift',
          path.join(ROOT, 'ios/App/ExpoTargetsGenerated/MyWidget/x.swift')
        ),
      ],
    });

    expect(result?.membershipExceptions).toEqual([
      '.DS_Store',
      'Assets.xcassets',
      'Info.plist',
      'MyWidget.entitlements',
      'MyWidgetBundle.swift',
      'Tests/WidgetTests.swift',
      'pods.rb',
    ]);
  });
});
