// Regenerates artifact/lib/*.js from the app's TypeScript so both share one source of truth.
// Run from the repo root: node artifact/build-lib.mjs
import ts from "typescript";
import { copyFileSync, readFileSync, writeFileSync } from "node:fs";

for (const name of ["i18n", "nutrition", "analyze-stub", "image", "demo"]) {
  const source = readFileSync(`src/lib/${name}.ts`, "utf8").replace(/^"use client";\n+/, "");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  });
  writeFileSync(`artifact/lib/${name}.js`, `// Generated from src/lib/${name}.ts by artifact/build-lib.mjs\n${outputText}`);
}

// The stylesheet is shared as is.
copyFileSync("src/app/app.css", "artifact/styles.css");
