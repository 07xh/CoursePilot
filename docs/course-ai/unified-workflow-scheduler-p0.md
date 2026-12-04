# Unified workflow scheduler: implementation baseline

## Current implementation inventory

The application already has several useful pieces. The scheduler work must consolidate their contracts rather than replace their execution logic wholesale.

| Existing component | Current responsibility | Integration constraint |
|---|---|---|
| `jobs.rs` / `processing_jobs` | Persistent per-video pipeline stage state and `job:update` events | Preserve existing rows, IDs, status values, and UI event compatibility |
| `pipeline/mod.rs::ProcessingTasks` | Owns active video pipeline task handles, run IDs, and the independently spawned slide branch | Cancellation must continue to stop both the main task and slide branch |
| `pipeline/mod.rs::ProcessingGate` | FIFO admission control for concurrent video processing | Keep FIFO ordering and the current concurrency setting |
| `commands/courses.rs::AppState` cancellation registry | Shared request-ID cancellation flags | Reuse the existing registry for AI, RAG, review-book, and assistant tasks |
| `commands/ai.rs` | Per-video/per-task duplicate prevention for manual AI generation | Preserve the current idempotency key semantics |
| `commands/rag.rs`, `commands/review_book.rs`, `commands/assistant.rs` | Background execution with cancellation and task-specific event streams | Preserve current event names until a compatibility adapter is available |

## P0 delivered in this branch

- `workflow.rs` defines the canonical processing-stage catalogue and dependency graph.
- The graph records the existing parallel branches: crop → audio → ASR and crop → slides → OCR; chapter generation joins the two branches.
- `jobs::STAGES` now references the canonical catalogue instead of maintaining a second list.
- Unit tests cover dependency waves, readiness, failed prerequisites, intentional cancellation, and database status parsing.

This P0 is a graph/catalogue foundation, not yet a replacement runtime scheduler.

## P3 runtime integration now implemented in the stacked branch

- Video processing now registers under the stable `workflow:video:<video_id>` key in the shared `AppState` task registry.
- The registry token is reused by the slides child branch; an `Arc<TaskRegistration>` keeps the task visible until both the main workflow and slides branch release it.
- Queue visibility and `is_processing` now read active video IDs from the shared registry. `ProcessingTasks` remains only the owner of task/abort handles needed for bounded cancellation.
- `jobs::start` now checks the canonical dependency graph against persisted sibling-stage statuses before allowing a stage to run.
- Slide extraction, slide OCR, crop, and AI follow-up callers handle dependency rejection rather than proceeding with work whose prerequisites are not settled.
- Tests cover dependency enforcement, stable video task identity, active-video enumeration, and registration lifetime across parallel branches.

This is runtime dependency enforcement, not yet a fully dynamic worker-pool scheduler. The existing FIFO `ProcessingGate` remains the resource admission mechanism for whole-video processing, and the current orchestration still explicitly starts the two media branches and then the AI follow-up sequence.

## Remaining scheduler gaps

1. Active-task metadata is not represented by one shared contract. Video processing owns task handles in `ProcessingTasks`; the other long-running commands use the shared cancellation registry.
2. Persistent `processing_jobs` records only the video-processing stages. Manual AI generation, RAG requests, and course review-book generation do not share the same durable task history.
3. The dependency graph currently describes readiness and is tested independently; the specialised pipeline still executes its stages in its existing orchestration code.
4. Progress is exposed through multiple event formats. Existing front-end listeners must not break during migration.

## Target architecture

### 1. Workflow identity and metadata

Introduce a typed task identity with:
- stable task ID and idempotency key;
- scope: course, video, content asset, or request;
- workflow kind: ingest, transcribe, OCR, AI artifact, retrieval, review;
- stage, status, progress, message, timestamps;
- parent/child relationship and dependency IDs;
- cancellation token ownership.

Use the existing `AppState` cancellation registry as the initial cancellation primitive. Do not create a second independent cancellation map.

### 2. Coordinator and resource admission

A single `WorkflowCoordinator` should own task registration, duplicate rejection, lifecycle transitions, cancellation, and event publication. Resource admission should be separate from task identity:
- CPU/media decoding;
- local ASR/GPU;
- OCR;
- remote LLM requests.

The current FIFO `ProcessingGate` is the behavioural reference. Preserve its cancellation and slot-release guarantees before generalising it.

### 3. Persistence and compatibility

Do not immediately replace `processing_jobs` or rewrite historical rows. First add an adapter that maps current video-stage records into the workflow task contract. Any new durable records require a migration with:
- idempotent backfill;
- restart recovery;
- no deletion of old job history;
- compatibility with existing `job:update` listeners.

A schema migration should only be introduced once the read/write mapping and recovery semantics have tests.

### 4. Unified content exchange

The content contract from PR #15 and the video/transcript adapter from PR #16 are separate dependencies:
- PR #15 introduces source-neutral asset, unit, location, and evidence types.
- PR #16 adapts existing video, transcript, and slide OCR rows into that contract.

Review and merge them in dependency order only after their own CI passes. Keep the Windows and Android jobs in the existing build-check workflow; Linux-only CI is not an acceptable substitute for the repository's current validation.

### 5. Learning workflow

The target graph is:

```text
source import
  → content adapter
  → transcript / ASR / slide OCR / document extraction
  → normalized content snapshot
  → chapters and notes
  → validation and provenance registration
  → semantic index and RAG
  → quizzes and review materials
  → learning feedback and spaced review
```

Each stage consumes typed content and emits a versioned artifact with provenance. A changed source invalidates only downstream artifacts whose input fingerprint changed.

## Acceptance gates

- Duplicate requests with the same idempotency key are rejected or joined deterministically.
- Different videos can proceed concurrently within resource limits.
- Canceling a video pipeline stops both the main branch and slide branch and releases its slot.
- Canceling AI, RAG, assistant, or review-book work releases the same shared task registration exactly once.
- App restart recovers interrupted durable work without reporting false success.
- Legacy event listeners and persisted `processing_jobs` history remain compatible.
- CI retains frontend, Windows, and Android validation; Rust tests pass on the supported CI runners.
