/**
 * Small AndroidManifest.xml (xml2js shape) helpers shared by the Android target plugins.
 */

type ComponentKind = 'activity' | 'service' | 'provider' | 'receiver';

/** Adds a `<uses-permission>` once. */
export function ensurePermission(manifest: any, name: string): void {
  const perms = manifest.manifest['uses-permission'] || [];
  if (perms.some((p: any) => p.$?.['android:name'] === name)) return;
  manifest.manifest['uses-permission'] = [
    ...perms,
    { $: { 'android:name': name } },
  ];
}

/** Inserts or replaces (by `android:name`) a component under `<application>`. */
export function upsertComponent(
  mainApplication: any,
  kind: ComponentKind,
  component: Record<string, unknown>
): void {
  mainApplication[kind] = mainApplication[kind] || [];
  const name = (component.$ as any)['android:name'];
  const existing = mainApplication[kind].find(
    (c: any) => c.$?.['android:name'] === name
  );
  if (existing) {
    Object.assign(existing, component);
  } else {
    mainApplication[kind].push(component);
  }
}

/** Sets an application-level `<meta-data>` value, adding it when missing. */
export function upsertMetaData(
  mainApplication: any,
  name: string,
  value: string
): void {
  mainApplication['meta-data'] = mainApplication['meta-data'] || [];
  const hit = mainApplication['meta-data'].find(
    (m: any) => m.$?.['android:name'] === name
  );
  if (hit) {
    hit.$['android:value'] = value;
  } else {
    mainApplication['meta-data'].push({
      $: { 'android:name': name, 'android:value': value },
    });
  }
}
