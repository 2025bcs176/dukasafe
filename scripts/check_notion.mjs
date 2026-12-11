#!/usr/bin/env node
// Checks that your .env Notion settings work and that the DukaSafe ledger
// database has every property the app needs.
//
//   npm run check:notion          -> verify only
//   npm run check:notion -- --fix -> also create missing properties for you

import dotenv from "dotenv";
import { Client, APIErrorCode, LogLevel } from "@notionhq/client";
import path from "path";
import { fileURLToPath } from "url";

export const REQUIRED_PROPERTIES = [
  { name: "Item", type: "title", schema: { title: {} } },
  { name: "Quantity", type: "number", schema: { number: { format: "number" } } },
  { name: "Unit Price (UGX)", type: "number", schema: { number: { format: "number" } } },
  { name: "Total (UGX)", type: "number", schema: { number: { format: "number" } } },
  {
    name: "Payment Method",
    type: "select",
    schema: { select: { options: [{ name: "Cash" }, { name: "MTN MoMo" }, { name: "Airtel Money" }] } }
  },
  { name: "Attendant", type: "rich_text", schema: { rich_text: {} } },
  { name: "Price Override", type: "checkbox", schema: { checkbox: {} } },
  { name: "EFRIS Ready", type: "checkbox", schema: { checkbox: {} } },
  {
    name: "Language",
    type: "select",
    schema: { select: { options: [{ name: "English" }, { name: "Luganda" }, { name: "Runyankole" }] } }
  },
  { name: "Date", type: "date", schema: { date: {} } }
];

const TYPE_LABELS = {
  title: "Title",
  number: "Number",
  select: "Select",
  rich_text: "Text",
  checkbox: "Checkbox",
  date: "Date"
};

const normalize = (name) => name.toLowerCase().replace(/[^a-z0-9]/g, "");

export function checkEnv(env) {
  const errors = [];
  const warnings = [];
  const token = (env.NOTION_TOKEN || "").trim();
  const rawId = (env.NOTION_DATABASE_ID || "").trim();

  if (!token) {
    errors.push(
      "NOTION_TOKEN is empty. Copy .env.example to .env, then paste your Internal Integration Secret " +
        "from https://www.notion.so/profile/integrations (it starts with 'ntn_' or 'secret_')."
    );
  } else if (token.includes("your_internal_integration")) {
    errors.push("NOTION_TOKEN still has the placeholder value from .env.example. Replace it with your real secret.");
  } else if (!/^(ntn_|secret_)/.test(token)) {
    warnings.push("NOTION_TOKEN usually starts with 'ntn_' or 'secret_'. Check you did not paste extra quotes or spaces.");
  }

  let databaseId = null;
  if (!rawId) {
    errors.push(
      "NOTION_DATABASE_ID is empty. Open your 'Sales & Stock Ledger' database in Notion and copy the " +
        "32-character ID from the page URL (the part before '?v=')."
    );
  } else if (rawId.includes("your_32_char")) {
    errors.push("NOTION_DATABASE_ID still has the placeholder value from .env.example. Replace it with your database ID.");
  } else {
    databaseId = extractDatabaseId(rawId);
    if (!databaseId) {
      errors.push(
        `NOTION_DATABASE_ID "${rawId}" is not a valid ID. It should be 32 letters/numbers (0-9, a-f), ` +
          "for example 1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d. You can also paste the full database URL."
      );
    }
  }
  return { errors, warnings, token, databaseId };
}

