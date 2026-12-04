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

export interface ShellScriptPhaseSpec {
  name: string;
  script: string;
  /** Already PBX-quoted, e.g. `"$(SRCROOT)/.xcode.env"`. */
  inputPaths?: string[];
  outputPaths?: string[];
  /** Keep the phase last (e.g. after CocoaPods' embed phase). */
  moveToEnd?: boolean;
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
  }
  return existing ? 'updated' : 'added';
}
