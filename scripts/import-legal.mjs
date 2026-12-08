import { readFileSync, mkdirSync, writeFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";

// Read-only import from Flutter. Never modifies the release documents.
const source = resolve(process.argv[2] || "../vendame/release/legal");
const jsonPath = source.endsWith(".json")
  ? source
  : resolve(source, "legal-drafts.json");
let documents = {};
if (existsSync(jsonPath)) {
  documents = JSON.parse(readFileSync(jsonPath, "utf8").replace(/^\uFEFF/, ""));
} else
  for (const file of ["terms", "privacy", "delete-account", "support"]) {
    const text = readFileSync(resolve(source, `${file}.txt`), "utf8")
      .replace(/^\uFEFF/, "")
      .trim();
    const [title, ...blocks] = text.split(/\r?\n\s*\r?\n/);
    documents[file] = {
      title,
      intro: [],
      sections: [],
    };
    for (const block of blocks) {
      const lines = block
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean);
      if (lines.length === 1) documents[file].intro.push(lines[0]);
      else
        documents[file].sections.push({
          title: lines[0],
          paragraphs: lines.slice(1),
        });
    }
  }
for (const key of ["terms", "privacy", "delete-account", "support"]) {
  const doc = documents[key];
  if (
    !doc ||
    typeof doc.title !== "string" ||
    !Array.isArray(doc.intro) ||
    !doc.intro.every((p) => typeof p === "string") ||
    !Array.isArray(doc.sections) ||
    !doc.sections.every(
      (s) =>
        typeof s.title === "string" &&
        Array.isArray(s.paragraphs) &&
        s.paragraphs.every((p) => typeof p === "string"),
    )
  )
    throw new Error(
      `Documento legal inválido: ${key}. No se actualizaron las fuentes de la web.`,
    );
}
mkdirSync("src/content", { recursive: true });
writeFileSync(
  "src/content/legal-drafts.json",
  `${JSON.stringify(documents, null, 2)}\n`,
);
console.log(
  "Importados y validados los cuatro borradores legales, sin modificar los originales.",
);
