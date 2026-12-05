import path from 'node:path';

import type { TargetWorkspace } from '../observe/workspace';
import type { IOSTargetProps, LocalePlan, ProjectPaths } from './types';

/** BCP 47-ish tag Xcode accepts as an .lproj name (en, pt-BR, zh-Hans). */
const LANGUAGE = /^[A-Za-z]{2,3}([_-][A-Za-z0-9]{2,8})*$/;

/** Plan `<lang>.lproj/InfoPlist.strings` files for `ios.locales`. */
export function planLocales({
  props,
  workspace,
  paths,
}: {
  props: IOSTargetProps;
  workspace: TargetWorkspace;
  paths: ProjectPaths;
}): LocalePlan[] {
  return Object.entries(props.locales ?? {})
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([language, value]) => {
      if (!LANGUAGE.test(language)) {
        throw new Error(
          `${props.name}: ios.locales key "${language}" is not a language code (e.g. "ja", "pt-BR")`
        );
      }
      const stringsPath = path.join(
        workspace.targetBuildPath,
        `${language}.lproj`,
        'InfoPlist.strings'
      );
      return {
        language,
        file: `${language}.lproj/InfoPlist.strings`,
        stringsPath,
        referencePath: path.relative(paths.platformProjectRoot, stringsPath),
        source:
          typeof value === 'string'
            ? {
                jsonPath: path.resolve(
                  paths.projectRoot,
                  props.directory,
                  value
                ),
              }
            : { values: value },
      };
    });
}
