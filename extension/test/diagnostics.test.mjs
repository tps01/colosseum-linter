import assert from "node:assert/strict";
import Module from "node:module";
import test from "node:test";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import path from "node:path";

const require = createRequire(import.meta.url);
const extensionRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const originalLoad = Module._load;
Module._load = function loadWithVscodeStub(request, parent, isMain) {
  if (request === "vscode") {
    return {
      Position: class Position {
        constructor(line, character) {
          this.line = line;
          this.character = character;
        }
      },
      Range: class Range {
        constructor(start, end) {
          this.start = start;
          this.end = end;
        }
      },
      Diagnostic: class Diagnostic {
        constructor(range, message, severity) {
          this.range = range;
          this.message = message;
          this.severity = severity;
        }
      },
      DiagnosticSeverity: { Error: 0, Warning: 1, Information: 2, Hint: 3 },
      workspace: {
        getConfiguration() {
          return { get: (_key, fallback) => fallback };
        },
      },
    };
  }
  return originalLoad(request, parent, isMain);
};

const {
  findColosseumAliases,
  collectPathDiagnostics,
} = require(path.join(extensionRoot, "out", "diagnostics.js"));

const catalog = {
  core_names: ["endex", "verification"],
  namespaces: {
    equipment: {
      children: {
        psu: { children: { set_output: {} } },
      },
    },
  },
};

test("ignores paths inside multi-line triple-quoted strings", () => {
  const source = [
    "import colosseum as col",
    'docs = """',
    "col.equipment.nope",
    '"""',
    "",
  ].join("\n");
  const aliases = findColosseumAliases(source);
  assert.deepEqual(aliases, ["col"]);
  assert.deepEqual(collectPathDiagnostics(source, catalog, aliases), []);
});

test("ignores attribute tails such as obj.col", () => {
  const source = [
    "import colosseum as col",
    "obj.col.equipment.nope",
    "col.equipment.psu.set_output",
    "",
  ].join("\n");
  const findings = collectPathDiagnostics(source, catalog, findColosseumAliases(source));
  assert.equal(findings.length, 0);
});

test("reports a real bad path after a quoted hash", () => {
  const source = [
    "import colosseum as col",
    'label = "unit #1"',
    "col.equipment.nope",
    "",
  ].join("\n");
  const findings = collectPathDiagnostics(source, catalog, findColosseumAliases(source));
  assert.equal(findings.length, 1);
  assert.equal(findings[0].badSegment, "nope");
  assert.equal(source.slice(findings[0].start, findings[0].end), "nope");
});

test("aliased import does not also bind colosseum", () => {
  const source = [
    "import colosseum as col",
    "colosseum.equipment.nope",
    "col.equipment.nope",
    "",
  ].join("\n");
  const aliases = findColosseumAliases(source);
  assert.deepEqual(aliases, ["col"]);
  const findings = collectPathDiagnostics(source, catalog, aliases);
  assert.equal(findings.length, 1);
  assert.equal(findings[0].path, "equipment.nope");
  assert.equal(source.slice(findings[0].start, findings[0].end), "nope");
});

test("highlights the bad segment of a genuine invalid path", () => {
  const source = [
    "import colosseum as col",
    "col.missing_plugin.thing",
    "",
  ].join("\n");
  const findings = collectPathDiagnostics(source, catalog, findColosseumAliases(source));
  assert.equal(findings.length, 1);
  assert.equal(findings[0].badSegment, "missing_plugin");
  assert.equal(findings[0].badIndex, 0);
  assert.equal(source.slice(findings[0].start, findings[0].end), "missing_plugin");
});

test("plain import binds colosseum", () => {
  const source = "import colosseum\ncolosseum.equipment.nope\n";
  const aliases = findColosseumAliases(source);
  assert.deepEqual(aliases, ["colosseum"]);
  const findings = collectPathDiagnostics(source, catalog, aliases);
  assert.equal(findings.length, 1);
  assert.equal(source.slice(findings[0].start, findings[0].end), "nope");
});
