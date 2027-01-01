// Bundles the extension from the same code the site runs. The output is committed, so it can be loaded without a build.
import { copyFileSync } from "node:fs";
import { build } from "esbuild";
const here = (p) => new URL(p, import.meta.url).pathname;
await build({ entryPoints: ["background", "content", "options"].map((n) => here(`./src/${n}.ts`)), outdir: here("./dist"), absWorkingDir: here("../.."), bundle: true, platform: "browser", format: "iife", target: "chrome120", legalComments: "none", charset: "utf8", logLevel: "warning", banner: { js: "// Built from integrations/chrome/src by build.mjs. Do not edit." } });
for (const f of ["manifest.json", "options.html"]) copyFileSync(here(f), here(`./dist/${f}`));
