/**
 * Regenerates the "Default Frameworks by Type" table in docs/configuration.md
 * from the plugin ledger (TYPE_CHARACTERISTICS.frameworks).
 *
 * Usage: bun scripts/gen-frameworks-table.ts [--check]
 */
import fs from "node:fs";
import path from "node:path";
import {
  EXTENSION_TYPES,
  getFrameworksForType,
} from "../packages/expo-targets/plugin/src/domain/characteristics";

const DOC = path.resolve(import.meta.dir, "../docs/configuration.md");
const START = "<!-- frameworks-table:start (generated: bun scripts/gen-frameworks-table.ts) -->";
const END = "<!-- frameworks-table:end -->";

export function renderFrameworksTable(): string {
  const rows = [...EXTENSION_TYPES]
    .sort((a, b) => a.localeCompare(b))
    .map((type) => {
      const frameworks = getFrameworksForType(type);
      return `| \`${type}\` | ${frameworks.length > 0 ? frameworks.join(", ") : "—"} |`;
    });
  return ["| Type | Default Frameworks |", "| --- | --- |", ...rows].join("\n");
}

export function replaceTable(doc: string, table: string): string {
  const start = doc.indexOf(START);
  const end = doc.indexOf(END);
  if (start === -1 || end === -1 || end < start) {
    throw new Error(`${DOC}: frameworks-table markers missing`);
  }
  return `${doc.slice(0, start + START.length)}\n\n${table}\n\n${doc.slice(end)}`;
}

if (import.meta.main) {
  const current = fs.readFileSync(DOC, "utf8");
  const next = replaceTable(current, renderFrameworksTable());
  if (process.argv.includes("--check")) {
    if (next !== current) {
      console.error("docs/configuration.md frameworks table is stale. Run: bun scripts/gen-frameworks-table.ts");
      process.exit(1);
    }
  } else if (next !== current) {
    fs.writeFileSync(DOC, next);
  }
}
