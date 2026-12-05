import type { XcodeProject } from '@expo/config-plugins';

/**
 * PBXFileReference creation for files referenced in place (outside `ios/`).
 */

const FILE_TYPES_BY_EXTENSION: Record<string, string> = {
  '.xcassets': 'folder.assetcatalog',
  '.swift': 'sourcecode.swift',
  '.h': 'sourcecode.c.h',
  '.m': 'sourcecode.c.objc',
  '.js': 'sourcecode.javascript',
  '.json': 'text.json',
  '.html': 'text.html',
  '.css': 'text.css',
  '.png': 'image.png',
  '.strings': 'text.plist.strings',
  '.xcstrings': 'text.json.xcstrings',
};

function fileTypeFor(fileName: string, fallback?: string): string {
  const extension = Object.keys(FILE_TYPES_BY_EXTENSION).find((suffix) =>
    fileName.endsWith(suffix)
  );
  return extension
    ? FILE_TYPES_BY_EXTENSION[extension]
    : fallback || 'sourcecode.swift';
}

/**
 * Add file reference to group, pointing to external path.
 * Returns the file reference UUID.
 *
 * Reuses the reference a previous run left in the group: creating a second one
 * would give the file two PBXBuildFile entries in the same build phase.
 */
export function addExternalFileReference({
  project,
  groupUuid,
  filePath,
  fileName,
  fileType,
}: {
  project: XcodeProject;
  groupUuid: string;
  filePath: string;
  fileName: string;
  fileType?: string;
}): string {
  const xcodeProject = project as any;
  const fileReferences = xcodeProject.hash.project.objects.PBXFileReference;
  const group = xcodeProject.hash.project.objects.PBXGroup[groupUuid];

  if (!group.children) {
    group.children = [];
  }

  const existingChild = group.children.find(
    (child: any) =>
      child.comment === fileName && fileReferences[child.value] !== undefined
  );

  const fileRefUuid = existingChild?.value ?? xcodeProject.generateUuid();

  fileReferences[fileRefUuid] = {
    isa: 'PBXFileReference',
    lastKnownFileType: fileTypeFor(fileName, fileType),
    name: `"${fileName}"`,
    path: `"${filePath}"`,
    sourceTree: '"<group>"',
  };
  fileReferences[`${fileRefUuid}_comment`] = fileName;

  if (!existingChild) {
    group.children.push({ value: fileRefUuid, comment: fileName });
  }

  return fileRefUuid;
}
