import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import vm from "node:vm";
import { DatabaseSync } from "node:sqlite";
import ts from "typescript";

function loadConsolidationModule() {
  const source = fs.readFileSync(new URL("../app/api/_lib/memory-consolidation.ts", import.meta.url), "utf8");
  const js = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const sandbox = { exports: {}, crypto: globalThis.crypto, Date, Map, Set, Math, Error };
  vm.runInNewContext(`(function(exports){${js}})(exports)`, sandbox);
  return sandbox.exports;
}

function createDatabase() {
  const database = new DatabaseSync(":memory:");
  database.exec(`
    CREATE TABLE memory_records (
      id text primary key, workspace_id text, kind text, title text, detail text, author text, agent text,
      model text, token_count integer default 0, created_at text, knowledge_type text, expires_at text,
      generated_at text, allow_direct_reuse integer default 1, requires_refresh integer default 0,
      superseded_by text, source_url text, summary text, version integer default 1
    );
    CREATE TABLE chat_messages (id text primary key, workspace_id text, author text, message_type text, content text, created_at text);
    CREATE TABLE answer_cache (workspace_id text, question_fingerprint text, record_id text, created_at text, primary key(workspace_id, question_fingerprint));
  `);
  for (const migration of ["0010_second_brain_foundation.sql", "0011_memory_graph.sql"]) {
    const sql = fs.readFileSync(new URL(`../drizzle/${migration}`, import.meta.url), "utf8");
    for (const statement of sql.split("--> statement-breakpoint")) if (statement.trim()) database.exec(statement);
  }
  return database;
}

function d1Adapter(database) {
  class Statement {
    constructor(sql) { this.sql = sql; this.args = []; }
    bind(...args) { this.args = args; return this; }
    first() { return database.prepare(this.sql).get(...this.args); }
    all() { return { results: database.prepare(this.sql).all(...this.args) }; }
    run() {
      const result = database.prepare(this.sql).run(...this.args);
      return { meta: { changes: Number(result.changes) } };
    }
  }
  return {
    prepare(sql) { return new Statement(sql); },
    async batch(statements) { return statements.map((statement) => statement.run()); },
  };
}

test("memory graph consolidates entities, flags conflicts, and merges exact duplicates", async () => {
  const database = createDatabase();
  const D1 = d1Adapter(database);
  const consolidation = loadConsolidationModule();
  const now = "2026-07-30T00:00:00.000Z";
  const add = (id, detail) => database.prepare(`INSERT INTO memory_records
    (id, workspace_id, kind, title, detail, author, agent, created_at, knowledge_type, allow_direct_reuse,
     requires_refresh, version, memory_type, confidence, importance, access_count)
    VALUES (?, 'w', 'answer', 'Which database does ShareXpace use?', ?, 'Kshing', 'Codex', ?, 'static', 1, 0, 1, 'semantic', .8, .7, 0)`)
    .run(id, detail, now);

  add("m1", "ShareXpace uses Cloudflare D1 and R2.");
  await consolidation.consolidateMemoryRecord(D1, "w", "m1");
  add("m2", "ShareXpace uses PostgreSQL.");
  const conflict = await consolidation.consolidateMemoryRecord(D1, "w", "m2");
  assert.equal(conflict.conflictsFound, 1);
  assert.equal(database.prepare("SELECT COUNT(*) AS count FROM memory_conflicts WHERE status='open'").get().count, 1);
  assert.equal(database.prepare("SELECT allow_direct_reuse FROM memory_records WHERE id='m1'").get().allow_direct_reuse, 0);

  add("m3", "ShareXpace uses Cloudflare D1 and R2.");
  const duplicate = await consolidation.consolidateMemoryRecord(D1, "w", "m3");
  assert.equal(duplicate.duplicatesMerged, 1);
  assert.ok(database.prepare("SELECT superseded_by FROM memory_records WHERE id='m3'").get().superseded_by);
  assert.ok(database.prepare("SELECT COUNT(*) AS count FROM memory_entities").get().count >= 2);
  assert.ok(database.prepare("SELECT COUNT(*) AS count FROM memory_relations").get().count >= 1);
  assert.ok(database.prepare("SELECT COUNT(*) AS count FROM memory_relations WHERE relation_type='uses'").get().count >= 1);

  const signals = await consolidation.retrieveEntitySignals(D1, "w", "Cloudflare D1");
  assert.ok(signals.get("m1") > 0);
});
