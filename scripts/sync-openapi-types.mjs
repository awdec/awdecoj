#!/usr/bin/env node
// Generates apps/web/src/lib/api-contract.gen.ts from contracts/openapi.yaml
// (or verifies zero drift when invoked with --check). Zero external dependencies.

import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const specPath = path.join(rootDir, "contracts", "openapi.yaml");
const outPath = path.join(rootDir, "apps", "web", "src", "lib", "api-contract.gen.ts");

function preprocessLines(source) {
  const entries = [];
  const rawLines = source.split(/\r?\n/);
  for (let index = 0; index < rawLines.length; index += 1) {
    const raw = rawLines[index];
    const trimmed = raw.trim();
    if (trimmed === "" || trimmed.startsWith("#")) {
      continue;
    }
    const indent = raw.length - raw.trimStart().length;
    entries.push({ lineNumber: index + 1, indent, text: trimmed });
  }
  return entries;
}

function parseInlineValue(raw, lineNumber) {
  if (raw === "true") return true;
  if (raw === "false") return false;
  if (raw === "null") return null;
  if (/^-?\d+$/.test(raw)) return Number.parseInt(raw, 10);
  if (raw.startsWith('"') || raw.startsWith("[")) {
    try {
      return JSON.parse(raw);
    } catch (error) {
      throw new Error(`Invalid inline JSON value at line ${lineNumber}: ${error.message}`);
    }
  }
  if (raw.startsWith("{") && raw.endsWith("}")) {
    return parseInlineObject(raw, lineNumber);
  }
  return raw;
}

function parseInlineObject(raw, lineNumber) {
  const inner = raw.slice(1, -1).trim();
  if (inner === "") return {};
  const result = {};
  for (const part of inner.split(",")) {
    const pair = splitKeyValue(part.trim(), lineNumber);
    result[pair.key] = parseInlineValue(pair.rest, lineNumber);
  }
  return result;
}

function splitKeyValue(text, lineNumber) {
  let inQuotes = false;
  let escaped = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (ch === "\\") {
      escaped = true;
      continue;
    }
    if (ch === '"') {
      inQuotes = !inQuotes;
      continue;
    }
    if (ch === ":" && !inQuotes) {
      const rawKey = text.slice(0, i).trim();
      const key = rawKey.startsWith('"') ? JSON.parse(rawKey) : rawKey;
      const rest = text.slice(i + 1).trim();
      return { key, rest };
    }
  }
  throw new Error(`Expected key: value mapping at line ${lineNumber}: ${text}`);
}

function parseBlockYaml(source) {
  const lines = preprocessLines(source);
  let cursor = 0;

  function parseNode(baseIndent) {
    if (cursor >= lines.length) return null;
    const first = lines[cursor];
    if (first.text === "-" || first.text.startsWith("- ")) {
      const list = [];
      while (cursor < lines.length && lines[cursor].indent === baseIndent) {
        const entry = lines[cursor];
        if (entry.text === "-") {
          cursor += 1;
          if (cursor >= lines.length || lines[cursor].indent <= baseIndent) {
            list.push(null);
          } else {
            list.push(parseNode(lines[cursor].indent));
          }
        } else if (entry.text.startsWith("- ")) {
          cursor += 1;
          list.push(parseInlineValue(entry.text.slice(2).trim(), entry.lineNumber));
        } else {
          break;
        }
      }
      return list;
    }

    const mapping = {};
    while (cursor < lines.length && lines[cursor].indent === baseIndent) {
      const entry = lines[cursor];
      if (entry.text === "-" || entry.text.startsWith("- ")) {
        throw new Error(`Unexpected list item inside mapping at line ${entry.lineNumber}`);
      }
      const { key, rest } = splitKeyValue(entry.text, entry.lineNumber);
      cursor += 1;
      if (rest !== "") {
        mapping[key] = parseInlineValue(rest, entry.lineNumber);
      } else if (cursor < lines.length && lines[cursor].indent > baseIndent) {
        mapping[key] = parseNode(lines[cursor].indent);
      } else {
        mapping[key] = null;
      }
    }
    return mapping;
  }

  const root = parseNode(lines[0]?.indent ?? 0);
  if (cursor !== lines.length) {
    throw new Error(`Unexpected trailing content at line ${lines[cursor].lineNumber}`);
  }
  return root;
}

