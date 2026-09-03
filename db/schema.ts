import { index, integer, primaryKey, real, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

export const workspaces = sqliteTable("workspaces", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  createdBy: text("created_by").notNull(),
  createdAt: text("created_at").notNull(),
});

export const memoryRecords = sqliteTable("memory_records", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id").notNull(),
  kind: text("kind").notNull(),
  title: text("title").notNull(),
  detail: text("detail").notNull(),
  author: text("author").notNull(),
  agent: text("agent").notNull(),
  model: text("model"),
  tokenCount: integer("token_count").notNull().default(0),
  createdAt: text("created_at").notNull(),
  knowledgeType: text("knowledge_type").notNull().default("dynamic"),
  expiresAt: text("expires_at"),
  generatedAt: text("generated_at"),
  allowDirectReuse: integer("allow_direct_reuse").notNull().default(1),
  requiresRefresh: integer("requires_refresh").notNull().default(0),
  supersededBy: text("superseded_by"),
  sourceUrl: text("source_url"),
  summary: text("summary"),
  recordVersion: integer("version").notNull().default(1),
  memoryType: text("memory_type").notNull().default("semantic"),
  confidence: real("confidence").notNull().default(0.7),
  importance: real("importance").notNull().default(0.5),
  effectiveFrom: text("effective_from"),
  effectiveTo: text("effective_to"),
  lastConfirmedAt: text("last_confirmed_at"),
  lastAccessedAt: text("last_accessed_at"),
  accessCount: integer("access_count").notNull().default(0),
});

export const workspaceEvents = sqliteTable("workspace_events", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id").notNull(),
  actor: text("actor").notNull(),
  eventType: text("event_type").notNull(),
  content: text("content").notNull(),
  sourceType: text("source_type").notNull(),
  sourceId: text("source_id"),
  contentHash: text("content_hash").notNull(),
  metadataJson: text("metadata_json"),
  occurredAt: text("occurred_at").notNull(),
  createdAt: text("created_at").notNull(),
}, (table) => [
  index("workspace_events_workspace_time_idx").on(table.workspaceId, table.occurredAt),
  index("workspace_events_workspace_source_idx").on(table.workspaceId, table.sourceType, table.sourceId),
  index("workspace_events_workspace_hash_idx").on(table.workspaceId, table.contentHash),
]);

export const memorySources = sqliteTable("memory_sources", {
  memoryId: text("memory_id").notNull(),
  eventId: text("event_id").notNull(),
  workspaceId: text("workspace_id").notNull(),
  relation: text("relation").notNull().default("derived_from"),
  createdAt: text("created_at").notNull(),
}, (table) => [
  primaryKey({ columns: [table.memoryId, table.eventId] }),
  index("memory_sources_workspace_event_idx").on(table.workspaceId, table.eventId),
]);

export const memoryEntities = sqliteTable("memory_entities", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id").notNull(),
  normalizedName: text("normalized_name").notNull(),
  displayName: text("display_name").notNull(),
  entityType: text("entity_type").notNull().default("concept"),
  mentionCount: integer("mention_count").notNull().default(1),
  firstSeenAt: text("first_seen_at").notNull(),
  lastSeenAt: text("last_seen_at").notNull(),
  metadataJson: text("metadata_json"),
}, (table) => [
  uniqueIndex("memory_entities_workspace_name_idx").on(table.workspaceId, table.normalizedName),
]);

export const memoryEntityLinks = sqliteTable("memory_entity_links", {
  memoryId: text("memory_id").notNull(),
  entityId: text("entity_id").notNull(),
  workspaceId: text("workspace_id").notNull(),
  relevance: real("relevance").notNull().default(0.5),
  mentionCount: integer("mention_count").notNull().default(1),
  createdAt: text("created_at").notNull(),
}, (table) => [
  primaryKey({ columns: [table.memoryId, table.entityId] }),
  index("memory_entity_links_workspace_entity_idx").on(table.workspaceId, table.entityId),
]);

