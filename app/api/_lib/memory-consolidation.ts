type ConsolidationMemory = {
  id: string;
  title: string;
  detail: string;
  summary: string | null;
  created_at: string;
  superseded_by: string | null;
};

type EntityCandidate = {
  normalizedName: string;
  displayName: string;
  entityType: "person" | "url" | "file" | "project" | "concept";
  mentions: number;
};

const ENTITY_STOP_WORDS = new Set([
  "about", "after", "agent", "answer", "before", "could", "from", "have", "into", "memory", "question",
  "should", "that", "their", "there", "these", "this", "using", "what", "when", "where", "which", "with",
]);

export function normalizeMemorySubject(value: string) {
  return value.toLowerCase().normalize("NFKC").replace(/https?:\/\/\S+/g, " ").replace(/[^a-z0-9\u3400-\u9fff]+/g, " ").replace(/\s+/g, " ").trim();
}

function normalizeEntity(value: string) {
  return value.normalize("NFKC").trim().replace(/^[`'"([{<]+|[`'"\])}>.,:;!?]+$/g, "").toLowerCase();
}

function entityType(value: string): EntityCandidate["entityType"] {
  if (/^https?:\/\//i.test(value)) return "url";
  if (/^@/.test(value)) return "person";
  if (/\.[a-z0-9]{1,8}$/i.test(value)) return "file";
  if (/repo|workspace|project|branch/i.test(value)) return "project";
  return "concept";
}

export function extractEntityCandidates(title: string, detail: string, limit = 12): EntityCandidate[] {
  const text = `${title}\n${detail}`;
  const raw = [
    ...(text.match(/`([^`]{2,80})`/g) ?? []).map((value) => value.slice(1, -1)),
    ...(text.match(/https?:\/\/[^\s)\]}>]+/g) ?? []),
    ...(text.match(/@[A-Za-z0-9_.-]{2,40}/g) ?? []),
    ...(text.match(/\b[A-Za-z][A-Za-z0-9_.:/-]{2,60}\b/g) ?? []),
    ...(title.length >= 2 && title.length <= 80 ? [title] : []),
  ];
  const counts = new Map<string, EntityCandidate>();
  for (const displayName of raw) {
    const normalizedName = normalizeEntity(displayName);
    if (normalizedName.length < 2 || normalizedName.length > 100 || ENTITY_STOP_WORDS.has(normalizedName)) continue;
    const existing = counts.get(normalizedName);
    if (existing) existing.mentions += 1;
    else counts.set(normalizedName, { normalizedName, displayName: displayName.trim().slice(0, 120), entityType: entityType(displayName), mentions: 1 });
  }
  return [...counts.values()].sort((a, b) => b.mentions - a.mentions || a.normalizedName.localeCompare(b.normalizedName)).slice(0, limit);
}

async function upsertEntities(DB: D1Database, workspaceId: string, memory: ConsolidationMemory) {
  const candidates = extractEntityCandidates(memory.title, memory.summary ?? memory.detail);
  const now = new Date().toISOString();
  const entities: Array<{ id: string; candidate: EntityCandidate }> = [];
  for (const candidate of candidates) {
    const existing = await DB.prepare("SELECT id FROM memory_entities WHERE workspace_id = ? AND normalized_name = ? LIMIT 1")
      .bind(workspaceId, candidate.normalizedName).first<{ id: string }>();
    const entityId = existing?.id ?? crypto.randomUUID();
    if (existing) {
      await DB.prepare("UPDATE memory_entities SET mention_count = mention_count + ?, last_seen_at = ?, display_name = ? WHERE id = ? AND workspace_id = ?")
        .bind(candidate.mentions, now, candidate.displayName, entityId, workspaceId).run();
    } else {
      await DB.prepare(`INSERT INTO memory_entities
        (id, workspace_id, normalized_name, display_name, entity_type, mention_count, first_seen_at, last_seen_at, metadata_json)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL)`)
        .bind(entityId, workspaceId, candidate.normalizedName, candidate.displayName, candidate.entityType, candidate.mentions, memory.created_at, now).run();
    }
    await DB.prepare(`INSERT OR REPLACE INTO memory_entity_links
      (memory_id, entity_id, workspace_id, relevance, mention_count, created_at) VALUES (?, ?, ?, ?, ?, ?)`)
      .bind(memory.id, entityId, workspaceId, Math.min(1, 0.45 + candidate.mentions * 0.1), candidate.mentions, now).run();
    entities.push({ id: entityId, candidate });
  }
  return entities;
}

function relationBetween(memory: ConsolidationMemory, left: EntityCandidate, right: EntityCandidate) {
  const text = `${memory.title} ${memory.summary ?? memory.detail}`.toLowerCase();
  const leftAt = text.indexOf(left.normalizedName);
  const rightAt = text.indexOf(right.normalizedName);
  if (leftAt < 0 || rightAt < 0 || leftAt === rightAt) return null;
  const sourceIsLeft = leftAt < rightAt;
  const start = sourceIsLeft ? leftAt + left.normalizedName.length : rightAt + right.normalizedName.length;
  const end = sourceIsLeft ? rightAt : leftAt;
  const bridge = text.slice(start, end).slice(0, 80);
  const relationType = /depend|require|需要|依賴/.test(bridge) ? "depends_on"
    : /use|using|採用|使用/.test(bridge) ? "uses"
      : /create|build|建立|創建/.test(bridge) ? "created"
        : /part of|belong|屬於|包含於/.test(bridge) ? "part_of"
          : /replace|supersed|取代|替代/.test(bridge) ? "supersedes"
            : null;
  return relationType ? { relationType, sourceIsLeft } : null;
}

async function upsertRelations(DB: D1Database, workspaceId: string, memory: ConsolidationMemory, entities: Array<{ id: string; candidate: EntityCandidate }>) {
  const now = new Date().toISOString();
  let count = 0;
  for (let left = 0; left < Math.min(entities.length, 6); left += 1) {
    for (let right = left + 1; right < Math.min(entities.length, 6); right += 1) {
      const inferred = relationBetween(memory, entities[left].candidate, entities[right].candidate);
      const defaultFromId = entities[left].id < entities[right].id ? entities[left].id : entities[right].id;
      const defaultToId = defaultFromId === entities[left].id ? entities[right].id : entities[left].id;
      const fromId = inferred ? (inferred.sourceIsLeft ? entities[left].id : entities[right].id) : defaultFromId;
      const toId = inferred ? (inferred.sourceIsLeft ? entities[right].id : entities[left].id) : defaultToId;
      const relationType = inferred?.relationType ?? "co_occurs_with";
      const initialConfidence = inferred ? 0.72 : 0.55;
      const existing = await DB.prepare(`SELECT id FROM memory_relations
        WHERE workspace_id = ? AND from_entity_id = ? AND relation_type = ? AND to_entity_id = ? LIMIT 1`)
        .bind(workspaceId, fromId, relationType, toId).first<{ id: string }>();
      if (existing) {
        await DB.prepare("UPDATE memory_relations SET evidence_count = evidence_count + 1, confidence = MIN(0.95, confidence + 0.05), last_seen_at = ? WHERE id = ?")
          .bind(now, existing.id).run();
      } else {
        await DB.prepare(`INSERT INTO memory_relations
          (id, workspace_id, from_entity_id, relation_type, to_entity_id, confidence, evidence_count, first_seen_at, last_seen_at)
          VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)`)
          .bind(crypto.randomUUID(), workspaceId, fromId, relationType, toId, initialConfidence, now, now).run();
      }
      count += 1;
    }
  }
  return count;
}

async function mergeOrFlag(DB: D1Database, workspaceId: string, memory: ConsolidationMemory, excludeMemoryId?: string | null) {
  const subjectKey = normalizeMemorySubject(memory.title);
  if (!subjectKey) return { duplicatesMerged: 0, conflictsFound: 0 };
  const recent = (await DB.prepare(`SELECT id, title, detail, summary, created_at, superseded_by FROM memory_records
    WHERE workspace_id = ? AND id <> ? AND kind = 'answer' AND superseded_by IS NULL ORDER BY created_at DESC LIMIT 100`)
    .bind(workspaceId, memory.id).all<ConsolidationMemory>()).results;
  const related = recent.filter((candidate) => candidate.id !== excludeMemoryId && normalizeMemorySubject(candidate.title) === subjectKey);
  if (!related.length) return { duplicatesMerged: 0, conflictsFound: 0 };
  const duplicate = related.find((candidate) => normalizeMemorySubject(candidate.detail) === normalizeMemorySubject(memory.detail));
  if (duplicate) {
    await DB.batch([
      DB.prepare("UPDATE memory_records SET superseded_by = ?, allow_direct_reuse = 0 WHERE id = ? AND workspace_id = ?").bind(duplicate.id, memory.id, workspaceId),
      DB.prepare("UPDATE answer_cache SET record_id = ? WHERE workspace_id = ? AND record_id = ?").bind(duplicate.id, workspaceId, memory.id),
      DB.prepare(`INSERT OR IGNORE INTO memory_sources (memory_id, event_id, workspace_id, relation, created_at)
        SELECT ?, event_id, workspace_id, 'merged_from', ? FROM memory_sources WHERE workspace_id = ? AND memory_id = ?`)
        .bind(duplicate.id, new Date().toISOString(), workspaceId, memory.id),
    ]);
    return { duplicatesMerged: 1, conflictsFound: 0 };
  }
  const conflict = related[0];
  const pair = [conflict.id, memory.id].sort();
  const now = new Date().toISOString();
  await DB.batch([
    DB.prepare(`INSERT OR IGNORE INTO memory_conflicts
      (id, workspace_id, subject_key, left_memory_id, right_memory_id, status, reason, created_at, resolved_at, resolution_memory_id)
      VALUES (?, ?, ?, ?, ?, 'open', 'Same normalized subject has materially different answers.', ?, NULL, NULL)`)
      .bind(crypto.randomUUID(), workspaceId, subjectKey, pair[0], pair[1], now),
    DB.prepare("UPDATE memory_records SET requires_refresh = 1, allow_direct_reuse = 0 WHERE workspace_id = ? AND id IN (?, ?)")
      .bind(workspaceId, pair[0], pair[1]),
  ]);
  return { duplicatesMerged: 0, conflictsFound: 1 };
}

export async function consolidateMemoryRecord(DB: D1Database, workspaceId: string, memoryId: string, options?: { excludeMemoryId?: string | null }) {
  const startedAt = new Date().toISOString();
  const runId = crypto.randomUUID();
  await DB.prepare(`INSERT INTO consolidation_runs
    (id, workspace_id, trigger_memory_id, status, entities_upserted, relations_upserted, duplicates_merged, conflicts_found, error, started_at, completed_at)
    VALUES (?, ?, ?, 'running', 0, 0, 0, 0, NULL, ?, NULL)`)
    .bind(runId, workspaceId, memoryId, startedAt).run();
  try {
    const memory = await DB.prepare("SELECT id, title, detail, summary, created_at, superseded_by FROM memory_records WHERE id = ? AND workspace_id = ?")
      .bind(memoryId, workspaceId).first<ConsolidationMemory>();
    if (!memory) throw new Error("Memory record not found for consolidation.");
    const entities = await upsertEntities(DB, workspaceId, memory);
    const relationsUpserted = await upsertRelations(DB, workspaceId, memory, entities);
    const merge = await mergeOrFlag(DB, workspaceId, memory, options?.excludeMemoryId);
    const completedAt = new Date().toISOString();
    await DB.prepare(`UPDATE consolidation_runs SET status = 'completed', entities_upserted = ?, relations_upserted = ?,
      duplicates_merged = ?, conflicts_found = ?, completed_at = ? WHERE id = ?`)
      .bind(entities.length, relationsUpserted, merge.duplicatesMerged, merge.conflictsFound, completedAt, runId).run();
    return { runId, status: "completed" as const, entitiesUpserted: entities.length, relationsUpserted, ...merge, completedAt };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown consolidation error.";
    await DB.prepare("UPDATE consolidation_runs SET status = 'failed', error = ?, completed_at = ? WHERE id = ?")
      .bind(message.slice(0, 1000), new Date().toISOString(), runId).run();
    throw error;
  }
}

export async function retrieveEntitySignals(DB: D1Database, workspaceId: string, question: string) {
  const candidates = extractEntityCandidates(question, "", 8);
  const scores = new Map<string, number>();
  for (const candidate of candidates) {
    const rows = await DB.prepare(`SELECT memory_entity_links.memory_id, memory_entity_links.relevance
      FROM memory_entities JOIN memory_entity_links ON memory_entity_links.entity_id = memory_entities.id
      WHERE memory_entities.workspace_id = ? AND memory_entities.normalized_name = ?`)
      .bind(workspaceId, candidate.normalizedName).all<{ memory_id: string; relevance: number }>();
    for (const row of rows.results) scores.set(row.memory_id, Math.min(1, (scores.get(row.memory_id) ?? 0) + row.relevance * 0.5));
  }
  return scores;
}

export async function consolidateWorkspaceBatch(DB: D1Database, workspaceId: string, limit = 25) {
  const boundedLimit = Math.min(Math.max(Math.round(limit), 1), 100);
  const memories = await DB.prepare(`SELECT memory_records.id FROM memory_records
    WHERE memory_records.workspace_id = ? AND memory_records.superseded_by IS NULL
      AND NOT EXISTS (
        SELECT 1 FROM consolidation_runs
        WHERE consolidation_runs.workspace_id = memory_records.workspace_id
          AND consolidation_runs.trigger_memory_id = memory_records.id
          AND consolidation_runs.status = 'completed'
      )
    ORDER BY memory_records.created_at ASC LIMIT ?`)
    .bind(workspaceId, boundedLimit).all<{ id: string }>();
  const results = [];
  for (const memory of memories.results) results.push(await consolidateMemoryRecord(DB, workspaceId, memory.id));
  const remaining = await DB.prepare(`SELECT COUNT(*) AS count FROM memory_records
    WHERE memory_records.workspace_id = ? AND memory_records.superseded_by IS NULL
      AND NOT EXISTS (
        SELECT 1 FROM consolidation_runs
        WHERE consolidation_runs.workspace_id = memory_records.workspace_id
          AND consolidation_runs.trigger_memory_id = memory_records.id
          AND consolidation_runs.status = 'completed'
      )`).bind(workspaceId).first<{ count: number }>();
  return {
    processed: results.length,
    remaining: remaining?.count ?? 0,
    entitiesUpserted: results.reduce((sum, result) => sum + result.entitiesUpserted, 0),
    relationsUpserted: results.reduce((sum, result) => sum + result.relationsUpserted, 0),
    duplicatesMerged: results.reduce((sum, result) => sum + result.duplicatesMerged, 0),
    conflictsFound: results.reduce((sum, result) => sum + result.conflictsFound, 0),
    runs: results,
  };
}
