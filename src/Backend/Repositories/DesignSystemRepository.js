import { readJsonData } from "@/Backend/Persistence/JsonFileStore";

/**
 * Alfa Laval Digital Design System tokens from data/al.json.
 * Used for Brand Hub palette display and for UI token generation.
 */

let cache = null;

export async function getDesignSystem() {
  if (cache) return cache;
  cache = await readJsonData("al.json");
  return cache;
}

/** Core brand swatches resolved from the design system for Brand Hub. */
export async function getDesignSystemPalette() {
  const ds = await getDesignSystem();
  const hex = (path) => resolveToken(ds, path);

  return [
    { name: "Night 800", hex: hex("color.canvas.text.neutral.primary"), role: "navy" },
    { name: "Ocean 500", hex: hex("color.canvas.text.accent.primary"), role: "blue" },
    { name: "Ocean 600", hex: hex("color.primitive.ocean.ocean-600"), role: "blue-link" },
    { name: "Ocean 700", hex: hex("color.primitive.ocean.ocean-700"), role: "blue-pressed" },
    { name: "Night 500", hex: hex("color.canvas.text.neutral.secondary"), role: "body" },
    { name: "Night 600", hex: hex("color.primitive.night.night-600"), role: "ink" },
    { name: "Stone 50", hex: hex("color.canvas.background.neutral.tertiary"), role: "paper-soft" },
    { name: "Stone 100", hex: hex("color.canvas.background.neutral.secondary"), role: "paper" },
    { name: "Stone 300", hex: hex("color.canvas.border.neutral.primary"), role: "line" },
    { name: "Snow 50", hex: hex("color.canvas.background.neutral.primary"), role: "white" },
    { name: "Grass 500", hex: hex("color.canvas.background.sematic.success"), role: "success" },
    { name: "Pumpkin 700", hex: hex("color.canvas.background.sematic.warning"), role: "warning" },
    { name: "Cherry 500", hex: hex("color.canvas.background.sematic.critical"), role: "critical" }
  ].filter((swatch) => Boolean(swatch.hex));
}

function resolveToken(root, path, seen = new Set()) {
  const node = path.split(".").reduce((acc, key) => (acc == null ? acc : acc[key]), root);
  if (!node || node.$value === undefined) return null;
  let value = node.$value;
  if (typeof value === "string" && value.startsWith("{") && value.endsWith("}")) {
    const ref = value.slice(1, -1);
    if (seen.has(ref)) return null;
    seen.add(ref);
    return resolveToken(root, ref, seen);
  }
  if (value && typeof value === "object" && value.hex) return String(value.hex).toUpperCase();
  if (typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value)) return value.toUpperCase();
  return null;
}
