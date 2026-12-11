import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve, dirname } from "node:path";
import { runInThisContext } from "node:vm";
import ts from "typescript";

// Load these small TS modules with the project's compiler without starting Next,
// reading .env files, generating build output or contacting Supabase.
function loadTs(file) {
  const localRequire = createRequire(file);
  const requireModule = (name) => {
    const source = resolve(dirname(file), `${name}.ts`);
    return name.startsWith(".") && existsSync(source)
      ? loadTs(source)
      : localRequire(name);
  };
  const { outputText } = ts.transpileModule(readFileSync(file, "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
    },
  });
  const module = { exports: {} };
  runInThisContext(`(function(require, module, exports) {${outputText}\n})`, {
    filename: file,
  })(requireModule, module, module.exports);
  return module.exports;
}

const config = loadTs(resolve("next.config.ts")).default;
const require = createRequire(import.meta.url);
const {
  PHASE_PRODUCTION_BUILD,
  PHASE_DEVELOPMENT_SERVER,
} = require("next/constants");

function environment(t, values) {
  const saved = process.env;
  process.env = { ...values };
  t.after(() => {
    process.env = saved;
  });
}

test("production builds fail before compiling when either public variable is missing", (t) => {
  environment(t, {});
  assert.throws(() => config(PHASE_PRODUCTION_BUILD), /Build/);
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.test";
  assert.throws(
    () => config(PHASE_PRODUCTION_BUILD),
    /NEXT_PUBLIC_SUPABASE_ANON_KEY/,
  );
});

test("development can still show the unavailable-service screen without configuration", (t) => {
  environment(t, {});
  assert.equal(config(PHASE_DEVELOPMENT_SERVER).poweredByHeader, false);
});

test("a privileged key stops the build without printing its value", (t) => {
  const key = "sb_secret_dummy_do_not_use";
  environment(t, {
    NEXT_PUBLIC_SUPABASE_URL: "https://example.test",
    NEXT_PUBLIC_SUPABASE_ANON_KEY: key,
  });
  assert.throws(
    () => config(PHASE_PRODUCTION_BUILD),
    (error) =>
      error.code === "CONFIGURATION_INVALID" && !error.message.includes(key),
  );
});

test("a legacy service-role JWT is also rejected", (t) => {
  const key = `dummy.${Buffer.from(JSON.stringify({ role: "service_role" })).toString("base64url")}.dummy`;
  environment(t, {
    NEXT_PUBLIC_SUPABASE_URL: "https://example.test",
    NEXT_PUBLIC_SUPABASE_ANON_KEY: key,
  });
  assert.throws(
    () => config(PHASE_PRODUCTION_BUILD),
    (error) => error.code === "CONFIGURATION_INVALID",
  );
});

test("a public publishable key permits a production build", (t) => {
  environment(t, {
    NEXT_PUBLIC_SUPABASE_URL: "https://example.test",
    NEXT_PUBLIC_SUPABASE_ANON_KEY: "sb_publishable_dummy_not_a_real_key",
  });
  assert.equal(config(PHASE_PRODUCTION_BUILD).poweredByHeader, false);
});

test("URLs containing credentials are rejected without disclosing them", (t) => {
  environment(t, {
    NEXT_PUBLIC_SUPABASE_URL: "https://user:dummy@example.test",
    NEXT_PUBLIC_SUPABASE_ANON_KEY: "dummy",
  });
  assert.throws(
    () => config(PHASE_PRODUCTION_BUILD),
    (error) =>
      error.code === "CONFIGURATION_INVALID" &&
      !error.message.includes("user:dummy"),
  );
});