function scalarToTs(typeName, context) {
  switch (typeName) {
    case "string":
      return "string";
    case "integer":
    case "number":
      return "number";
    case "boolean":
      return "boolean";
    case "null":
      return "null";
    default:
      throw new Error(`Unsupported OpenAPI scalar type "${typeName}" in ${context}`);
  }
}

function refName(ref, schemas) {
  const prefix = "#/components/schemas/";
  if (typeof ref !== "string" || !ref.startsWith(prefix)) {
    throw new Error(`Unsupported $ref "${ref}"`);
  }
  const target = ref.slice(prefix.length);
  if (!(target in schemas)) {
    throw new Error(`Unresolved $ref "${ref}"`);
  }
  return target;
}

function renderSchema(schema, schemas, indentLevel, context) {
  if (schema.$ref) {
    const target = refName(schema.$ref, schemas);
    return `components["schemas"]["${target}"]`;
  }
  if (Array.isArray(schema.enum)) {
    return schema.enum.map((value) => JSON.stringify(value)).join(" | ");
  }
  if (Array.isArray(schema.oneOf)) {
    return schema.oneOf
      .map((member, index) => renderSchema(member, schemas, indentLevel, `${context}.oneOf[${index}]`))
      .join(" | ");
  }
  if (Array.isArray(schema.type)) {
    return schema.type.map((t) => scalarToTs(t, context)).join(" | ");
  }
  if (schema.type === "array") {
    const itemTs = renderSchema(schema.items, schemas, indentLevel, `${context}.items`);
    return itemTs.includes(" | ") ? `(${itemTs})[]` : `${itemTs}[]`;
  }
  if (schema.type === "object") {
    if (!schema.properties && typeof schema.additionalProperties === "object") {
      const value = renderSchema(schema.additionalProperties, schemas, indentLevel, context);
      return `Record<string, ${value}>`;
    }
    const props = schema.properties ?? {};
    const required = new Set(schema.required ?? []);
    const pad = "  ".repeat(indentLevel);
    const innerPad = "  ".repeat(indentLevel + 1);
    const entries = Object.entries(props).map(([propName, propSchema]) => {
      const optional = required.has(propName) ? "" : "?";
      const propTs = renderSchema(
        propSchema,
        schemas,
        indentLevel + 1,
        `${context}.${propName}`,
      );
      return `${innerPad}${propName}${optional}: ${propTs};`;
    });
    return `{\n${entries.join("\n")}\n${pad}}`;
  }
  return scalarToTs(schema.type, context);
}

function generateContractSource(doc) {
  if (!doc || typeof doc !== "object" || !String(doc.openapi ?? "").startsWith("3.1.")) {
    throw new Error("contracts/openapi.yaml must declare openapi: 3.1.x");
  }
  const schemas = doc.components?.schemas;
  if (!schemas || typeof schemas !== "object") {
    throw new Error("contracts/openapi.yaml is missing components.schemas");
  }

  const lines = [
    "// Code generated from contracts/openapi.yaml by scripts/sync-openapi-types.mjs. DO NOT EDIT.",
    "",
    "export interface components {",
    "  schemas: {",
  ];

  for (const [name, schema] of Object.entries(schemas)) {
    const rendered = renderSchema(schema, schemas, 2, name);
    lines.push(`    ${name}: ${rendered};`);
  }

  lines.push("  };", "}", "");
  return lines.join("\n");
}

const checkMode = process.argv.includes("--check");
const specSource = fs.readFileSync(specPath, "utf8");
const parsed = parseBlockYaml(specSource);
const expected = generateContractSource(parsed);

if (checkMode) {
  if (!fs.existsSync(outPath)) {
    console.error(`Missing generated contract file: ${outPath}`);
    process.exit(1);
  }
  const current = fs.readFileSync(outPath, "utf8");
  if (current !== expected) {
    console.error(
      "apps/web/src/lib/api-contract.gen.ts is out of sync with contracts/openapi.yaml. Run `make contract-gen`.",
    );
    process.exit(1);
  }
  process.exit(0);
}

fs.writeFileSync(outPath, expected, "utf8");
