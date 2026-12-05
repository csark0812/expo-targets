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
    const principal = defaultPrincipalClassForType(type as never);
    expect(tpl.fileName).toBe(`${principal}.swift`);
    expect(tpl.source('group.test')).toContain(`class ${principal}`);
  }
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