export function extractDatabaseId(value) {
  // Notion URLs end in ".../Page-Title-<32 hex>"; only the trailing ID counts, not hex-looking title words.
  const lastSegment = value.split(/[?#]/)[0].replace(/\/+$/, "").split("/").pop();
  const dashed = lastSegment.match(/([0-9a-f]{8})-([0-9a-f]{4})-([0-9a-f]{4})-([0-9a-f]{4})-([0-9a-f]{12})$/i);
  if (dashed) return dashed.slice(1).join("").toLowerCase();
  const plain = lastSegment.match(/(?:^|[^0-9a-f])([0-9a-f]{32})$/i);
  return plain ? plain[1].toLowerCase() : null;
}

// Compares a Notion database's `properties` object with what DukaSafe needs.
export function checkSchema(properties) {
  const missing = [];
  const wrongType = [];
  const existing = Object.entries(properties || {}).map(([name, prop]) => ({ name, type: prop.type }));

  for (const required of REQUIRED_PROPERTIES) {
    const found = existing.find((p) => p.name === required.name);
    if (!found) {
      // Notion's single title column can be renamed but never converted, so it is only a look-alike for "Item".
      const sameName = existing.filter(
        (p) => normalize(p.name) === normalize(required.name) && (required.type === "title" || p.type !== "title")
      );
      const lookalike =
        sameName.find((p) => p.type === required.type) ||
        // A database has exactly one title column, so that is the one to rename to "Item".
        (required.type === "title" ? existing.find((p) => p.type === "title") : undefined) ||
        sameName[0];
      missing.push({ ...required, lookalike: lookalike?.name, lookalikeType: lookalike?.type });
    } else if (found.type !== required.type) {
      wrongType.push({ ...required, actualType: found.type });
    }
  }
  return { missing, wrongType, ok: missing.length === 0 && wrongType.length === 0 };
}

export function describeProblems({ missing, wrongType }) {
  const lines = [];
  for (const p of missing) {
    let line = `Missing property "${p.name}" (type: ${TYPE_LABELS[p.type]}).`;
    if (p.lookalike) {
      line += ` You have "${p.lookalike}" — rename it to exactly "${p.name}" (names are case- and space-sensitive)`;
      line +=
        p.lookalikeType === p.type
          ? "."
          : ` and change its type from ${TYPE_LABELS[p.lookalikeType] || p.lookalikeType} to ${TYPE_LABELS[p.type]}.`;
    } else {
      line += ` In Notion, click "+" at the end of the table header, choose ${TYPE_LABELS[p.type]}, and name it "${p.name}".`;
    }
    lines.push(line);
  }
  for (const p of wrongType) {
    lines.push(
      `Property "${p.name}" is type ${TYPE_LABELS[p.actualType] || p.actualType} but must be ${TYPE_LABELS[p.type]}. ` +
        `Click the "${p.name}" column header -> Edit property -> Type -> ${TYPE_LABELS[p.type]}.`
    );
  }
  return lines;
}

export function buildFixUpdate({ missing }) {
  const properties = {};
  for (const p of missing) {
    if (p.lookalike) {
      // Rename near-matches (e.g. "item" or the default "Name" title column) instead of adding duplicates.
      if (p.lookalikeType === p.type) properties[p.lookalike] = { name: p.name };
    } else if (p.type !== "title") {
      properties[p.name] = p.schema;
    }
  }
  return properties;
}

function explainApiError(err, databaseId) {
  switch (err?.code) {
    case APIErrorCode.Unauthorized:
      return "Notion rejected NOTION_TOKEN (401 Unauthorized). Copy the secret again from https://www.notion.so/profile/integrations — it may have been regenerated or copied with missing characters.";
    case APIErrorCode.ObjectNotFound:
      return `Notion cannot find database ${databaseId}. Either the ID is wrong, or the database is not shared with your integration: open the database in Notion -> "..." (top right) -> Connections -> Connect to -> pick your DukaSafe integration.`;
    case APIErrorCode.RestrictedResource:
      return "Your integration does not have permission to read this database. In the integration settings, enable 'Read content', 'Update content' and 'Insert content'.";
    case APIErrorCode.ValidationError:
      return `Notion says the request was invalid: ${err.message}. Check that NOTION_DATABASE_ID points to a database, not a normal page.`;
    case APIErrorCode.RateLimited:
      return "Notion is rate-limiting requests right now. Wait a minute and run the check again.";
    default:
      if (err?.code === "ENOTFOUND" || err?.code === "ECONNREFUSED" || err?.code === "ETIMEDOUT" || err?.name === "RequestTimeoutError") {
        return "Could not reach api.notion.com. Check your internet connection and try again.";
      }
      return `Unexpected error from Notion: ${err?.message || err}`;
  }
}

const ok = (msg) => console.log(`  [OK]   ${msg}`);
const fail = (msg) => console.log(`  [FAIL] ${msg}`);
const info = (msg) => console.log(`  [INFO] ${msg}`);

export async function main({ argv = process.argv.slice(2), env = process.env, client } = {}) {
  const fix = argv.includes("--fix");
  console.log("DukaSafe Notion check\n");

  const { errors, warnings, token, databaseId } = checkEnv(env);
  warnings.forEach(info);
  if (errors.length) {
    errors.forEach(fail);
    console.log("\nFix the problems above in your .env file, then run `npm run check:notion` again.");
    return 1;
  }
  ok("NOTION_TOKEN and NOTION_DATABASE_ID are set.");

  const notion = client || new Client({ auth: token, logLevel: LogLevel.ERROR });
  let database;
  try {
    database = await notion.databases.retrieve({ database_id: databaseId });
  } catch (err) {
    fail(explainApiError(err, databaseId));
    return 1;
  }
  const title = database.title?.map((t) => t.plain_text).join("") || "(untitled)";
  ok(`Connected to Notion database "${title}".`);

  let result = checkSchema(database.properties);
  if (!result.ok && fix) {
    const update = buildFixUpdate(result);
    if (Object.keys(update).length) {
      info(`--fix: creating/renaming ${Object.keys(update).length} propert${Object.keys(update).length === 1 ? "y" : "ies"}...`);
      try {
        database = await notion.databases.update({ database_id: databaseId, properties: update });
        result = checkSchema(database.properties);
      } catch (err) {
        fail(explainApiError(err, databaseId));
        return 1;
      }
    }
  }

  for (const p of REQUIRED_PROPERTIES) {
    const bad = [...result.missing, ...result.wrongType].some((x) => x.name === p.name);
    if (!bad) ok(`Property "${p.name}" (${TYPE_LABELS[p.type]})`);
  }
  if (!result.ok) {
    describeProblems(result).forEach(fail);
    console.log(
      fix
        ? "\nSome problems need a manual fix in Notion (see above). Then run `npm run check:notion` again."
        : "\nFix the properties above in Notion, or run `npm run check:notion -- --fix` to create missing ones automatically."
    );
    return 1;
  }

  console.log("\nAll good! Your Notion ledger is ready. Run `npm start` to launch DukaSafe in LIVE mode.");
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  dotenv.config();
  main().then((code) => process.exit(code));
}
