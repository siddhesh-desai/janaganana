# Conversation Interview

Conversation Interview is the first entry mode in the setup wizard, followed by Self voice, Assisted voice and Form entry. The chosen survey and language carry into `/interview/conversation`. `/conversation` redirects there. It uses the existing Brand, workspace, choice-card and form patterns. Existing local modes still work without provider credentials.

## Guidance and transcript language

The **Points to cover in conversation** card sits beside the microphone on desktop and below it on smaller screens. Expand it to read the pinned survey's questions and answer options. Household and repeatable member questions use the same definition as Form entry. After extraction, captured and not-applicable indicators come from validated answers; the guide does not guess completion from live speech.

Setup follows Survey → Entry mode → Language for Self voice, Assisted voice and Form entry. Conversation Interview skips the language page. New conversations use the majority of recognized Hindi/English words across finalized speech to choose their output language at runtime; ties preserve the previous language. As the majority changes, earlier segments are translated into the new majority language as well. Original speech remains immutable. Existing saved conversations retain their previously selected language.

Each finalized source segment is saved before an idempotent `translate` job is queued. The existing worker calls Sarvam's `/translate` endpoint with `mayura:v1`, automatic source detection, and the current target language. Requests are split at sentence/word boundaries within the 1,000-character limit. This uses the existing `SARVAM_API_KEY` and consumes translation quota. Run the worker during recording for the transcript to update. Original audio acknowledgements and extraction do not wait for translation.

The transcript body displays completed translations in source order; pending parts show a preparing indicator. **View original transcript** retains the original finalized words and the current provisional speech. **Prepare / retry translation** supports older records and failed translations. Translations are stored separately from original text, so extraction and exact-quote evidence always use the original. Translation jobs have bounded retries, preserve manual answers, and do not block final record submission. Opening/reloading a record does not silently enqueue paid translation work.

The conversation snapshot stores optional `transcriptLocale` and per-clip translation metadata. Existing snapshots default to the saved session language. The current JSONB tables and job queue require no schema migration for this feature. Extraction/recovery jobs take precedence over queued translations. Deleted/expired records reject late translation results.

## Local setup

Keep provider keys in `.env`. Copy the DATABASE_URL and AUDIO_STORAGE_* settings from `.env.example` for local Compose. The default local passwords are development-only. Local Compose uses the official RustFS S3-compatible image (the initially planned MinIO image was unavailable). The storage endpoint is private and bound to loopback; do not grant anonymous bucket access.

```sh
docker compose -f docker-compose.conversation.yml up -d
npm run conversation:migrate
node --env-file=.env --import tsx scripts/init-conversation-storage.ts
npm run dev:conversation
```

In a second terminal run `npm run conversation:worker`. Open `/setup`, choose English/Hindi and the Census phase, then Conversation Interview. Production-mode demo creation also needs CONVERSATION_LOCAL_DEMO=true. Deploy the Node streaming server and worker separately with Postgres and an S3-compatible private bucket. Use TLS, persistent services, narrowly scoped credentials, and process supervision. Standard `npm run dev` now serves the integrated application and WebSocket upgrades too; the conversation-specific command is an alias with a required `.env` file. Both keep existing modes available without cloud credentials.

For production build testing run `npm run build:conversation` and `npm run start:conversation`. The custom streaming server needs the source tree and runtime dependencies; Next's generated standalone server does not provide this WebSocket endpoint. Do not deploy `.next/standalone` alone for Conversation.

## Record first, process on Complete

The enumerator starts the microphone and conducts the interview. The mobile capture screen uses the same voice-stage design as the other voice modes. It shows only recording controls and the live Sarvam transcript; there are no per-field confirmation actions while recording. Hindi, English and mixed speech are detected automatically.

Finalized transcript segments are saved immutably during capture. **No extraction job or Gemini request is created during recording.** Tapping **Complete conversation** flushes the microphone tail, waits for durable audio acceptance and Sarvam's final text, checks the finish manifest, then atomically queues one `extract-interview` job for that transcript frontier. A repeated completion cannot create duplicate jobs. Finishing another follow-up conversation creates a new extraction job using the combined transcript and current draft context.

The worker sends the completed conversation to Gemini once per successful job. The response schema is generated from the actual Census definition: JSON integers for count/age fields, exact select-option codes, strings for text/identifiers, complete ISO dates, and null for missing information. Server-side Zod parsing plus the existing survey reducer validate every output. Supported person answers populate draft member records automatically. Existing manually captured values are preserved; supported conflicting changes require confirmation.

