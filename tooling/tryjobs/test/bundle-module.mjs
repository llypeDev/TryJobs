import { writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";

// Compile with the workspace version without depending on a shell or npx.
// Return a file URL so Node can also import bundles from Windows drive paths.
export async function bundleModule(directory, name) {
  const { outputFiles } = await build({
    entryPoints: [path.resolve(import.meta.dirname, "../src", `${name}.ts`)],
    bundle: true,
    platform: "node",
    format: "esm",
    target: "node20",
    write: false,
  });
  const file = path.join(directory, `${name}.mjs`);
  await writeFile(file, outputFiles[0].contents);
  return pathToFileURL(file).href;
}
