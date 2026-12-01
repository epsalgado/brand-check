/**
 * Builds src/app/al-tokens.css from data/al.json (Alfa Laval Digital Design System).
 * Run: node scripts/generate-al-tokens.mjs
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const tokens = JSON.parse(readFileSync(join(root, "data", "al.json"), "utf8"));

function getAt(path) {
  return path.split(".").reduce((acc, key) => (acc == null ? acc : acc[key]), tokens);
}

function resolve(value, seen = new Set()) {
  if (typeof value === "string" && value.startsWith("{") && value.endsWith("}")) {
    const ref = value.slice(1, -1);
    if (seen.has(ref)) return value;
    seen.add(ref);
    const node = getAt(ref);
    if (!node) return value;
    if (Object.prototype.hasOwnProperty.call(node, "$value")) {
      return resolve(node.$value, seen);
    }
    return value;
  }
  if (value && typeof value === "object" && value.hex) return String(value.hex).toUpperCase();
  if (typeof value === "number") return value;
  if (typeof value === "string") {
    if (/^#[0-9a-fA-F]{6}$/.test(value)) return value.toUpperCase();
    return value;
  }
  return value;
}

function walk(obj, path = [], out = []) {
  if (!obj || typeof obj !== "object") return out;
  if (Object.prototype.hasOwnProperty.call(obj, "$type") && Object.prototype.hasOwnProperty.call(obj, "$value")) {
    out.push({ path: path.join("."), type: obj.$type, value: resolve(obj.$value) });
    return out;
  }
  for (const [key, value] of Object.entries(obj)) {
    if (key.startsWith("$")) continue;
    walk(value, path.concat(key), out);
  }
  return out;
}

function cssName(path) {
  return `--al-${path.replace(/\./g, "-").replace(/_/g, "-")}`;
}

function cssValue(entry) {
  if (typeof entry.value === "number") {
    if (entry.type === "number" || entry.path.startsWith("radius.") || entry.path.startsWith("space.") || entry.path.startsWith("stroke.")) {
      return `${entry.value}px`;
    }
    return String(entry.value);
  }
  if (typeof entry.value === "string") {
    if (entry.path.startsWith("font.family.") || entry.path.startsWith("font.weight.")) {
      return entry.value;
    }
    return entry.value;
  }
  return String(entry.value);
}

const all = walk(tokens);
const include = all.filter((entry) => {
  if (entry.path.startsWith("color.primitive.")) return true;
  if (entry.path.startsWith("color.canvas.")) return true;
  if (entry.path.startsWith("color.button.background.emphasized.primary.")) return true;
  if (entry.path.startsWith("color.button.content.emphasized.primary.")) return true;
  if (entry.path.startsWith("color.interactive.background.emphasized.primary.")) return true;
  if (entry.path.startsWith("color.interactive.background.neutral.primary.")) return true;
  if (entry.path.startsWith("color.notification.")) return true;
  if (entry.path.startsWith("color.focus.")) return true;
  if (entry.path.startsWith("color.link.content.emphasized.")) return true;
  if (entry.path.startsWith("color.input.")) return true;
  if (entry.path.startsWith("color.nav.")) return true;
  if (entry.path.startsWith("radius.primitive.")) return true;
  if (entry.path.startsWith("space.primitive.")) return true;
  if (entry.path.startsWith("stroke.weight.")) return true;
  if (entry.path.startsWith("font.")) return true;
  return false;
});

const lines = [
  "/* Generated from data/al.json — Alfa Laval Digital Design System. Do not edit by hand.",
  " * Regenerate: node scripts/generate-al-tokens.mjs",
  " */",
  ":root {"
];

for (const entry of include) {
  lines.push(`  ${cssName(entry.path)}: ${cssValue(entry)};`);
}

const byPath = Object.fromEntries(all.map((entry) => [entry.path, entry.value]));
const pick = (path) => {
  const value = byPath[path];
  if (value == null) throw new Error(`Missing token ${path}`);
  return typeof value === "number" ? `${value}px` : value;
};

lines.push("");
lines.push("  /* App aliases mapped to design-system tokens */");
lines.push(`  --navy: ${pick("color.canvas.text.neutral.primary")};`);
lines.push(`  --blue: ${pick("color.canvas.text.accent.primary")};`);
lines.push(`  --blue-pressed: ${pick("color.button.background.emphasized.primary.pressed")};`);
lines.push(`  --blue-hover: ${pick("color.button.background.emphasized.primary.hover")};`);
lines.push(`  --blue-mist: ${pick("color.notification.background.informative.primary.default")};`);
lines.push(`  --muted: ${pick("color.canvas.text.neutral.secondary")};`);
lines.push(`  --paper: ${pick("color.canvas.background.neutral.secondary")};`);
lines.push(`  --paper-soft: ${pick("color.canvas.background.neutral.tertiary")};`);
lines.push(`  --line: ${pick("color.canvas.border.neutral.primary")};`);
lines.push(`  --white: ${pick("color.canvas.background.neutral.primary")};`);
lines.push(`  --success: ${pick("color.canvas.background.sematic.success")};`);
lines.push(`  --success-soft: ${pick("color.notification.background.success.primary.default")};`);
lines.push(`  --warning: ${pick("color.canvas.background.sematic.warning")};`);
lines.push(`  --warning-soft: ${pick("color.notification.background.warning.primary.default")};`);
lines.push(`  --critical: ${pick("color.canvas.background.sematic.critical")};`);
lines.push(`  --critical-soft: ${pick("color.notification.background.critical.primary.default")};`);
  lines.push(`  --radius-sm: ${pick("radius.primitive.25")};`);
lines.push(`  --radius-md: ${pick("radius.primitive.50")};`);
lines.push(`  --radius-lg: ${pick("radius.primitive.100")};`);
lines.push(`  --radius-none: ${pick("radius.primitive.none")};`);
lines.push(`  --stroke-thin: ${pick("stroke.weight.thin")};`);
lines.push(`  --stroke-focus: ${pick("stroke.weight.focus")};`);
lines.push(`  --space-25: ${pick("space.primitive.25")};`);
lines.push(`  --space-50: ${pick("space.primitive.50")};`);
lines.push(`  --space-75: ${pick("space.primitive.75")};`);
lines.push(`  --space-100: ${pick("space.primitive.100")};`);
lines.push(`  --space-125: ${pick("space.primitive.125")};`);
lines.push(`  --space-150: ${pick("space.primitive.150")};`);
lines.push(`  --font-family: "${pick("font.family.alfa-lava")}", Roboto, "Helvetica Neue", Arial, sans-serif;`);
lines.push(`  --font-regular: ${pick("font.weight.regular")};`);
lines.push(`  --font-medium: ${pick("font.weight.medium")};`);
lines.push(`  --font-bold: ${pick("font.weight.bold")};`);
lines.push("}");
lines.push("");

const outPath = join(root, "src", "app", "al-tokens.css");
writeFileSync(outPath, lines.join("\n"), "utf8");
console.log(`Wrote ${outPath} (${include.length} tokens + aliases)`);