export const memoryRelations = sqliteTable("memory_relations", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id").notNull(),
  fromEntityId: text("from_entity_id").notNull(),
  relationType: text("relation_type").notNull(),
  toEntityId: text("to_entity_id").notNull(),
  confidence: real("confidence").notNull().default(0.5),
  evidenceCount: integer("evidence_count").notNull().default(1),
  firstSeenAt: text("first_seen_at").notNull(),
  lastSeenAt: text("last_seen_at").notNull(),
}, (table) => [
  index("memory_relations_workspace_from_idx").on(table.workspaceId, table.fromEntityId),
  index("memory_relations_workspace_to_idx").on(table.workspaceId, table.toEntityId),
  uniqueIndex("memory_relations_workspace_edge_idx").on(table.workspaceId, table.fromEntityId, table.relationType, table.toEntityId),
]);

export const memoryConflicts = sqliteTable("memory_conflicts", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id").notNull(),
  subjectKey: text("subject_key").notNull(),
  leftMemoryId: text("left_memory_id").notNull(),
  rightMemoryId: text("right_memory_id").notNull(),
  status: text("status").notNull().default("open"),
  reason: text("reason").notNull(),
  createdAt: text("created_at").notNull(),
  resolvedAt: text("resolved_at"),
  resolutionMemoryId: text("resolution_memory_id"),
}, (table) => [
  index("memory_conflicts_workspace_subject_idx").on(table.workspaceId, table.subjectKey),
  uniqueIndex("memory_conflicts_workspace_pair_idx").on(table.workspaceId, table.leftMemoryId, table.rightMemoryId),
]);

export const consolidationRuns = sqliteTable("consolidation_runs", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id").notNull(),
  triggerMemoryId: text("trigger_memory_id"),
  status: text("status").notNull(),
  entitiesUpserted: integer("entities_upserted").notNull().default(0),
  relationsUpserted: integer("relations_upserted").notNull().default(0),
  duplicatesMerged: integer("duplicates_merged").notNull().default(0),
  conflictsFound: integer("conflicts_found").notNull().default(0),
  error: text("error"),
  startedAt: text("started_at").notNull(),
  completedAt: text("completed_at"),
}, (table) => [index("consolidation_runs_workspace_time_idx").on(table.workspaceId, table.startedAt)]);

export const reuseEvents = sqliteTable("reuse_events", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id").notNull(),
  recordId: text("record_id").notNull(),
  question: text("question").notNull(),
  savedTokens: integer("saved_tokens").notNull(),
  actor: text("actor").notNull(),
  createdAt: text("created_at").notNull(),
});

export const workspaceFiles = sqliteTable("workspace_files", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id").notNull(),
  name: text("name").notNull(),
  contentType: text("content_type").notNull(),
  size: integer("size").notNull(),
  objectKey: text("object_key").notNull(),
  author: text("author").notNull(),
  createdAt: text("created_at").notNull(),
  contentHash: text("content_hash"),
  processingStatus: text("processing_status").notNull().default("pending"),
  processingError: text("processing_error"),
  extractedTextLength: integer("extracted_text_length").notNull().default(0),
  chunkCount: integer("chunk_count").notNull().default(0),
  embeddedChunkCount: integer("embedded_chunk_count").notNull().default(0),
  processedAt: text("processed_at"),
});

export const documentChunks = sqliteTable("document_chunks", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id").notNull(),
  fileId: text("file_id").notNull(),
  fileName: text("file_name").notNull(),
  chunkIndex: integer("chunk_index").notNull(),
  content: text("content").notNull(),
  tokenCount: integer("token_count").notNull().default(0),
  charStart: integer("char_start").notNull(),
  charEnd: integer("char_end").notNull(),
  createdAt: text("created_at").notNull(),
}, (table) => [index("document_chunks_workspace_file_idx").on(table.workspaceId, table.fileId)]);

export const documentChunkEmbeddings = sqliteTable("document_chunk_embeddings", {
  chunkId: text("chunk_id").primaryKey(),
  workspaceId: text("workspace_id").notNull(),
  model: text("model").notNull(),
  dimensions: integer("dimensions").notNull(),
  embeddingJson: text("embedding_json").notNull(),
  createdAt: text("created_at").notNull(),
}, (table) => [index("document_chunk_embeddings_workspace_model_idx").on(table.workspaceId, table.model, table.dimensions)]);

