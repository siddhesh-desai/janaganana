# Conversation Interview

Conversation Interview is the fourth entry mode in the existing setup wizard. The chosen survey and language carry into `/interview/conversation`. `/conversation` redirects there. It uses the existing Brand, workspace, choice-card and form patterns. Existing local modes still work without provider credentials.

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

## Deploy on Vercel

The existing Next.js project serves the WebSocket at `/api/conversation-stream` on the same domain as the app. In Vercel, use the Next.js framework preset, Node.js 24 and Fluid Compute. Keep the default Next.js build command. The streaming Function has a five-minute limit and pauses capture after four minutes to leave time for the browser to flush its last audio and for Sarvam to return the final transcript. Once the transcript finishes, start the microphone again to continue the same interview. Each recording uses a separate audio epoch in the same draft. [Vercel WebSockets](https://vercel.com/docs/functions/websockets#nextjs)

1. Provision Postgres and a private S3-compatible bucket reachable by both Vercel and the worker. Use a one-day bucket lifecycle policy as a backstop for interrupted uploads. Use endpoint URLs and credentials for these hosted services. Run `npm ci` and `npm run conversation:migrate` once against the hosted database with `DATABASE_URL` set.
2. Run `npm run conversation:worker` as an always-on background process on a Node.js 24 host, with restart on failure. Supply the shared service variables below. To use the repository's container, build `Dockerfile.conversation` and override its command with `npm run conversation:worker`. The worker polls Postgres and needs no public port.
3. In the Vercel project's Environment Variables, add the shared variables and `CONVERSATION_LOCAL_DEMO=true` for Production. To try the beta first in Preview, configure its own database and bucket and run a worker against those services. Deploy the updated commit after saving the Vercel settings.
4. Check `/api/conversations` on the deployment domain for `"enabled": true` and `"durable": true`. Those flags report configuration. Then open `/setup` on that same domain and use fictional data to verify live transcription, **Complete conversation**, and draft generation. A draft that stays queued warrants checking that the worker is running against the same Postgres database.

| Shared variable | Value |
| --- | --- |
| `SARVAM_API_KEY` | Sarvam key with realtime speech-to-text access |
| `GEMINI_API_KEY` | Gemini API key |
| `GEMINI_MODEL` | Optional model override. Defaults to `gemini-3.5-flash-lite`. |
| `DATABASE_URL` | Hosted Postgres connection string with TLS as required by the provider |
| `AUDIO_STORAGE_ENDPOINT` | HTTPS S3-compatible endpoint |
| `AUDIO_STORAGE_REGION` | Signing region required by the storage provider. Defaults to `us-east-1`. |
| `AUDIO_STORAGE_BUCKET` | Name of the private audio bucket |
| `AUDIO_STORAGE_ACCESS_KEY_ID` and `AUDIO_STORAGE_SECRET_ACCESS_KEY` | Credentials permitted to read, write and delete objects in that bucket |

The production flag retains the existing demo scope. Keep provider and service credentials server-side. Protect or limit access to any deployment with Conversation enabled. An owner cookie isolates drafts between browsers, while anyone who can reach the enabled setup can start a new session and consume provider quota. Use fictional data only.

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
