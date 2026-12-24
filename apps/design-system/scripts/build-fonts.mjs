/** Copies the two typefaces the product uses to `generated/fonts`, which the site serves at `/design-system/fonts/`. */
import { copyFileSync, mkdirSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const appDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const web = path.resolve(appDir, "../web");
const fontsDir = path.join(appDir, "generated", "fonts");

const files = {
  "instrument-sans-latin-wght-normal.woff2": "src/app/fonts/instrument-sans/instrument-sans-latin-wght-normal.woff2",
  "instrument-sans-latin-wght-italic.woff2": "src/app/fonts/instrument-sans/instrument-sans-latin-wght-italic.woff2",
  "geist-mono-wght-normal.woff2": "node_modules/geist/dist/fonts/geist-mono/GeistMono-Variable.woff2",
  // The Open Font License asks for its text next to the font.
  "geist-mono-license.txt": "node_modules/geist/LICENSE.txt",
};

rmSync(fontsDir, { recursive: true, force: true });
mkdirSync(fontsDir, { recursive: true });
for (const [name, source] of Object.entries(files)) copyFileSync(path.join(web, source), path.join(fontsDir, name));
