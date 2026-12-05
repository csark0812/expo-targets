import type { XcodeProject } from '@expo/config-plugins';

/** Quote a string the way Expo writes host shell phases (single-line + \\n). */
function toPbxString(value: string): string {
  return `"${value
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\n/g, '\\n')}"`;
}

function findShellScriptPhase(
  project: XcodeProject,
  targetUuid: string,
  name: string
): { uuid: string; phase: any } | undefined {
  const objects = (project as any).hash.project.objects;
  const target = objects.PBXNativeTarget[targetUuid];
  const section = objects.PBXShellScriptBuildPhase;
  if (!(target?.buildPhases && section)) {
    return;
  }
  const quoted = `"${name}"`;
  for (const ref of target.buildPhases) {
    const phase = section[ref.value];
    if (phase && (phase.name === name || phase.name === quoted)) {
      return { uuid: ref.value, phase };
    }
  }
}

function moveToEnd(
  project: XcodeProject,
  targetUuid: string,
  phaseUuid: string
): void {
  const target = (project as any).hash.project.objects.PBXNativeTarget[
    targetUuid
  ];
  const phases = target?.buildPhases as { value: string }[] | undefined;
  const idx = phases?.findIndex((p) => p.value === phaseUuid) ?? -1;
  if (!phases || idx < 0 || idx === phases.length - 1) {
    return;
  }
  const [phase] = phases.splice(idx, 1);
  phases.push(phase!);
}

function phaseIsa(objects: any, uuid: string): string | undefined {
  for (const [isa, section] of Object.entries(objects)) {
    if (isa.endsWith('BuildPhase') && (section as any)?.[uuid]) {
      return isa;
    }
  }
}

/** Move a phase to just before the first phase matching `isAnchor`, if any. */
function moveBefore(
  phases: { value: string }[],
  phaseUuid: string,
  isAnchor: (uuid: string) => boolean
): void {
  const idx = phases.findIndex((p) => p.value === phaseUuid);
  if (idx < 0) {
    return;
  }
  const [phase] = phases.splice(idx, 1);
  const anchor = phases.findIndex((p) => isAnchor(p.value));
  phases.splice(anchor < 0 ? phases.length : anchor, 0, phase!);
}

export interface ShellScriptPhaseSpec {
  name: string;
  script: string;
  /** Already PBX-quoted, e.g. `"$(SRCROOT)/.xcode.env"`. */
  inputPaths?: string[];
  outputPaths?: string[];
  /** Keep the phase last (e.g. after CocoaPods' embed phase). */
  moveToEnd?: boolean;
  /**
   * Keep the phase ahead of the target's first phase of this isa, e.g.
   * `PBXResourcesBuildPhase` when the script writes a file that phase copies.
   */
  beforePhaseIsa?: string;
}

/**
 * Idempotently add or update a named shell-script build phase on a target.
 * Fields are written by hand after creation so quoting matches Expo's own
 * phases (the `xcode` library would otherwise quote differently each time).
 * Returns whether the phase was created.
 */
export function ensureShellScriptPhase(
  project: XcodeProject,
  targetUuid: string,
  spec: ShellScriptPhaseSpec
): 'added' | 'updated' {
  const existing = findShellScriptPhase(project, targetUuid, spec.name);
  let phaseUuid = existing?.uuid;
  let phase = existing?.phase;
  if (!phase) {
    const added = (project as any).addBuildPhase(
      [],
      'PBXShellScriptBuildPhase',
      spec.name,
      targetUuid,
      {
        shellPath: '/bin/sh',
        shellScript: ':',
        inputPaths: [],
        outputPaths: [],
      }
    );
    phase = added.buildPhase;
    phaseUuid =
      added.uuid ?? findShellScriptPhase(project, targetUuid, spec.name)?.uuid;
  }

  phase.name = `"${spec.name}"`;
  phase.shellPath = '/bin/sh';
  phase.shellScript = toPbxString(spec.script);
  phase.alwaysOutOfDate = 1;
  phase.inputPaths = spec.inputPaths ?? [];
  phase.outputPaths = spec.outputPaths ?? [];
  phase.runOnlyForDeploymentPostprocessing = 0;

  if (spec.moveToEnd && phaseUuid) {
    moveToEnd(project, targetUuid, phaseUuid);
  } else if (spec.beforePhaseIsa && phaseUuid) {
    const objects = (project as any).hash.project.objects;
    const isa = spec.beforePhaseIsa;
    moveBefore(
      objects.PBXNativeTarget[targetUuid]?.buildPhases ?? [],
      phaseUuid,
      (uuid) => phaseIsa(objects, uuid) === isa
    );
  }
  return existing ? 'updated' : 'added';
}
