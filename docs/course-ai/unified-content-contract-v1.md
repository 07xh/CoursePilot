# Unified Course Content Contract v1

Status: foundation contract; not yet wired into persistence or UI.

## Why this boundary exists

CoursePilot already has working, specialized paths for local/Bilibili media, audio transcription, subtitle handling, slide extraction/OCR, handouts, RAG, notes, concepts, quizzes, and review. These capabilities should not be reimplemented for every new source.

The current processing orchestrator is still centered on a `Video` row. The next generalization step is therefore not to create a second AI pipeline, but to normalize source-specific imports into a stable content contract and route shared processors by modality.

## Contract layers

1. **Source adapter** — resolves platform/local identity and imports bytes or metadata. Examples: `bilibili`, `youtube`, `local_file`, `pdf`.
2. **Content asset** — one course-owned source object with a stable `asset_id`, modality, title, source descriptor, and optional content hash.
3. **Content unit** — text-bearing output with a typed kind and source location. Transcript/subtitle units can carry time ranges; slide/document units can carry page numbers; both may carry a section path.
4. **Evidence reference** — a pointer from generated answers and study artifacts back to a source unit and its original location.

The Rust types live in `pipeline/content_model.rs`. They are versioned and serde-compatible. Validation rejects unsupported contract versions, empty identities/text, invalid time ranges, and zero-based page numbers.

## Shared processing graph

```text
source adapter
   -> ContentAsset
   -> modality router
       -> audio: ASR / subtitle normalization
       -> video: frame & slide extraction / OCR
       -> document: page extraction / OCR
       -> text: normalization
   -> ContentUnit[]
   -> shared RAG / concept extraction / notes / quiz / review
   -> EvidenceRef[] in generated answers
```

Source adapters must not own summarization, question generation, RAG, or review logic. Those remain shared course capabilities.

## Migration constraints

- This PR adds only a typed contract and unit tests. It does not migrate the existing `videos`, `transcripts`, or `slides` tables.
- Existing Tauri commands and UI remain unchanged.
- No source is treated as successfully processed merely because it was normalized.
- A later persistence migration must be additive, preserve existing video IDs and data, and include an idempotent backfill.
- A later pipeline router must declare supported capabilities per platform; unsupported stages are skipped explicitly, not reported as successful.
- Evidence must retain time/page provenance. A generated explanation without a resolvable source reference must not be presented as cited.

## Acceptance for this foundation

- Stable JSON round-trip for the asset contract.
- Validation for source identity, text units, time ranges, and page numbers.
- Unit tests pass on Linux, Windows, and Android/iOS-compatible Rust targets.
- No runtime dependency or database migration is introduced.


## First live adapter: existing videos and transcripts

The first adapter now maps the current `Video` and `TranscriptSegment` Rust models into the v1 contract without changing the database or existing processing path:

- Existing video IDs are preserved as `asset_id`; course IDs and titles are copied from the legacy row.
- Known source types normalize to stable adapter keys: `bilibili`, `local_file`, `youtube`, or `remote_url`.
- Existing provider IDs are extracted only for recognized Bilibili and YouTube URL shapes. The original URI remains authoritative.
- Transcript rows become timestamped `ContentUnit` values. Their unit IDs include the existing transcript row ID; segment order, subtitle language, and time range are retained.
- Foreign-video rows, negative segment indices, invalid time ranges, and blank transcript text are rejected.
- The adapter is read-only. It does not write a second copy of the content, migrate tables, or claim that downstream RAG / notes / quizzes have already been rewired.
- Existing slide OCR rows also normalize to `slide_text` units. The adapter converts the legacy zero-based `page_no` to the contract's one-based `page_number`, preserves the slide's video time range, and omits pages with no recognized text instead of inventing content.
- Slide rows are sorted deterministically and checked for video ownership, page-number range, and valid timestamps.


The adapter is covered by deterministic unit tests for source normalization, stable IDs, ordering, timestamp provenance, and invalid-input rejection. The next adapter can target slide OCR or PDF text using the same asset/unit/evidence contract.

## Snapshot and evidence integrity

The in-memory `ContentSnapshot` groups one validated asset with its normalized units. It enforces asset ownership and unique unit IDs. A citation can be created only by resolving an existing unit through `evidence_for_unit`; `resolve_evidence` rejects unknown units, cross-asset pointers, and time/page locations that differ from the stored source unit. This prevents a consumer from turning a fabricated timestamp or page number into a valid-looking citation.

