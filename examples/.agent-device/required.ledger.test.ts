import { describe, expect, test } from "bun:test";
import fs from "node:fs";
import path from "node:path";
import { TYPE_CHARACTERISTICS } from "../../packages/expo-targets/plugin/src/domain/characteristics";
import { REQUIRED_ANDROID_IDS, REQUIRED_V2 } from "./required";

const REPO_ROOT = path.resolve(import.meta.dir, "../..");

/**
 * Rows whose journey exercises an Apple-only surface even though the host
 * example also ships Android-capable targets.
 */
const APPLE_ONLY_JOURNEYS = new Set(["live-activity"]);

function targetTypes(examplePath: string): string[] {
  const dir = path.join(REPO_ROOT, examplePath, "targets");
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).flatMap((name) => {
    const file = path.join(dir, name, "target.config.json");
    if (!fs.existsSync(file)) return [];
    return [JSON.parse(fs.readFileSync(file, "utf8")).type as string];
  });
}

function shipsAndroidTarget(examplePath: string): boolean {
  return targetTypes(examplePath).some((type) => {
    const ledger =
      TYPE_CHARACTERISTICS[type as keyof typeof TYPE_CHARACTERISTICS];
    return ledger !== undefined && ledger.androidBucket !== "apple-only";
  });
}

describe("REQUIRED_ANDROID_IDS vs the androidBucket ledger", () => {
  const required = new Set<string>(REQUIRED_ANDROID_IDS);

  test.each(REQUIRED_V2.map((row) => [row.id, row.path] as const))(
    "%s agrees with the ledger",
    (id, examplePath) => {
      const expected =
        shipsAndroidTarget(examplePath) && !APPLE_ONLY_JOURNEYS.has(id);
      expect(required.has(id)).toBe(expected);
    },
  );
});
