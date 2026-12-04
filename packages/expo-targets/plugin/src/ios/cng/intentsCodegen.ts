import type {
  FocusFilterConfig,
  IntentConfig,
  IntentParameterConfig,
  IntentShortcutConfig,
} from '../../config';

/**
 * Swift codegen for config-declared App Intents (top-level `intents` on
 * `type: "app-intent"` targets). Each intent becomes an `AppIntent` struct in
 * the main app whose `perform()` hands its parameters to
 * `ExpoTargetsAppIntentDispatcher` (ExpoTargetsStorage pod), which awaits the
 * JS handler registered with `useAppIntent` / `AppIntents.setHandler`.
 */

const SWIFT_IDENT = /^[A-Za-z_][A-Za-z0-9_]*$/;
const SWIFT_KEYWORDS = new Set([
  'associatedtype',
  'class',
  'deinit',
  'enum',
  'extension',
  'func',
  'import',
  'init',
  'inout',
  'internal',
  'let',
  'operator',
  'private',
  'protocol',
  'public',
  'static',
  'struct',
  'subscript',
  'typealias',
  'var',
  'break',
  'case',
  'continue',
  'default',
  'defer',
  'do',
  'else',
  'fallthrough',
  'for',
  'guard',
  'if',
  'in',
  'repeat',
  'return',
  'switch',
  'where',
  'while',
  'as',
  'catch',
  'false',
  'is',
  'nil',
  'rethrows',
  'super',
  'self',
  'Self',
  'throw',
  'throws',
  'true',
  'try',
  'title',
  'description',
  'perform',
]);

export const MAX_APP_SHORTCUTS = 10;
export const DEFAULT_INTENT_TIMEOUT_MS = 10_000;

function swiftString(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n');
}

function enumTypeName(intent: IntentConfig, param: IntentParameterConfig) {
  return `${intent.name}${param.name[0].toUpperCase()}${param.name.slice(1)}Option`;
}

export function resolvePerform(intent: IntentConfig): {
  kind: 'js' | 'open' | 'swift';
  hook?: string;
} {
  const p = intent.perform ?? 'js';
  if (typeof p === 'object') return { kind: 'swift', hook: p.swift };
  return { kind: p };
}

/**
 * User Swift files (perform hooks and snippet views) that compile into the
 * host app only. They can use host-only types such as `ExpoTargetsRunIntent`,
 * so the App Intents extension must not compile them.
 */
export function mainAppSwiftFiles(intents: IntentConfig[] = []): string[] {
  const names = new Set<string>();
  for (const intent of intents) {
    const hook = resolvePerform(intent).hook;
    if (hook) names.add(`${hook}.swift`);
    if (intent.snippet) names.add(`${intent.snippet}.swift`);
  }
  return [...names];
}

const PARAM_TYPES = new Set([
  'string',
  'int',
  'double',
  'bool',
  'date',
  'url',
  'enum',
  'entity',
]);
// biome-ignore lint/suspicious/noTemplateCurlyInString: the phrase token users write
const APP_NAME_TOKEN = '${applicationName}';

function validatePerform(intent: IntentConfig, where: string): string[] {
  const perform = intent.perform ?? 'js';
  const ok =
    typeof perform === 'object'
      ? Boolean(perform.swift) && SWIFT_IDENT.test(perform.swift)
      : perform === 'js' || perform === 'open';
  return ok
    ? []
    : [`${where}: perform must be "js", "open" or { swift: "<Identifier>" }.`];
}

function validateEnum(p: IntentParameterConfig, pw: string): string[] {
  const errors: string[] = [];
  const options = p.options ?? [];
  if (options.length === 0) errors.push(`${pw}: enum needs options.`);
  const values = new Set<string>();
  for (const o of options) {
    if (values.has(o.value))
      errors.push(`${pw}: duplicate option "${o.value}".`);
    values.add(o.value);
  }
  if (p.default !== undefined && !values.has(String(p.default))) {
    errors.push(`${pw}: default must be one of the option values.`);
  }
  return errors;
}

