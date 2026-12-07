import { expect, test } from 'bun:test';

import {
  defaultPrincipalClassForType,
  EXTENSION_TYPES,
  TYPE_CHARACTERISTICS,
} from '../../../plugin/src/domain';
import { IOS_TEMPLATES } from './templates/ios';
import { IOS_HANDLER_TEMPLATES } from './templates/iosHandlers';

test('each handler template defines the type’s default principal class', () => {
  for (const [type, tpl] of Object.entries(IOS_HANDLER_TEMPLATES)) {
    if (isExtensionKit(type)) continue;
    const principal = defaultPrincipalClassForType(type as never);
    expect(tpl.fileName).toBe(`${principal}.swift`);
    expect(tpl.source('group.test')).toContain(`class ${principal}`);
  }
});

function isExtensionKit(type: string): boolean {
  return (
    TYPE_CHARACTERISTICS[type as never]?.productType ===
    'com.apple.product-type.extensionkit-extension'
  );
}

test('ExtensionKit handler templates use an @main entry point, not a principal class', () => {
  const types = Object.keys(IOS_HANDLER_TEMPLATES).filter(isExtensionKit);
  expect(types).toContain('bg-download');
  for (const type of types) {
    expect(defaultPrincipalClassForType(type as never)).toBeUndefined();
    const source = IOS_HANDLER_TEMPLATES[type]!.source('group.test');
    expect(source).toContain('@main');
    expect(source).not.toContain('@objc(');
  }
});

// Xcode 27 / iOS 27 SDK signatures (host Release build failures, Dec 2026).
test('handler templates match current Apple protocol signatures', () => {
  const src = (type: string) =>
    IOS_HANDLER_TEMPLATES[type]!.source('group.test');
  expect(src('authentication-services')).toContain('func beginAuthorization(');
  expect(src('authentication-services')).not.toContain('completeRequest');
  expect(src('location-push')).toContain('_ payload: [String: Any]');
  expect(src('shield-action')).toContain(
    'import Foundation\nimport ManagedSettings\n'
  );
  expect(src('shield-action')).toContain('override func handle(');
  expect(src('bg-download')).toContain(': BADownloaderExtension');
});

test('every code type with a default principal class has a template', () => {
  const missing = EXTENSION_TYPES.filter(
    (type) =>
      TYPE_CHARACTERISTICS[type].requiresCode &&
      defaultPrincipalClassForType(type) &&
      !IOS_TEMPLATES[type] &&
      !IOS_HANDLER_TEMPLATES[type]
  );
  // RN-backed (notification-content, safari) or companion targets written
  // with their parent (intent-ui, wallet-ui).
  expect(missing).toEqual(
    expect.arrayContaining([
      'intent-ui',
      'notification-content',
      'safari',
      'wallet-ui',
    ])
  );
  expect(missing).toHaveLength(4);
});

test('handler templates substitute the App Group', () => {
  expect(IOS_HANDLER_TEMPLATES['call-directory']?.source('group.x')).toContain(
    '"group.x"'
  );
});