export const answerCache = sqliteTable("answer_cache", {
  workspaceId: text("workspace_id").notNull(),
  questionFingerprint: text("question_fingerprint").notNull(),
  recordId: text("record_id").notNull(),
  createdAt: text("created_at").notNull(),
}, (table) => [primaryKey({ columns: [table.workspaceId, table.questionFingerprint] })]);

export const workspaceCacheState = sqliteTable("workspace_cache_state", {
  workspaceId: text("workspace_id").primaryKey(),
  knowledgeVersion: integer("knowledge_version").notNull().default(1),
  updatedAt: text("updated_at").notNull(),
});

export const modelCalls = sqliteTable("model_calls", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id").notNull(),
  promptCacheKey: text("prompt_cache_key").notNull(),
  knowledgeVersion: integer("knowledge_version").notNull(),
  inputTokens: integer("input_tokens").notNull().default(0),
  cachedTokens: integer("cached_tokens").notNull().default(0),
  cacheWriteTokens: integer("cache_write_tokens").notNull().default(0),
  outputTokens: integer("output_tokens").notNull().default(0),
  createdAt: text("created_at").notNull(),
});

export const chatMessages = sqliteTable("chat_messages", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id").notNull(),
  author: text("author").notNull(),
  messageType: text("message_type").notNull(),
  content: text("content").notNull(),
  agent: text("agent"),
  model: text("model"),
  billingMode: text("billing_mode"),
  taskStatus: text("task_status"),
  sourceMessageId: text("source_message_id"),
  createdAt: text("created_at").notNull(),
});

export const recordEmbeddings = sqliteTable("record_embeddings", {
  recordId: text("record_id").primaryKey(),
  workspaceId: text("workspace_id").notNull(),
  model: text("model").notNull(),
  dimensions: integer("dimensions").notNull(),
  embeddingJson: text("embedding_json").notNull(),
  createdAt: text("created_at").notNull(),
});

export const routingEvents = sqliteTable("routing_events", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id").notNull(),
  route: text("route").notNull(),
  action: text("action").notNull(),
  similarity: real("similarity").notNull().default(0),
  actualCachedTokens: integer("actual_cached_tokens").notNull().default(0),
  estimatedTokensSaved: integer("estimated_tokens_saved").notNull().default(0),
  recordId: text("record_id"),
  createdAt: text("created_at").notNull(),
});

export const tokenEstimates = sqliteTable("token_estimates", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id").notNull(),
  actor: text("actor").notNull(),
  questionFingerprint: text("question_fingerprint").notNull(),
  operation: text("operation").notNull(),
  route: text("route").notNull(),
  model: text("model").notNull(),
  recordId: text("record_id"),
  estimatedInputTokens: integer("estimated_input_tokens").notNull().default(0),
  maxOutputTokens: integer("max_output_tokens").notNull().default(0),
  estimatedSavedTokens: integer("estimated_saved_tokens").notNull().default(0),
  retrievalInputTokens: integer("retrieval_input_tokens").notNull().default(0),
  createdAt: text("created_at").notNull(),
  expiresAt: text("expires_at").notNull(),
  claimedAt: text("claimed_at"),
  consumedAt: text("consumed_at"),
  actualInputTokens: integer("actual_input_tokens"),
  actualOutputTokens: integer("actual_output_tokens"),
  actualTotalTokens: integer("actual_total_tokens"),
  actualCachedTokens: integer("actual_cached_tokens"),
  actualRetrievalInputTokens: integer("actual_retrieval_input_tokens"),
});

export const mcpEvents = sqliteTable("mcp_events", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id").notNull(),
  actor: text("actor").notNull(),
  clientName: text("client_name").notNull(),
  method: text("method").notNull(),
  toolName: text("tool_name"),
  success: integer("success").notNull().default(1),
  route: text("route"),
  createdAt: text("created_at").notNull(),
});