function defaultMatchesType(p: IntentParameterConfig): boolean {
  const t = typeof p.default;
  switch (p.type) {
    case 'string':
      return t === 'string';
    case 'bool':
      return t === 'boolean';
    case 'int':
      return Number.isInteger(p.default);
    case 'double':
      return t === 'number';
    default:
      return false;
  }
}

function validateEntityParam(
  p: IntentParameterConfig,
  pw: string,
  entities: Set<string>
): string[] {
  if (!(p.entity && entities.has(p.entity))) {
    return [`${pw}: entity must name one of this target's entities.`];
  }
  return p.default === undefined
    ? []
    : [`${pw}: entities cannot have a default.`];
}

function validateParameter(
  p: IntentParameterConfig,
  where: string,
  entities: Set<string>
): string[] {
  const pw = `${where} parameter "${p.name}"`;
  const errors: string[] = [];
  if (!SWIFT_IDENT.test(p.name) || SWIFT_KEYWORDS.has(p.name)) {
    errors.push(`${pw}: name must be a Swift identifier and not a keyword.`);
  }
  if (!PARAM_TYPES.has(p.type)) {
    errors.push(`${pw}: unknown type "${p.type}".`);
  } else if (p.type === 'enum') {
    errors.push(...validateEnum(p, pw));
  } else if (p.type === 'entity') {
    errors.push(...validateEntityParam(p, pw, entities));
  } else if (p.default !== undefined && !defaultMatchesType(p)) {
    errors.push(`${pw}: default does not fit type ${p.type}.`);
  }
  return errors;
}

function validatePhrase(
  intent: IntentConfig,
  phrase: string,
  where: string
): string[] {
  const errors: string[] = [];
  const pw = `${where}: phrase "${phrase}"`;
  if (!phrase.includes(APP_NAME_TOKEN)) {
    errors.push(`${pw} must include ${APP_NAME_TOKEN}.`);
  }
  const used = [...phrase.matchAll(/\$\{(\w+)\}/g)]
    .map((m) => m[1])
    .filter((n) => n !== 'applicationName');
  if (used.length > 1) errors.push(`${pw} may use at most one parameter.`);
  for (const n of used) {
    const p = (intent.parameters ?? []).find((x) => x.name === n);
    if (!p) errors.push(`${pw} names unknown parameter "${n}".`);
    else if (p.type !== 'enum' && p.type !== 'entity') {
      errors.push(`${pw} can only use enum or entity parameters.`);
    }
  }
  return errors;
}

function validateParameters(
  intent: IntentConfig,
  where: string,
  entities: Set<string>
): string[] {
  const errors: string[] = [];
  const seen = new Set<string>();
  for (const p of intent.parameters ?? []) {
    if (seen.has(p.name)) {
      errors.push(`${where}: duplicate parameter "${p.name}".`);
    }
    seen.add(p.name);
    errors.push(...validateParameter(p, where, entities));
  }
  return errors;
}

function validateShortcuts(intent: IntentConfig, where: string): string[] {
  const errors: string[] = [];
  for (const s of intent.shortcuts ?? []) {
    if (!s.phrases?.length) errors.push(`${where}: a shortcut has no phrases.`);
    for (const phrase of s.phrases ?? []) {
      errors.push(...validatePhrase(intent, phrase, where));
    }
  }
  return errors;
}

function validateIntent(
  intent: IntentConfig,
  context: string,
  entities: Set<string>
): string[] {
  const where = `${context} intent "${intent.name}"`;
  const errors: string[] = [];
  if (!(intent.name && SWIFT_IDENT.test(intent.name))) {
    errors.push(`${where}: name must be a Swift identifier.`);
  }
  if (!intent.title) errors.push(`${where}: title is required.`);
  if (intent.snippet !== undefined && !SWIFT_IDENT.test(intent.snippet)) {
    errors.push(`${where}: snippet must be a Swift view type name.`);
  }
  errors.push(...validatePerform(intent, where));
  errors.push(...validateParameters(intent, where, entities));
  errors.push(...validateShortcuts(intent, where));
  return errors;
}