Each populated value needs exact source quotes. Safely inferred values carry an explicit explanation for review. A count may be derived from a clearly complete household roster; mentioning two people alone does not establish the total household size. Age does not supply a full birth date, and marital status does not establish whether somebody has children. Partial rosters and unsupported values remain missing or flagged for clarification.

The populated draft uses the existing TraditionalForm controls and lists missing details. Enumerators can enter them manually or record another conversation. `/review?conversation=<id>` uses the **same SurveyReview component** as every other flow, including its metrics, issues, household/member details, review acknowledgement, completion and JSON/CSV exports. Conversation mutations remain server-authoritative. No model output can submit a record automatically.

## Audio durability and recovery

At 16 kHz mono PCM, each sequenced frame is committed to IndexedDB first. The server writes it to private S3 storage and records its identity/hash in Postgres before acknowledging it. The browser deletes only acknowledged frames. Pending local audio is bounded to five minutes; recording pauses on storage/network failure, tab hiding, navigation and unmount. Browser termination can still lose an uncommitted frame; background recording is not guaranteed.

The Postgres worker queue uses SKIP LOCKED, leases, token fencing, heartbeat renewal, per-conversation serialization and a global two-job limit. Extraction retries are bounded. Restarting the worker preserves queued work. Deletion tombstones deny access and reject late saves. Retention cleanup retries object removal, and bucket lifecycle expiry catches objects left by interrupted DB commits.

The finish manifest requires contiguous durable coverage and sealed recording epochs. Missing frames block Complete. **Recover saved audio** explicitly replays stored PCM through Sarvam (consuming provider quota); recovery still does not call Gemini until the enumerator taps Complete. Unknown recovery submission outcomes are not automatically rebilled. Audio gaps can be explicitly excluded for manual entry. Failed whole-interview extraction can be retried or explicitly excluded in favor of manual completion. Provider retention is separate from application deletion.

## Verification

Normal CI uses provider mocks and needs no infrastructure. On Node 26 use `NODE_OPTIONS=--no-experimental-webstorage npm test`, plus `npm run typecheck` and `npm run build`.

The automated conversation tests cover translation, accumulating live/saved segments, guidance while recording, selected-language persistence, extraction after Complete, manual follow-ups, review barriers, completion/export/reopen, and late results after deletion. Microphone and provider responses are simulated in these tests.

To exercise real translation and extraction with fictional text, independently of Docker:

```sh
node --env-file=.env --import tsx scripts/test-conversation-providers.ts
```

This opt-in check consumes Sarvam and Gemini quota. It saves isolated fictional snapshots under `tmp/`, verifies Hindi/English/mixed-language translation and original evidence, then checks manual follow-ups, completion, exports and reopening. It does not capture microphone audio or exercise PostgreSQL/S3; use the live audio scripts below for those checks.

Opt-in integration scripts require an isolated configured Postgres database and private S3 bucket:

```sh
node --env-file=.env --import tsx scripts/test-conversation-durability.ts
```

With the streaming server on port 3100 and worker running, these scripts consume provider quota using a fictional 16 kHz mono PCM16 raw recording:

```sh
node --import tsx scripts/test-conversation-live.ts /absolute/path/fiction.pcm
node --import tsx scripts/test-conversation-recovery.ts /absolute/path/fiction.pcm
```

They verify partial/final events, zero extraction before Complete, durable frames, one whole-interview job, typed draft population, manual follow-ups, completion/export/reopen, interrupted uploads, duplicate identities, changed-content rejection, manifest gaps, idempotent recovery and access denial after deletion. They delete their created server records. Failed tests may leave fictional test records to inspect until retention cleanup.

The implementation still needs the plan's labeled multi-language corpus and long device endurance evaluation before claiming production interview accuracy or certified mobile-browser support. Account-wide monetary quota enforcement and enumerator accounts remain outside this demo. Keep deployment access control and fictional data until those release requirements are satisfied.

`Dockerfile.conversation` packages the full custom server and worker runtime. Run its default command for the web service, or `node --import tsx worker/conversations.ts` for the worker. Supply the same environment to both, with internal database/storage hostnames when they run in containers. The existing Dockerfile remains the key-free standalone build for the original modes.
