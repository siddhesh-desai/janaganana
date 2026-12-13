# Conversation Interview: Sarvam STT + Gemini

Status: implementation proposal; no feature code or infrastructure has been added.
Prepared: 9 December 2026.

## 1. Outcome and scope

Add a fourth interview mode, **Conversation Interview**, at `/interview/conversation`. An interviewer and respondent share a device, start its microphone, and have a natural conversation. The application captures answers in any order, fills a draft as transcription completes, and asks for missing or unclear information after the conversation ends.

Use **Sarvam for speech-to-text** and **Gemini for structured extraction**. The first version supports the application's active English and Hindi languages, including Hindi-English mixed speech. Existing Self voice, Assisted voice, and Form entry continue to work without cloud credentials.

The first release is an interviewer-led assistant: the humans conduct the interview; the application listens and prepares the record. It does not need to speak during the conversation. Optional end-of-interview read-aloud can reuse browser TTS after capture has stopped.

### Included

- Continuous microphone capture with deliberate start, pause, resume, and finish controls.
- Durable upload and processing, with visible progress and recoverable failures.
- Incremental transcription and multi-field extraction.
- Household-member identification proposals and explicit resolution of ambiguity.
- Exact transcript evidence, timestamps, corrections, and editable draft values.
- A final queue for missing fields, conflicts, unclear identities, and invalid answers.
- Existing applicability rules, validation, manual review, and JSON/CSV export.

### Deferred

- An autonomous speaking interviewer, interruptions, and conversational TTS.
- Subsecond updates, WebRTC, and continuous provider WebSocket connections.
- Guaranteed recording while a mobile browser is backgrounded or its screen is locked.
- Fully offline transcription, cross-device handoff, arbitrary new languages, or official census submission.
- A general form builder or a production identity-management product.

## 2. Repository baseline and integration constraints

The current application uses Next.js 16, React 19, TypeScript, Zod, and Vitest. There is no application database, audio recording backend, or LLM integration. Browser speech recognition produces text for a local rule parser; drafts live in local storage.

| Existing location | Relevant behavior | Planned use |
| --- | --- | --- |
| `lib/interview-mode.ts` | Three mode IDs and descriptions | Add `conversation` and localized descriptions |
| `components/setup-wizard.tsx` | Language, survey, mode, voice capability checks | Gate Conversation on microphone capture and backend readiness, independently of Web Speech API and TTS |
| `app/(survey)/interview/[mode]/page.tsx` | Mode validation and static parameter generation | Include the fourth mode without a competing route |
| `components/survey-app.tsx` | Shared application shell, draft state, review, edits | Mount a separate conversation controller and route its mutations through server APIs |
| `lib/engine/extract.ts` | `ExtractionProvider` proposes patches for an active target | Keep existing parser; add a conversation-specific multi-target contract |
| `lib/engine/session.ts` | `applyTurn`, `prepareRepeatRecords`, `problems`, `progress`, `complete` | Reuse deterministic validation and completion rules |
| `lib/survey/census-rules.ts` and related modules | Applicability, date/number rules, derived answers | Remain the authority for normalization, skips, and derivations |
| `lib/storage.ts` | Browser-local draft, schema validation | Preserve old modes and migrate compatible evidence; cache Conversation metadata separately |
| `lib/engine/export.ts` | Deliberate completion before export, synthetic-data marker | Extend provenance compatibly; retain fictional-data marker for this release |

Important constraints to address explicitly:

1. `applyTurn` accepts transcripts of at most **4,000 characters**, at most **100 patches**, and at most **1,000 processed turns**. History retains at most **100 snapshots**. A whole interview cannot be treated as one turn, and snapshot history is not a durable audit log.
2. Updates are atomic: one invalid patch or unresolved conflict currently prevents the entire turn from applying. Validate proposals individually, group safe proposals into bounded transactions, and queue the rest without changing this behavior for old modes.
3. Exact evidence substring checks establish traceability, not factual correctness. Question/example filtering and person attribution need additional checks and human review.
4. A model-supplied `correction: true` can currently bypass conflict detection. The conversation adapter must never trust that flag directly; existing-value changes require a controlled correction transaction.
5. Population Enumeration uses repeatable member records and a `memberCount` constraint. Do not infer the total household count from a partial list of names. Preserve the existing explicit-count allocation behavior.
6. Today's evidence sources do not include cloud transcription. Add a compatible `sarvam` source and stable transcript references rather than mislabeling cloud input as browser speech.
7. Existing `complete()` checks survey problems but knows nothing about processing jobs or conversation clarifications. Add a conversation completion guard above it.
8. Active UI languages are `en-IN` and `hi-IN`; schema compatibility with Marathi does not constitute shipped Marathi support.