/** Throws with every problem found, so one prebuild shows them all. */
export function validateIntents(
  intents: IntentConfig[],
  context: string,
  options: { legacyShortcutCount?: number; entityNames?: string[] } = {}
): void {
  const legacyShortcutCount = options.legacyShortcutCount ?? 0;
  const entities = new Set(options.entityNames ?? []);
  const errors: string[] = [];
  const names = new Set<string>();
  for (const intent of intents) {
    if (names.has(intent.name)) {
      errors.push(`${context}: duplicate intent "${intent.name}".`);
    }
    names.add(intent.name);
    errors.push(...validateIntent(intent, context, entities));
  }
  const shortcutCount =
    legacyShortcutCount +
    intents.reduce((n, i) => n + (i.shortcuts?.length ?? 0), 0);
  if (shortcutCount > MAX_APP_SHORTCUTS) {
    errors.push(
      `${context}: ${shortcutCount} App Shortcuts declared; Apple allows at most ${MAX_APP_SHORTCUTS}.`
    );
  }
  if (errors.length > 0) {
    throw new Error(
      `[expo-targets] Invalid intents:\n  - ${errors.join('\n  - ')}`
    );
  }
}

function swiftValueType(intent: IntentConfig, p: IntentParameterConfig) {
  switch (p.type) {
    case 'string':
      return 'String';
    case 'int':
      return 'Int';
    case 'double':
      return 'Double';
    case 'bool':
      return 'Bool';
    case 'date':
      return 'Date';
    case 'url':
      return 'URL';
    case 'enum':
      return enumTypeName(intent, p);
    case 'entity':
      return p.entity ?? 'String';
  }
}

function swiftDefault(p: IntentParameterConfig) {
  if (p.default === undefined) return null;
  if (p.type === 'enum') {
    const idx = (p.options ?? []).findIndex((o) => o.value === p.default);
    return `.option${idx}`;
  }
  if (p.type === 'string') return `"${swiftString(String(p.default))}"`;
  if (p.type === 'double') {
    const s = String(p.default);
    return /[.eE]/.test(s) ? s : `${s}.0`;
  }
  return String(p.default);
}

function generateEnumSwift(intent: IntentConfig, p: IntentParameterConfig) {
  const name = enumTypeName(intent, p);
  const options = p.options ?? [];
  const cases = options
    .map((o, i) => `  case option${i} = "${swiftString(o.value)}"`)
    .join('\n');
  const reps = options
    .map((o, i) => `    .option${i}: "${swiftString(o.title)}"`)
    .join(',\n');
  return `enum ${name}: String, AppEnum {
${cases}

  static let typeDisplayRepresentation: TypeDisplayRepresentation = "${swiftString(p.title ?? p.name)}"
  static let caseDisplayRepresentations: [${name}: DisplayRepresentation] = [
${reps}
  ]
}
`;
}

function generateParameterSwift(
  intent: IntentConfig,
  p: IntentParameterConfig
) {
  const type = swiftValueType(intent, p);
  const args = [`title: "${swiftString(p.title ?? p.name)}"`];
  if (p.description) {
    args.push(`description: "${swiftString(p.description)}"`);
  }
  const def = swiftDefault(p);
  if (def !== null) args.push(`default: ${def}`);
  const optional = p.optional && def === null ? '?' : '';
  return `  @Parameter(${args.join(', ')})
  var ${p.name}: ${type}${optional}`;
}

function paramToJsonSwift(p: IntentParameterConfig, value: string) {
  switch (p.type) {
    case 'date':
      return `ExpoTargetsAppIntentDispatcher.isoString(${value})`;
    case 'url':
      return `${value}.absoluteString`;
    case 'enum':
      return `${value}.rawValue`;
    case 'entity':
      return `${value}.jsonValue`;
    default:
      return value;
  }
}

function generateParamsDictSwift(intent: IntentConfig) {
  const lines = ['    var params: [String: Any] = [:]'];
  for (const p of intent.parameters ?? []) {
    const optional = p.optional && p.default === undefined;
    if (optional) {
      lines.push(
        `    if let value = ${p.name} { params["${p.name}"] = ${paramToJsonSwift(p, 'value')} }`
      );
    } else {
      lines.push(`    params["${p.name}"] = ${paramToJsonSwift(p, p.name)}`);
    }
  }
  return lines.join('\n');
}

type IntentModes = { background: boolean; openApp: boolean };

