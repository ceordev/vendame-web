import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import ts from "typescript";

const module = { exports: {} };
const source = ts.transpileModule(
  readFileSync("src/lib/registration.ts", "utf8"),
  {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
    },
  },
).outputText;
new Function("require", "module", "exports", source)(
  createRequire(import.meta.url),
  module,
  module.exports,
);
const { validEmail, internationalPhone } = module.exports;

test("email validation rejects malformed addresses while allowing common aliases", () => {
  for (const value of [
    "no-es-correo",
    "a@b",
    "a..b@example.com",
    ".a@example.com",
    "a<@example.com",
    "a@example..com",
    "a@-example.com",
    "a b@example.com",
  ])
    assert.equal(validEmail(value), false, value);
  for (const value of [
    "persona@example.com",
    "name+shop@example.co.uk",
    " user@example.test ",
  ])
    assert.equal(validEmail(value), true, value);
});
test("mobile numbers normalize to E.164 for the four supported countries", () => {
  for (const [country, number, expected] of [
    ["BO", "70000000", "+59170000000"],
    ["PE", "912345678", "+51912345678"],
    ["CL", "961234567", "+56961234567"],
    ["AR", "91123456789", "+5491123456789"],
  ])
    assert.equal(internationalPhone(number, country), expected);
});
test("mobile validation rejects letters, incomplete numbers and repeated calling codes", () => {
  for (const value of ["abc70000000", "700", "59170000000", "+59170000000"])
    assert.equal(internationalPhone(value, "BO"), null);
});
