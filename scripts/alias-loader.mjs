import fs from "node:fs";
import path from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";

function resolveWithExt(basePath) {
  if (fs.existsSync(basePath) && fs.statSync(basePath).isFile()) return basePath;
  const asJs = `${basePath}.js`;
  if (fs.existsSync(asJs)) return asJs;
  const indexJs = path.join(basePath, "index.js");
  if (fs.existsSync(indexJs)) return indexJs;
  return asJs;
}

export async function resolve(specifier, context, nextResolve) {
  if (specifier.startsWith("@/")) {
    const base = path.join(process.cwd(), "src", specifier.slice(2));
    const target = pathToFileURL(resolveWithExt(base)).href;
    return nextResolve(target, context);
  }
  if (
    (specifier.startsWith("./") || specifier.startsWith("../")) &&
    !path.extname(specifier) &&
    context.parentURL
  ) {
    const parentDir = path.dirname(fileURLToPath(context.parentURL));
    const base = path.resolve(parentDir, specifier);
    const file = resolveWithExt(base);
    if (fs.existsSync(file)) {
      return nextResolve(pathToFileURL(file).href, context);
    }
  }
  return nextResolve(specifier, context);
}