function intentModes(intent: IntentConfig): IntentModes {
  const kind = resolvePerform(intent).kind;
  const background = kind === 'js' && intent.background !== false;
  return {
    background,
    openApp: kind === 'open' || (kind === 'js' && !background),
  };
}

function resultLines(intent: IntentConfig, dialogExpr: string, value: string) {
  const fallback = swiftString(intent.dialog ?? 'Done');
  const view = intent.snippet
    ? `, view: ${intent.snippet}(params: params, value: resultValue)`
    : '';
  return `    let text = ${dialogExpr} ?? ExpoTargetsAppIntentDispatcher.render("${fallback}", params)
    let spoken: IntentDialog = "\\(text)"
    let resultValue: String = ${value}
    return .result(value: resultValue, dialog: spoken${view})`;
}

function swiftHookBody(intent: IntentConfig, hook: string): string {
  return `${generateParamsDictSwift(intent)}
    let dialog = try await ${hook}.perform(params)
${resultLines(intent, 'dialog', '""')}`;
}

// iOS 26: start in the background; when JS is not running, continue in the
// foreground so the app (and its JS handler) starts.
const FOREGROUND_HOOK = `
    var foreground: (() async throws -> Void)? = nil
#if compiler(>=6.2)
    if #available(iOS 26.0, *) {
      foreground = { try await self.continueInForeground(nil, alwaysConfirm: false) }
    }
#endif`;
const NO_FOREGROUND_HOOK = `
    let foreground: (() async throws -> Void)? = nil`;

function jsBody(intent: IntentConfig, modes: IntentModes): string {
  const timeout = intent.timeoutMs ?? DEFAULT_INTENT_TIMEOUT_MS;
  const hook = modes.background ? FOREGROUND_HOOK : NO_FOREGROUND_HOOK;
  return `${generateParamsDictSwift(intent)}${hook}
    let reply = try await ExpoTargetsAppIntentDispatcher.shared.perform(
      name: "${intent.name}",
      params: params,
      timeoutMs: ${timeout},
      waitForLaunch: ${modes.openApp},
      continueInForeground: foreground
    )
${resultLines(intent, 'reply.dialog', 'reply.value ?? ""')}`;
}

const SUPPORTED_MODES = `
#if compiler(>=6.2)
  @available(iOS 26.0, *)
  static var supportedModes: IntentModes { [.background, .foreground(.dynamic)] }
#endif
`;

export function generateIntentSwift(intent: IntentConfig): string {
  const perform = resolvePerform(intent);
  const modes = intentModes(intent);
  const parameters = intent.parameters ?? [];
  const enums = parameters
    .filter((p) => p.type === 'enum')
    .map((p) => generateEnumSwift(intent, p))
    .join('\n');
  const params = parameters
    .map((p) => generateParameterSwift(intent, p))
    .join('\n\n');
  const body = perform.hook
    ? swiftHookBody(intent, perform.hook)
    : jsBody(intent, modes);
  const description = swiftString(intent.description ?? intent.title);

  return `import AppIntents
import Foundation
internal import ExpoTargetsStorage

// @generated by expo-targets — DO NOT EDIT (ExpoTargetsGenerated)
${enums ? `\n${enums}` : ''}
struct ${intent.name}: AppIntent {
  static let title: LocalizedStringResource = "${swiftString(intent.title)}"
  static let description = IntentDescription("${description}")
  static let openAppWhenRun: Bool = ${modes.openApp}
${modes.background ? SUPPORTED_MODES : ''}
${params ? `${params}\n\n` : ''}  init() {}

  @MainActor
  func perform() async throws -> some IntentResult & ReturnsValue<String> & ProvidesDialog${intent.snippet ? ' & ShowsSnippetView' : ''} {
${body}
  }
}
`;
}

/** `${applicationName}` and `${param}` → App Shortcuts phrase interpolation. */
export function templatePhrase(phrase: string): string {
  return phrase
    .replace(/\$\{applicationName\}/g, '\\(.applicationName)')
    .replace(/\$\{(\w+)\}/g, (_m, name: string) => `\\(\\.$${name})`);
}

export interface ShortcutEntry {
  intent: string;
  /** Already in Swift phrase syntax. */
  phrases: string[];
  shortTitle: string;
  systemImageName?: string;
}