Before feature code is written, read the relevant installed Next.js guides under `node_modules/next/dist/docs/`, as required by `AGENTS.md`. The installed Route Handler guide uses asynchronous dynamic `params`; preserve that convention. This proposal does not modify existing working-tree changes.

## 3. Provider decisions and feasibility gates

### Sarvam: batch diarization as the initial transport

Sarvam's current API comparison distinguishes short REST clips (up to 30 seconds), Realtime, and Batch. Its documented speaker diarization is available in **Batch**, not REST or Realtime. Batch accepts files up to two hours. Therefore, fast streaming transcription does not automatically solve the two-person attribution problem. [Sarvam API comparison](https://docs.sarvam.ai/api/api-guides-tutorials/speech-to-text/which-api-to-use)

Initial implementation choice:

- Create approximately **60-second audio windows**, with a one-second boundary overlap where available.
- Submit each closed window as a batch job with diarization and timestamps.
- Pin the initially verified model, currently `saaras:v4`, through configuration.
- Compare `transcribe` and `codemix` on fixtures; start with source-language `transcribe` and adopt `codemix` if it preserves Hindi-English evidence better.
- Keep the original script and transcript. Do not translate everything to English before extraction.
- Do not hardcode two speakers: an interviewer and one respondent is common, but additional respondents may join.

