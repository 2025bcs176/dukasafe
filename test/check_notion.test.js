import { test } from "node:test";
import assert from "node:assert/strict";
import {
  REQUIRED_PROPERTIES,
  checkEnv,
  checkSchema,
  extractDatabaseId,
  buildFixUpdate,
  describeProblems,
  main
} from "../scripts/check_notion.mjs";

const ID = "1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d";

const fullSchema = () =>
  Object.fromEntries(REQUIRED_PROPERTIES.map((p) => [p.name, { type: p.type }]));

const quietly = async (fn) => {
  const original = console.log;
  const lines = [];
  console.log = (...args) => lines.push(args.join(" "));
  try {
    return { result: await fn(), output: lines.join("\n") };
  } finally {
    console.log = original;
  }
};

test("checkEnv explains empty and placeholder values", () => {
  const empty = checkEnv({});
  assert.equal(empty.errors.length, 2);
  assert.match(empty.errors[0], /NOTION_TOKEN is empty/);
  assert.match(empty.errors[1], /NOTION_DATABASE_ID is empty/);

  const placeholders = checkEnv({
    NOTION_TOKEN: "ntn_your_internal_integration_secret_here",
    NOTION_DATABASE_ID: "your_32_char_notion_database_id_here"
  });
  assert.equal(placeholders.errors.length, 2);
  assert.ok(placeholders.errors.every((e) => /placeholder/.test(e)));

  const bad = checkEnv({ NOTION_TOKEN: "ntn_abc", NOTION_DATABASE_ID: "not-an-id" });
  assert.match(bad.errors[0], /not a valid ID/);
});

test("extractDatabaseId accepts raw IDs, dashed IDs and full URLs", () => {
  assert.equal(extractDatabaseId(ID), ID);
  assert.equal(extractDatabaseId("1a2b3c4d-5e6f-7a8b-9c0d-1e2f3a4b5c6d"), ID);
  assert.equal(extractDatabaseId(`https://www.notion.so/myshop/Sales-Ledger-${ID}?v=ffffffffffffffffffffffffffffffff`), ID);
  assert.equal(extractDatabaseId(`https://www.notion.so/myshop/Cafe-Fees-${ID}`), ID);
  assert.equal(extractDatabaseId(`https://www.notion.so/${ID}/`), ID);
  assert.equal(extractDatabaseId(`${ID}abc`), null);
});

test("checkSchema passes a complete database", () => {
  assert.equal(checkSchema(fullSchema()).ok, true);
});

test("checkSchema reports every missing property with a beginner-friendly fix", () => {
  const result = checkSchema({});
  assert.equal(result.missing.length, REQUIRED_PROPERTIES.length);
  const messages = describeProblems(result);
  for (const p of REQUIRED_PROPERTIES) {
    assert.ok(messages.some((m) => m.includes(`Missing property "${p.name}"`)), p.name);
  }
});

test("checkSchema spots look-alike names and wrong types", () => {
  const schema = fullSchema();
  delete schema["Item"];
  delete schema["Unit Price (UGX)"];
  schema["Name"] = { type: "title" };
  schema["unit price (ugx)"] = { type: "number" };
  schema["Date"] = { type: "rich_text" };

  const result = checkSchema(schema);
  assert.equal(result.ok, false);
  const messages = describeProblems(result).join("\n");
  assert.match(messages, /You have "Name" — rename it to exactly "Item"/);
  assert.match(messages, /You have "unit price \(ugx\)" — rename it/);
  assert.match(messages, /"Date" is type Text but must be Date/);

  assert.deepEqual(buildFixUpdate(result), {
    Name: { name: "Item" },
    "unit price (ugx)": { name: "Unit Price (UGX)" }
  });
});

test("checkSchema renames the title column even when a text column looks like 'Item'", () => {
  const schema = fullSchema();
  delete schema["Item"];
  delete schema["Attendant"];
  schema["Name"] = { type: "title" };
  schema["item"] = { type: "rich_text" };
  schema["attendant"] = { type: "number" };

  const result = checkSchema(schema);
  const messages = describeProblems(result).join("\n");
  assert.match(messages, /You have "Name" — rename it to exactly "Item"/);
  assert.match(messages, /You have "attendant" — rename it to exactly "Attendant" .* and change its type from Number to Text\./);
  assert.deepEqual(buildFixUpdate(result), { Name: { name: "Item" } });
});

test("checkSchema never suggests converting the title column into another type", () => {
  const schema = fullSchema();
  delete schema["Item"];
  delete schema["Date"];
  schema["date"] = { type: "title" };

  const result = checkSchema(schema);
  const messages = describeProblems(result).join("\n");
  assert.match(messages, /You have "date" — rename it to exactly "Item" \(names are case- and space-sensitive\)\./);
  assert.match(messages, /Missing property "Date" \(type: Date\)\. In Notion, click "\+"/);
  assert.deepEqual(buildFixUpdate(result), { date: { name: "Item" }, Date: { date: {} } });
});

test("main fails with a clear message when the database is not shared", async () => {
  const client = {
    databases: {
      retrieve: async () => {
        throw Object.assign(new Error("Could not find database"), { code: "object_not_found" });
      }
    }
  };
  const { result, output } = await quietly(() =>
    main({ argv: [], env: { NOTION_TOKEN: "ntn_x", NOTION_DATABASE_ID: ID }, client })
  );
  assert.equal(result, 1);
  assert.match(output, /Connections -> Connect to/);
});

test("main --fix creates missing properties and then passes", async () => {
  const schema = fullSchema();
  delete schema["EFRIS Ready"];
  delete schema["Language"];
  let update;
  const client = {
    databases: {
      retrieve: async () => ({ title: [{ plain_text: "Sales & Stock Ledger" }], properties: schema }),
      update: async ({ properties }) => {
        update = properties;
        return { properties: { ...schema, "EFRIS Ready": { type: "checkbox" }, Language: { type: "select" } } };
      }
    }
  };

  const env = { NOTION_TOKEN: "ntn_x", NOTION_DATABASE_ID: ID };
  const withoutFix = await quietly(() => main({ argv: [], env, client }));
  assert.equal(withoutFix.result, 1);
  assert.match(withoutFix.output, /Missing property "EFRIS Ready"/);
  assert.match(withoutFix.output, /--fix/);

  const withFix = await quietly(() => main({ argv: ["--fix"], env, client }));
  assert.equal(withFix.result, 0);
  assert.deepEqual(Object.keys(update).sort(), ["EFRIS Ready", "Language"]);
  assert.match(withFix.output, /All good!/);
});