export function shortcutEntriesForIntents(
  intents: IntentConfig[]
): ShortcutEntry[] {
  const out: ShortcutEntry[] = [];
  for (const intent of intents) {
    for (const s of intent.shortcuts ?? ([] as IntentShortcutConfig[])) {
      out.push({
        intent: intent.name,
        phrases: s.phrases.map(templatePhrase),
        shortTitle: s.shortTitle ?? intent.title,
        systemImageName: s.symbol,
      });
    }
  }
  return out;
}

/** Stub for a `snippet` view (user-owned; scaffolded once). */
export function generateSnippetViewStub(viewName: string): string {
  return `import SwiftUI

/// User-owned snippet for an App Intent result. Prebuild never overwrites this
/// file. Buttons can run other config intents:
/// \`Button(intent: ExpoTargetsRunIntent("Name", params: [:])) { ... }\` (iOS 17+).
struct ${viewName}: View {
  let params: [String: Any]
  let value: String

  var body: some View {
    Text(value)
      .padding()
  }
}
`;
}

/** Stub for a `perform: { swift }` hook (user-owned; scaffolded once). */
export function generateIntentSwiftHookStub(
  hookName: string,
  intent: IntentConfig
): string {
  return `import Foundation

/// User-owned perform hook for the "${swiftString(intent.title)}" intent.
/// Prebuild never overwrites this file. Return a dialog, or nil for the
/// config's \`dialog\`.
enum ${hookName} {
  static func perform(_ params: [String: Any]) async throws -> String? {
    return nil
  }
}
`;
}

/** Shared intent name widgets, controls and Live Activities use to run a config intent. */
export const FOCUS_FILTER_TYPE = 'ExpoTargetsFocusFilter';

function focusFilterIntent(filter: FocusFilterConfig): IntentConfig {
  return {
    name: FOCUS_FILTER_TYPE,
    title: filter.title,
    description: filter.description,
    parameters: filter.parameters,
  };
}

/** Throws with every problem found in the `focusFilter` config. */
export function validateFocusFilter(
  filter: FocusFilterConfig,
  context: string,
  entityNames: string[] = []
): void {
  const where = `${context} focusFilter`;
  const errors: string[] = [];
  if (!filter.title) errors.push(`${where}: title is required.`);
  const intent = focusFilterIntent(filter);
  errors.push(...validateParameters(intent, where, new Set(entityNames)));
  for (const p of filter.parameters ?? []) {
    if (p.default === undefined && !p.optional) {
      errors.push(
        `${where} parameter "${p.name}": needs a default or optional: true.`
      );
    }
  }
  if (errors.length > 0) {
    throw new Error(
      `[expo-targets] Invalid focusFilter:\n  - ${errors.join('\n  - ')}`
    );
  }
}

/** `SetFocusFilterIntent` that saves its values for JS (`useFocusFilter`). */
export function generateFocusFilterSwift(filter: FocusFilterConfig): string {
  const intent = focusFilterIntent(filter);
  const parameters = intent.parameters ?? [];
  const enums = parameters
    .filter((p) => p.type === 'enum')
    .map((p) => generateEnumSwift(intent, p))
    .join('\n');
  const params = parameters
    .map((p) => generateParameterSwift(intent, p))
    .join('\n\n');
  const description = swiftString(filter.description ?? filter.title);
  return `import AppIntents
import Foundation
internal import ExpoTargetsStorage

// @generated by expo-targets — DO NOT EDIT (ExpoTargetsGenerated)
${enums ? `\n${enums}` : ''}
struct ${FOCUS_FILTER_TYPE}: SetFocusFilterIntent {
  static let title: LocalizedStringResource = "${swiftString(filter.title)}"
  static let description = IntentDescription("${description}")

${params ? `${params}\n\n` : ''}  var displayRepresentation: DisplayRepresentation {
    DisplayRepresentation(title: Self.title)
  }

  init() {}

  func perform() async throws -> some IntentResult {
${generateParamsDictSwift(intent)}
    ExpoTargetsFocusFilterStore.apply(params)
    return .result()
  }
}
`;
}