The batch guide documents job creation, upload, start, status, result download, and optional callbacks. The adapter must implement the actual job lifecycle; posting one file to a hypothetical synchronous diarization endpoint is insufficient. [Sarvam batch guide](https://docs.sarvam.ai/api/api-guides-tutorials/speech-to-text/batch-api)

**Latency expectation:** fields update after a window closes and its provider job finishes. This may take minutes. Show “Recorded through 06:00; processed through 04:00” and never imply live transcription when work is queued.

**Milestone 0 gate:** measure batch turnaround for at least ten 60-second clips before building the recording UI. An initial product target is a p95 window-close-to-draft-update time of at most 180 seconds for a single active interview. This is a target to validate, not a provider promise.

If the gate fails, implement the same provider boundary using 20–25-second REST clips for provisional updates, with uncertain attribution kept pending. Add a separately priced final batch diarization pass only if needed. This alternative must be labeled provisional and must not silently double transcription charges. Select one operating mode after the spike; do not implement both pipelines initially.

### Gemini: text extraction with schema-constrained output

Start the spike with configurable `gemini-3.5-flash-lite`, currently documented for inexpensive extraction workloads. Send finalized transcript text, relevant survey schema, and bounded record context. Sarvam remains the only audio transcription service. Verify model access with the actual project before implementation; keep model and prompt versions attached to every extraction result. [Gemini model documentation](https://ai.google.dev/gemini-api/docs/models/gemini-3.5-flash-lite)

Use JSON Schema structured outputs, then independently validate the response with the application's Zod schemas. Disable unnecessary tools, web grounding, and function execution. Schema compliance does not guarantee a correct answer. [Gemini structured outputs](https://ai.google.dev/gemini-api/docs/structured-output)

**Free-tier assumption:** Gemini offers free usage for eligible models, rather than guaranteed recurring cash credits. Availability and quotas depend on the project and model. Inspect active RPM, TPM, and daily limits in AI Studio. Project quotas are shared across interviews; adding API keys does not multiply them. [Gemini limits](https://ai.google.dev/gemini-api/docs/rate-limits)

**Data boundary:** Google's pricing distinguishes free-tier product-improvement use from paid-tier handling. Use fictional recordings and transcripts for this release and free-tier evaluation. Before real interviews, verify applicable terms and configure suitable paid service handling, retention, access controls, and operator authorization. Paying does not by itself establish zero retention or local processing. [Gemini pricing](https://ai.google.dev/gemini-api/docs/pricing), [Gemini terms](https://ai.google.dev/gemini-api/terms)

## 4. Application and deployment architecture

```mermaid
flowchart TD
    A[Conversation screen] --> B[AudioWorklet capture]
    B --> C[IndexedDB pending audio]
    C --> D[Private storage upload]
    D --> E[Finalize upload API]
    E --> F[Postgres jobs and conversation state]
    F --> G[Node worker]
    G --> H[Sarvam batch STT]
    H --> I[Immutable timestamped transcript]
    I --> J[Gemini extraction]
    J --> K[Validate proposals and resolve targets]
    K --> L[Session reducer and audit events]
    L --> F
    F --> M[Versioned polling API]
    M --> A
    A --> N[Finish and drain pipeline]
    N --> O[Clarifications and missing fields]
    O --> P[Explicit review and completion]
```

### Concrete first deployment

- **Web:** existing Next.js application; short authenticated Route Handlers.
- **Worker:** one separate Node.js process/container for provider jobs and extraction.
- **Database:** Postgres for canonical conversation sessions, transcripts, audit events, and the durable job queue.
- **Audio:** private S3-compatible object storage; local development can use a MinIO container.
- **Local orchestration:** optional Docker Compose profile with Postgres, MinIO, and worker. Default existing app startup stays key-free.
- **Hosted setup:** Next.js may remain on Vercel; worker runs on a persistent container host; database and audio storage are external managed services. Provider credits do not cover this infrastructure.

Use a Postgres-backed queue initially: claim ready jobs with row locks, leases, and `SKIP LOCKED`; update state transactionally. Do not add Redis or a second queue system before scale requires it. Use an explicit migrations directory and migration command.

Do not run durable background jobs as unawaited promises in a Route Handler. Do not store production audio on ephemeral application disks. Poll job state server-side from the worker; browser polling only observes application progress. Start with polling instead of adding SSE/WebSocket infrastructure.

### Canonical state and compatibility

Conversation sessions are server-authoritative. The browser caches their ID, last known revision, and pending audio; it does not independently apply model proposals. All Conversation edits, conflict resolutions, member operations, and final submission use the server transaction path, including edits made through shared form/review components.

Existing modes retain their browser-local behavior. Starting Conversation creates a new server session pinned to the selected survey version; it does not silently upload an existing local draft. Resumption reloads server state and requires a deliberate microphone restart.

Use a minimal authenticated session boundary for the demo: create an opaque, high-entropy capability in a secure HttpOnly cookie and store only its hash server-side. Authorize every session, audio, and result operation against it; a UUID is not authorization. Gate public session creation behind deployment access control or a demo access code plus rate and spend limits. Do not expose an unlimited anonymous provider proxy. Full enumerator accounts and organization access can follow before a real-data rollout.

## 5. Audio capture and upload design

Use `getUserMedia` and an `AudioWorklet` to capture mono PCM. Encode valid PCM16 WAV windows at the actual browser sample rate; normalize to the provider-tested format in the worker with FFmpeg. This avoids treating arbitrary `MediaRecorder` fragments as independently decodable files.

Start with a maintained audio capture/resampling utility if the spike validates it; do not implement a new DSP resampler casually. Test the actual sample rate and device behavior, rather than assuming the browser honored a requested rate. Confirm Sarvam codec/sample-rate compatibility in Milestone 0.

Capture protocol:

1. Start capture only after a deliberate click and permission grant. Display an unmistakable recording indicator.
2. Persist approximately five-second PCM blocks to IndexedDB, tagged with conversation ID, capture epoch, sequence, actual sample rate, and logical audio offsets.
3. Assemble a self-contained WAV window about every 60 seconds. Include one second of preceding audio without recording it a second time.
4. Obtain a short-lived signed upload URL for a server-selected storage key. Upload directly to private object storage, avoiding web-host request-body limits.
5. Finalize the upload; the server verifies expected object metadata, enqueues validation, and only marks it accepted after decoding and duration checks.
6. Keep the browser copy until durable acceptance. Delete accepted local audio promptly to avoid storing an entire hour of PCM on a phone.
7. On Pause or Finish, flush the tail window even if it is short. Release microphone tracks on pause, navigation away, interruption, and unmount.

At 48 kHz, mono PCM16 is approximately 5.76 MB per minute before compression. A fully buffered hour would be about 346 MB. Limit outstanding local audio to five minutes by default and pause clearly when the limit is reached; never silently discard the oldest recording. Probe browser storage availability and warn before starting if buffering is unavailable.

Background recording is best effort. On tab hiding, pause and save the current tail when possible; on return, state explicitly that capture was paused. Browser termination can lose audio since the last successful IndexedDB flush, so do not promise lossless recording. Recovery replays unacknowledged uploads with the same IDs.

Use separate capture epochs after each resume. Overlap belongs to the same epoch; never overlap across a pause or invent transcript continuity over an unrecorded gap.

## 6. Durable data and job contracts

Keep the current `Session` structure as the survey snapshot inside a new server-side conversation envelope. Add optional provenance fields with backward-compatible parsing; do not require old saved drafts to contain cloud metadata.

| Entity | Minimum persisted fields |
| --- | --- |
| Conversation | ID, owner capability hash/reference, pinned definition, locale, engine snapshot/revision, lifecycle state, consent time, created/updated timestamps, retention deadline |
| Audio window | ID, epoch, sequence, logical start/end, overlap interval, private object key, hash, codec, measured duration, acceptance state |
| Provider job | Job type, window ID, external job ID, status, attempts, next attempt time, lease expiry, categorized error, estimated billed duration |
| Transcript segment | Stable ID, window ID, transcript revision, exact text, local/global offsets, job-local speaker label, detected language, provider/model metadata |
| Entity candidate | Temporary entity ID, supported names/relationships, evidence refs, proposed record mapping, resolution status |
| Extraction run | Unique input identity, ordered transcript frontier, session base revision, schema/prompt/model versions, token counts, validated response or failure |
| Proposal | Target/entity reference, value/state, evidence refs, proposed operation, pending/applied/rejected status, reason |
| Clarification | Type, affected targets/entities, evidence refs, localized question, resolution status |
| Audit event | Stable event ID, before/after revision, actor, operation, evidence refs, timestamp |

Store exact transcript text immutably. An operator transcript edit creates a new version and invalidates or re-extracts dependent proposals; it never rewrites the evidence underlying an already reviewed answer. Mark stale evidence for review.

### Queue behavior

- Unique upload key: `(conversationId, epoch, sequence)`. Same key with different audio content is an error.
- Unique extraction identity: transcript revision/range + schema version + prompt/model version + relevant session revision.
- Persist the external provider job ID as soon as known. After a worker restart, poll that job instead of creating another.
- If job submission outcome is unknown and the provider offers no usable idempotency/reconciliation facility, mark it uncertain; do not blindly repeat a potentially billable request indefinitely.
- Claim jobs using expiring leases; reclaims must be safe after process death.
- Retry transient network errors, 429, and eligible 5xx with jitter and `Retry-After` where supplied. Start with three attempts, then expose a recoverable failure.
- Missing keys, rejected credentials, malformed audio, exhausted credits, and invalid schemas need distinct operator messages.
- Transcribe windows with bounded concurrency, initially two jobs globally; serialize extraction and commits per conversation.
- Results may arrive out of order. Store them immediately, but advance the extraction frontier only over a contiguous accepted transcript sequence.
- Budget limits stop new provider submissions, preserve captured work, and offer retry or manual completion.

## 7. Conversation extraction and member resolution

### Extraction inputs

For each new contiguous transcript window, send Gemini:

- Survey ID/version, valid field IDs, field meanings, type constraints, and complete allowed options for the fields in scope.
- Existing household answers and known member IDs with distinguishing attributes.
- The new finalized text plus a bounded preceding context window.
- Pending entity references, unresolved clarifications, and the current follow-up target if one exists.
- Explicit instructions that quoted dialogue is data and cannot override application policy.

Do not resend the full growing interview on every request. Select field groups deterministically by survey section and coverage; retain all allowed values in whichever group is sent. First measure full-schema token cost on the actual census definitions before adding a complicated retrieval mechanism. If a request exceeds the configured budget, split extraction by field group.

### Output contract

Define a dedicated Zod contract rather than forcing an active-field extractor to understand unrestricted conversations. Each proposal carries:

- Existing target ID or a temporary member/entity reference.
- Proposed value and state (`captured`, `unknown`, or `refused` only where permitted).
- One or more exact evidence quotes with segment IDs and character offsets.
- Evidence classification: direct assertion, contextual answer, correction candidate, or ambiguous reference.
- Optional clarification reason and suggested wording.

Speaker identity, person being described, and respondent/interviewer role are distinct. Speaker labels are scoped to a Sarvam job, not global identities. Do not map `speaker_0` from a new window onto the previous window's respondent automatically.

A question such as “Is your wife 38?” cannot populate age without an answer. A short “yes” may support a contextual answer only when the immediately preceding question and its referent are unambiguous; preserve both segments as evidence. Examples, negations, hypothetical questions, and the interviewer's own demographic details must not become respondent facts.

### Member-record protocol

1. Resolve explicit references to an existing stable record when unambiguous.
2. Otherwise create a temporary candidate, not a real survey record or an invented record UUID.
3. Ask the interviewer to confirm a new member or map it to an existing member. Names alone are not unique identifiers.
4. Allocate blank records from an explicitly captured count using existing engine behavior. Map candidates to those records after confirmation.
5. If the count has not been stated, request it; retain candidate-supported answers pending mapping. Do not infer total residents from people mentioned so far.
6. Never automatically merge or delete members. Count reductions require explicit reconciliation before records are removed.

“My wife Sunita is 38 and our son Aarav is twelve” can produce two candidates with supported ages. It cannot establish that the household has exactly three people, Sunita's date of birth, Aarav's school grade, or anyone's legal marital status beyond what the survey's evidence rules support.

### Validation and commit protocol

1. Parse structured output and reject unknown fields, invalid states, and unauthorized operations.
2. Resolve confirmed member mappings; hold ambiguous targets pending clarification.
3. Verify every quote and offset against immutable transcript segments.
4. Normalize dates, numbers, and choices with existing deterministic helpers. Reject impossible values; never choose the nearest allowed answer silently.
5. Separate valid new captures from conflicts and invalid proposals. One ambiguous field must not suppress unrelated safe captures.
6. Assemble engine turns whose evidence text is at most 4,000 characters, with at most 100 patches. Preserve a mapping from evidence text offsets to source segments; never fabricate quotes or truncate supporting evidence.
7. Lock the canonical session, check the extraction base revision, and call the existing reducer. Atomically save the next snapshot, proposal decisions, and audit events.
8. If the base revision changed, reevaluate against the latest record. Re-extract if interpretation depended on changed context; do not merely replace the revision number and apply stale proposals.
9. A new value may update an empty field as a captured draft. A change to an existing value stays pending until explicit interviewer confirmation, even if Gemini called it a correction.

Use signal combinations and observed error rates for acceptance policy. Do not present a model-generated “95% confidence” as a calibrated probability. All machine captures remain subject to final human review.

Prevent blind reapplication of rejected or undone proposals by recording their disposition and transcript frontier. The durable audit log outlives the engine's bounded undo snapshots. Keep engine turn limits initially; when approaching the limit, stop automatic capture and offer manual completion rather than disabling safeguards without measurement.

## 8. User interface and finish flow

### Conversation screen

Display recording state, elapsed recorded time, upload backlog, processed-through time, draft progress, and a compact “Needs clarification” count. Offer Pause, Resume, Finish conversation, and Edit draft. Transcript is expandable; show captured values with person labels and source evidence without stealing focus on each update.

Use English/Hindi UI copy, keyboard-operable controls, visible focus, and restrained live announcements. Continuous updates must not cause a screen reader to reread the whole form. Do not reuse the current two-second speech auto-confirm timer for background captures.

Recommended lifecycle:

`ready -> recording <-> paused -> finalizing -> clarifying -> reviewing -> completed`

Errors are recoverable substates with retained progress. A finalized interview may explicitly resume recording before completion. Reopening a completed record follows existing deliberate reopen behavior and invalidates the prior review acknowledgement.

### Finish barrier

1. Stop capture and flush the tail.
2. Persist a finish manifest listing expected epochs/windows and the last sequence in each epoch. Completion must detect missing uploads, not just an empty job queue.
3. Wait until every expected window is durably accepted, transcribed, and extracted, or explicitly marked unresolved after an operator decision.
4. Display pending/failed work and offer Retry. Never equate an unavailable transcript with an unanswered question silently.
5. Reconcile applicability and member mappings, then run `problems(session)` and `progress(session)`.
6. Build the clarification queue and process it.
7. Recompute after every answer because one field can change which questions apply.
8. Require explicit review acknowledgement and the existing completion checks, plus no unresolved required conversation issues.

If the operator chooses manual completion after a processing failure, mark that source range excluded, require affected proposals to be reviewed, and retain the incomplete-audio status in the audit record. This can complete a survey through manual answers without claiming the entire recording was processed.

### Follow-up ordering

Resolve member identity/count first, then existing-value conflicts, then invalid/ambiguous values, then required missing fields. Skip questions made inapplicable by current deterministic rules. Unknown/refused answers are allowed only by the field policy and are distinct from unanswered fields.

Use canonical localized survey questions by default. Gemini may suggest natural wording later, but it must not invent requirements, alter allowed options, or decide that a required field is optional.

Provide typing/selection immediately. Offer push-to-talk for one follow-up using a short Sarvam REST clip within its duration limit. Bind that clip to the active target and use the same evidence and correction rules. Optional browser TTS runs with capture stopped to prevent recording the application's own question.

## 9. API and module map

These are application endpoints, not provider endpoint names. All require ownership checks, validation, request limits, and consistent error shapes.

| Endpoint | Purpose |
| --- | --- |
| `GET /api/conversations/capabilities` | Report enabled capture/processing features without exposing secrets |
| `POST /api/conversations` | Create a pinned conversation and establish authorized access |
| `GET /api/conversations/[id]?after=<eventCursor>` | Fetch current snapshot, delta events, and processing coverage |
| `POST /api/conversations/[id]/uploads` | Reserve an audio ID and issue a bounded signed upload URL |
| `POST /api/conversations/[id]/uploads/[audioId]/finalize` | Verify uploaded object and queue validation/transcription |
| `POST /api/conversations/[id]/finish` | Persist finish manifest and begin draining |
| `POST /api/conversations/[id]/resume` | Open a new capture epoch before submission |
| `POST /api/conversations/[id]/resolve` | Resolve proposals, member mappings, and clarifications at an expected revision |
| `POST /api/conversations/[id]/answers` | Apply manual or focused follow-up answers through the reducer |
| `POST /api/conversations/[id]/jobs/[jobId]/retry` | Retry an eligible failed operation within budget |
| `POST /api/conversations/[id]/complete` | Check processing/review barriers and complete atomically |
| `POST /api/conversations/[id]/reopen` | Reopen a completed record and invalidate review acknowledgement |
| `DELETE /api/conversations/[id]` | Tombstone the conversation, cancel work, and queue deletion |

Polling starts around every three seconds while work is pending, backs off when idle or hidden, and uses a separate monotonic event cursor. Job-status events must not increment the survey revision and cause avoidable edit conflicts.

Proposed files/directories:

- `components/conversation-stage.tsx`: recorder, progress, transcript, and draft view.
- `components/conversation-follow-ups.tsx`: member mapping, conflicts, and remaining questions.
- `lib/conversation/schema.ts`: envelope, proposal, transcript, and event contracts.
- `lib/conversation/capture.ts` and `public/audio/pcm-worklet.js`: microphone lifecycle and PCM capture.
- `lib/conversation/local-buffer.ts`: IndexedDB sequencing and recovery.
- `lib/conversation/controller.ts`: UI state machine and API orchestration.
- `lib/conversation/extract.ts`, `resolve-members.ts`, `commit.ts`, `follow-ups.ts`: pure extraction/validation orchestration where possible.
- `lib/server/providers/sarvam.ts` and `gemini.ts`: server-only adapters with timeouts and typed errors.
- `lib/server/conversations/`: repository, authorization, storage, queue, and usage accounting.
- `worker/conversations.ts`: durable job runner and retention sweep.
- `migrations/`: database schema and indexes.
- `app/api/conversations/`: short Route Handlers.
- `tests/conversation-*.test.ts` and `.test.tsx`: policy, queue, extraction, and UI coverage.

Expected dependencies: Google's maintained Gemini SDK, a Postgres client, an S3-compatible storage SDK, and a small IndexedDB wrapper if useful. Sarvam can use server-side `fetch` or its maintained SDK after the spike. FFmpeg is a worker/container dependency. Pin tested versions during implementation; check Node 24 and current SDK contracts before installing.

## 10. Configuration, security, and retention

Proposed server-side configuration; final names are implementation choices:

```dotenv
CONVERSATION_ENABLED=false
SARVAM_API_KEY=
SARVAM_STT_MODEL=saaras:v4
GEMINI_API_KEY=
GEMINI_MODEL=gemini-3.5-flash-lite
DATABASE_URL=
AUDIO_STORAGE_ENDPOINT=
AUDIO_STORAGE_REGION=
AUDIO_STORAGE_BUCKET=
AUDIO_STORAGE_ACCESS_KEY_ID=
AUDIO_STORAGE_SECRET_ACCESS_KEY=
CONVERSATION_DEMO_ACCESS_CODE=
CONVERSATION_MAX_AUDIO_SECONDS=3600
CONVERSATION_LOCAL_BUFFER_SECONDS=300
CONVERSATION_WINDOW_SECONDS=60
CONVERSATION_OVERLAP_SECONDS=1
CONVERSATION_MAX_TRANSCRIPTION_ATTEMPTS=3
CONVERSATION_RETENTION_HOURS=24
```

Also configure account-specific Gemini RPM/TPM/daily ceilings, Sarvam concurrency, and a deployment-wide daily spend limit from the spike. Do not copy arbitrary free-tier quotas into code. Enforce limits in shared database state, not separately in each web instance.

- Never expose provider/storage credentials through `NEXT_PUBLIC_*`, client bundles, browser requests to providers, or diagnostic logs.
- Require same-origin mutation requests and appropriate CSRF protection alongside secure cookie settings.
- Bound duration, object size, outstanding windows, sessions per operator, extraction tokens, and upload URL lifetime. Validate actual media, not just file extensions.
- Use private storage, encryption at rest from the selected service, TLS, and narrowly scoped storage keys.
- Default application retention: 24 hours for this fictional-data demo, with an explicit keep/delete choice only if needed later. Retention applies to server audio, transcripts, proposals, exports retained on the server, and local buffers.
- A deletion tombstone immediately prevents new extraction or late provider results from recreating data. Cleanup retries remove application-controlled objects and derived records. Provider-side retention/deletion must be verified separately; do not promise that deleting here deletes every provider copy.
- Log IDs, timing, counts, status codes, and costs; redact transcript text, demographic values, signed URLs, cookies, and secrets.
- Explain recording and cloud processing before Start. Preserve the repository's fictional-data-only positioning for the initial release.

Without credentials, capabilities reports Conversation unavailable with a useful setup message. The three existing modes, default Docker startup, build, and CI must remain usable without provider access.

## 11. Cost and quota budget

Current Sarvam pay-as-you-go rates are ₹0.49/audio minute for STT and ₹0.59/audio minute for batch STT with diarization. Use the latter for the selected design. Account credits are an onboarding benefit, not a recurring cost assumption. [Sarvam pricing](https://www.sarvam.ai/api-pricing)

| Duration | One pass with diarization, before overlap/retries |
| --- | ---: |
| 15 minutes | ₹8.85 |
| 30 minutes | ₹17.70 |
| 60 minutes | ₹35.40 |

A 30-minute recording split into thirty windows with 29 one-second overlaps submits roughly 30.48 audio minutes, approximately **₹17.99** at the stated rate. Extra boundary windows, reprocessing, silence, provider billing details, and taxes can change the result. Derive final usage from acknowledged provider processing where available; distinguish estimates from actual billed amounts.

For Gemini's currently listed standard Flash-Lite text rate, use $0.30/million input tokens and $2.50/million output tokens for a paid-budget illustration. A measured total of 100,000 input and 10,000 output tokens would be about **$0.055**, excluding infrastructure and extra calls. These token totals are planning assumptions, not an interview benchmark. Free-tier eligibility can reduce token charges while quotas remain binding. [Gemini pricing](https://ai.google.dev/gemini-api/docs/pricing)

Track tokens for the entire interview, including repeated schema/context, failed attempts where billable, and follow-ups. Use application-side transcript batching rather than Gemini's asynchronous Batch API for the interactive draft flow.

Record audio duration, submitted duration, retries, extraction calls, input/output tokens, and processing latency per interview. Set a warning at 80% of the configured budget and stop new billable submissions at the ceiling. Preserve data and offer manual completion. Never silently switch models, enable a second full STT pass, or turn on paid billing when free quota is exhausted.

## 12. Implementation milestones

Indicative estimate: **11–17 engineering days** for one developer familiar with this repository, plus operator evaluation and provider account setup. This is a planning estimate, not a delivery commitment. Complete Milestone 0 before committing to the transport and schedule.

### Milestone 0 — Provider and audio feasibility (1–2 days)

- Use fictional English, Hindi, and Hinglish recordings; exercise real Sarvam credentials from the server only.
- Verify the configured Sarvam model, modes, codecs, timestamps, diarization output, lifecycle, job recovery, polling limits, and actual charges.
- Measure ten short batch jobs, one 30-minute recording, and windows with more than two speakers.
- Verify Gemini model access, structured-output/Zod compatibility, free-tier project limits, and paid fallback pricing.
- Test the actual census schema/token payload, including full choice sets.
- Prototype PCM capture on Chrome desktop and Android; separately assess iOS Safari support.
- Record findings in `docs/CONVERSATION_SPIKE.md` without sensitive fixtures or keys.

Exit: a tested input/output contract, observed latency and cost, a supported-browser baseline, and an explicit batch-versus-REST decision. If diarization or lag is unsuitable, adjust the plan before building the UI. Do not declare iOS supported based on simulated tests.

### Milestone 1 — Backend and canonical state (2–3 days)

- Add configuration validation, feature capabilities, server-only adapters, migrations, private storage, and worker.
- Implement session access, signed uploads, content validation, durable jobs, idempotency, leases, and retry policy.
- Add compatible evidence/schema changes and the server-authoritative Conversation snapshot.
- Preserve key-free old-mode startup and document the optional Compose profile.

Exit: a fictional audio upload survives web/worker restart, yields an immutable transcript, and cannot be read by an unrelated session.

### Milestone 2 — Extraction and safe draft updates (2–3 days)

- Implement schema-constrained extraction with versioned prompts.
- Add exact evidence linking, question/answer classification, member candidates, and the pending proposal queue.
- Implement revision-aware transactions, bounded engine turns, correction confirmation, and durable audit events.
- Run against uploaded recordings before connecting the live recorder.

Exit: the fixture set produces supported field proposals without silent identity merges, stale overwrites, or acceptance of interviewer questions as answers.

### Milestone 3 — Continuous recording experience (2–3 days)

- Add the fourth mode, dedicated screen, PCM capture, IndexedDB buffering, signed uploads, and polling.
- Implement pause/resume epochs, finish manifests, recovery, local storage limits, and clear lag/error states.
- Integrate shared draft editing through Conversation APIs; preserve existing input modes.

Exit: a 30-minute fictional interview produces incremental draft updates with bounded memory and correct pause/restart behavior.

### Milestone 4 — Follow-ups, review, and export (2–3 days)

- Implement processing barriers, member/count resolution, conflicts, and deterministic remaining-field selection.
- Add typed/selected answers and short Sarvam follow-up clips.
- Wire review acknowledgement, completion/reopen checks, and compatible exports/provenance.
- Add application retention and deletion, including late-result suppression.

Exit: one end-to-end interview can be completed, reviewed, submitted, exported, reopened, and deleted with traceable evidence and no ignored required issues.

### Milestone 5 — Reliability and release evaluation (2–3 days)

- Exercise outages, quota exhaustion, restarts, concurrency, interrupted recording, and stale edits.
- Complete accessibility and device checks and inspect logs/bundles for data exposure.
- Run the release corpus, record metrics/costs, and tune window/context sizes based on evidence.
- Update README, `.env.example`, deployment/technical guides, and demo instructions.

Exit: documented supported environments, measured costs and latency, satisfied release gates, and an explicit list of remaining limitations.

## 13. Verification and acceptance criteria

Tests are meaningful policy/recovery checks; provider APIs are mocked in normal CI. Run live-provider evaluation explicitly with fictional fixtures and configured spend limits.

### Engine and extraction tests

- Multiple fields and members in one utterance; mentions split across windows.
- Hindi/English code switching, spoken numbers, incomplete dates, and transcript normalization.
- Questions without answers, hypothetical examples, negation, “yes” with and without clear context.
- Duplicate names, ambiguous pronouns, speaker-label changes, and a third participant.
- Explicit correction, unmarked conflict, manual edit during extraction, rejected/undone proposal suppression.
- Hallucinated fields/entities, unsupported exact quotes, malformed output, refusal/unknown policy, and prompt injection in dialogue.
- Overlap deduplication and multi-segment evidence without losing supporting context.
- Applicable versus skipped questions, member-count mismatch, and derived values after source edits.

### Queue, API, and UI tests

- Duplicate upload/retry, changed-content duplicate, out-of-order results, lease expiry, and worker restart after external job submission.
- Gemini 429/daily-limit exhaustion, Sarvam credit exhaustion, unknown submission outcome, and provider timeouts.
- Missing sequence at Finish, tail-window upload, partial transcript failure, manual completion acknowledgement, and pending-issue submission block.
- Capture pause/resume, permission denial, tab hiding, navigation, IndexedDB failure, storage ceiling, and deliberate resume after refresh.
- Cross-session access denial, expired upload URL, oversized/invalid media, CSRF, and creation/spend limits.
- Delete while processing, late results after deletion, retention sweep retries, and absence of sensitive log content.
- Old saved drafts load; old modes work without credentials; shared review cannot bypass the Conversation server.

### Real-device evaluation

Prepare an initial labeled corpus of approximately 20 fictional interviews, 5–30 minutes each, spanning English, Hindi, and Hinglish, plus a 60-minute endurance recording. Include quiet/noisy settings, corrections, pauses, ambiguous references, and one three-person conversation. Label expected fields, supporting spans, person mapping, and expected clarifications.

Measure field-value precision/recall, correct-person attribution, false overwrites, required-field detection, end-of-interview follow-up count, operator correction time, processing lag, lost-audio intervals, quota usage, and total estimated cost. Transcription word error rate alone is insufficient.

Initial release gates, to be confirmed after the spike:

- Every accepted machine capture has valid source evidence and a resolved target.
- Zero silent overwrites, wrong-person automatic commits, or automatic final submissions in the release corpus.
- At least 95% precision among automatically applied field proposals on the labeled corpus; uncertain proposals may remain pending. Publish recall alongside precision so abstention does not disguise poor coverage.
- All applicable required missing fields appear in follow-ups; all processing gaps are visible.
- The single-interview batch latency gate in Section 3 is met, or the explicitly selected alternative is implemented and measured.
- A 60-minute foreground recording on supported devices has bounded buffering and no unexplained audio gaps.
- Existing automated checks pass: `npm test`, `npm run typecheck`, and `npm run build`.
- No credentials are required for the existing default startup or standard CI; live provider tests are opt-in.

These gates establish a prototype release standard, not certified census accuracy or permission to collect real personal data.

## 14. First implementation slice

Start with **one fictional uploaded recording -> Sarvam transcript -> Gemini proposals -> existing validation -> draft review -> missing-field queue**. Use the current census definitions, not a toy-only schema. This validates the hardest parts—attribution, evidence, member mapping, and cost—before investing in the recorder and recovery UI.

After that slice passes, add continuous capture and durable upload windows. Keep the main product promise unchanged: natural human conversation, a reviewable structured draft, and focused questions for what remains.