export const RUN_INTENT_TYPE = 'ExpoTargetsRunIntent';
export const RUN_INTENT_HANDLER = 'ExpoTargetsRunIntentHandler';

/**
 * `ExpoTargetsRunIntent` (MAIN + every widget extension). A `LiveActivityIntent`
 * so the system performs it in the app process, where the dispatcher and the
 * JS handler live, even when a widget, control or Live Activity button fires it.
 */
export function generateRunIntentSwift(): string {
  return `import AppIntents
import Foundation

// @generated by expo-targets — DO NOT EDIT (ExpoTargetsGenerated)
/// Runs a config-declared intent from a widget, control or Live Activity:
/// \`Button(intent: ${RUN_INTENT_TYPE}("LogMood", params: ["mood": "great"]))\`.
@available(iOS 17.0, *)
struct ${RUN_INTENT_TYPE}: LiveActivityIntent {
  static let title: LocalizedStringResource = "Run App Intent"
  static let isDiscoverable: Bool = false

  @Parameter(title: "Intent")
  var name: String

  @Parameter(title: "Parameters")
  var paramsJson: String

  init() {}

  init(_ name: String, params: [String: Any] = [:]) {
    self.name = name
    self.paramsJson = Self.encode(params)
  }

  static func encode(_ params: [String: Any]) -> String {
    guard JSONSerialization.isValidJSONObject(params),
      let data = try? JSONSerialization.data(withJSONObject: params, options: [.sortedKeys]),
      let text = String(data: data, encoding: .utf8)
    else { return "{}" }
    return text
  }

  func perform() async throws -> some IntentResult {
    try await ${RUN_INTENT_HANDLER}.run(name: name, paramsJson: paramsJson)
    return .result()
  }
}
`;
}

function runCase(intent: IntentConfig): string {
  const perform = resolvePerform(intent);
  if (perform.hook) {
    return `    case "${intent.name}":
      _ = try await ${perform.hook}.perform(params)`;
  }
  const timeout = intent.timeoutMs ?? DEFAULT_INTENT_TIMEOUT_MS;
  return `    case "${intent.name}":
      _ = try await dispatcher.perform(
        name: name, params: params, timeoutMs: ${timeout},
        waitForLaunch: false, continueInForeground: nil
      )`;
}

/** App-side handler (MAIN only): dispatch, then reload widgets and controls. */
export function generateRunIntentHandlerSwift(intents: IntentConfig[]): string {
  const cases = intents.map(runCase).join('\n');
  return `import Foundation
import WidgetKit
internal import ExpoTargetsStorage

// @generated by expo-targets — DO NOT EDIT (ExpoTargetsGenerated)
enum ${RUN_INTENT_HANDLER} {
  @MainActor
  static func run(name: String, paramsJson: String) async throws {
    let decoded = try? JSONSerialization.jsonObject(with: Data(paramsJson.utf8))
    let params = decoded as? [String: Any] ?? [:]
    let dispatcher = ExpoTargetsAppIntentDispatcher.shared
    switch name {
${cases}
    default:
      throw ExpoTargetsAppIntentFailure(message: "Unknown intent \\(name)")
    }
    WidgetCenter.shared.reloadAllTimelines()
    if #available(iOS 18.0, *) {
      ControlCenter.shared.reloadAllControls()
    }
  }
}
`;
}

/** Widget-extension twin of the handler: the system runs the intent in the app. */
export function generateRunIntentHandlerStubSwift(): string {
  return `import Foundation

// @generated by expo-targets — DO NOT EDIT (ExpoTargetsGenerated)
// The extension copy never runs: LiveActivityIntent is performed in the app.
enum ${RUN_INTENT_HANDLER} {
  static func run(name: String, paramsJson: String) async throws {}
}
`;
}

/** Swift `[String: Any]` literal for constant params from config. */
export function swiftParamsLiteral(
  params: Record<string, string | number | boolean> | undefined
): string {
  const entries = Object.entries(params ?? {});
  if (entries.length === 0) return '[:]';
  const body = entries
    .map(([k, v]) => {
      const value = typeof v === 'string' ? `"${swiftString(v)}"` : String(v);
      return `"${swiftString(k)}": ${value}`;
    })
    .join(', ');
  return `[${body}]`;
}
