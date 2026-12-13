<div align="center">
  <img src="docs/assets/readme-banner.svg" alt="Janaganana — Every household. Every voice. A spoken answer becomes a reviewable survey record." width="1200" />

# Janaganana

**Speak naturally. Review confidently. Make every household count.**

A voice-first enumeration prototype for an enumerator and a respondent sharing one device.
English and Hindi · Four ways to answer · Evidence behind every captured value

**[Open the live demo ↗](https://janaganana-squadron.vercel.app/)** · [Run locally](#run-in-one-command) · [Judge walkthrough](#take-a-quick-tour) · [Under the hood](#under-the-hood)

Built by **Team Squadron** for **India Runs on Voice**, the Wispr Flow × Scaler hackathon.

</div>

---

## From a conversation to a record

Field interviews involve more than filling boxes: people speak, clarify, and correct themselves. Janaganana connects that conversation to a structured survey, while keeping the respondent’s answer and the reviewer’s decision visible.

| Speak or enter                                                                  | Check and correct                                                                 | Review and export                                                   |
| :------------------------------------------------------------------------------ | :-------------------------------------------------------------------------------- | :------------------------------------------------------------------ |
| Answer in English or Hindi, with voice, assisted voice, or a conventional form. | Inspect source evidence, fix spelling, and resolve conflicting values explicitly. | Validate the record, submit deliberately, and download JSON or CSV. |

- **One question at a time.** Self voice reads the question and opens the microphone; a valid spoken answer gets a two-second editable preview.
- **Help when it’s needed.** Assisted voice gives the interviewer control of the microphone. Form entry works with typing, selection, or external dictation such as Wispr Flow.
- **A record you can inspect.** Captured values retain source excerpts and correction history. Missing or inconsistent answers block submission.
- **A reusable foundation.** Survey definitions are versioned data, separate from extraction, validation, and export.

> Independent research prototype. Use fictional data only. No government affiliation, official portal integration, or official census submission.

## Run in one command

**Prerequisite:** Docker with Docker Compose, with the Docker engine running. From a clone of this repository:

```sh
git clone https://github.com/siddhesh-desai/janaganana.git
cd janaganana
docker compose up --build
```

Open **[http://localhost:3000](http://localhost:3000)**. Port **3000** serves the Janaganana landing page; choose **Start a survey**, or go directly to **[/setup](http://localhost:3000/setup)**.

**No API keys, account, database, model downloads, or `.env` file are required.** The parser runs locally. The first build needs internet access to download the base image and npm dependencies. Browser speech recognition may also require internet access through the browser’s speech provider; form entry remains available.

```sh
# Check that the server is ready
curl --fail http://localhost:3000/api/health

# Stop the app (in another terminal)
docker compose down
```

<details>
<summary><strong>Prefer Node.js? Local development and production</strong></summary>

Use **Node.js 24** (also specified in [.nvmrc](.nvmrc)) and npm:

```sh
npm ci
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). For a production Node server:

```sh
npm run build
npm start
```

[.env.example](.env.example) documents the intentionally key-free setup; copying it is optional. For hosting, logs, and browser requirements, see the [deployment guide](docs/DEPLOYMENT.md).

</details>

## Take a quick tour

**Try it online:** [janaganana-squadron.vercel.app](https://janaganana-squadron.vercel.app/). The same workflow runs locally.

1. **Explore the landing page.** Switch between English and Hindi, preview the input modes, and explore the impact scenario calculator. Its timings are illustrative planning assumptions, not measured savings.
2. **Set up an interview.** Choose a language, then **Houselisting and Housing Census** or **Population Enumeration**, then an entry mode.
3. **Capture a few fictional answers.** Choose **Form entry** for a quick start without microphone permission. Try **Self voice** to hear questions, or **Assisted voice** to control each recording yourself.
4. **Inspect and correct.** Open a captured field’s evidence, edit a value, and see validation keep the record consistent. Refresh to resume the browser-local draft; voice stays paused until you start it again.
5. **Complete the questionnaire.** Open review, resolve missing or invalid answers, acknowledge the review, and choose **Submit record**. Download JSON or CSV. Submission confirms the local record for export.

For a short presentation, show partial capture and correction first; a full census questionnaire takes longer. See the [demo guide](docs/DEMO.md) for a suggested walkthrough and sample answers.

### Choose the right input mode

| Mode                       | Experience                                                                                                     | What it needs                                                                                                                           |
| :------------------------- | :------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------- |
| **Conversation Interview** | Talk together with survey guidance; read the transcript in the selected language and review the prepared form. | Sarvam and Gemini keys, PostgreSQL, private audio storage, and the conversation worker. See [Conversation setup](docs/CONVERSATION.md). |
| **Self voice**             | Spoken questions, automatic listening, editable answer preview.                                                | Browser speech recognition, microphone permission, and an installed voice for the selected language.                                    |
| **Assisted voice**         | Read the question on screen; tap to start and finish an answer.                                                | Browser speech recognition and microphone permission. No TTS voice required.                                                            |
| **Form entry**             | Type, select options, or dictate into focused text inputs.                                                     | A browser. Wispr Flow is optional and must be installed separately for external dictation.                                              |

Voice needs a secure context: **localhost** or **HTTPS** on a hosted demo. Speech support depends on browser, device, language, and installed voices. If speech is unavailable, use Form entry. Wispr Flow supplies text through its desktop app or keyboard; this prototype has no embedded Wispr SDK or API integration.

## Hackathon setup at a glance

| Requirement             | Repository setup                                                                                                                                                                                                                                           |
| :---------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Public GitHub access    | Before submission, open the repository URL in a signed-out browser and confirm it is public.                                                                                                                                                               |
| One-command launch      | [`docker-compose.yml`](docker-compose.yml) builds and starts the production app with `docker compose up --build`.                                                                                                                                          |
| App exposed on a port   | `3000:3000`; `/` serves Janaganana and `/api/health` reports readiness.                                                                                                                                                                                    |
| Starts without secrets  | No application API keys or external model service required; Form entry works without browser speech.                                                                                                                                                       |
| Environment example     | [`.env.example`](.env.example) is included; no `.env` is needed.                                                                                                                                                                                           |
| Substantial custom code | Custom survey engine, speech orchestration, validation, UI, and tests. Start with [`lib/engine`](lib/engine), [`lib/survey`](lib/survey), [`components`](components), and the commit history to assess the 300+ line requirement and hackathon provenance. |

## Under the hood

**Next.js 16 · React 19 · TypeScript · Zod · Web Speech API · Vitest · Docker**

```text
English / Hindi · Self voice / Assisted voice / Form entry
                           │
                           ▼
                Local rule-based extraction
                           │
                           ▼
              Validated patches + source evidence
                           │
                           ▼
              Version-pinned browser-local draft
                           │
                           ▼
               Review → Submit → JSON / CSV
```

| Area                                         | Where to look                                      |
| :------------------------------------------- | :------------------------------------------------- |
| Routes, landing page, health endpoint        | [`app/`](app)                                      |
| Setup, voice screen, form, and review        | [`components/`](components)                        |
| Survey definitions and field rules           | [`lib/survey/`](lib/survey)                        |
| Extraction, conflicts, evidence, and exports | [`lib/engine/`](lib/engine)                        |
| Speech sequencing and cancellation           | [`lib/voice-interview.ts`](lib/voice-interview.ts) |
| Draft persistence                            | [`lib/storage.ts`](lib/storage.ts)                 |
| Automated checks and fictional inputs        | [`tests/`](tests) · [`fixtures/`](fixtures)        |

Extraction uses bounded English/Hindi rules, aliases, and number/date normalization. It is not a general conversational model. Survey definitions are pinned to each session so later changes cannot silently reinterpret an existing draft. See the [technical guide](docs/TECHNICAL_GUIDE.md) for architecture and extension points.

## Verify the build

```sh
npm test
npm run typecheck
npm run build
```

[GitHub Actions](.github/workflows/ci.yml) runs these checks and a Docker startup smoke check. Tests cover extraction, validation, corrections, exports, routing, forms, and simulated voice flows. Real microphone recognition and pronunciation still need testing on the presentation device.

## Data and current limits

Answers, source excerpts, and correction history stay in this browser’s local storage. The app does not record audio or send survey transcripts to an application backend. Browser speech recognition may send audio to the browser vendor’s service. Vercel Speed Insights is included for performance monitoring. Local storage is unencrypted: **use fictional data only**. Clearing the session deletes the draft; downloaded exports remain on your device.

Accounts, cloud sync, a form builder, unrestricted AI extraction, cross-device handoff, and official submission are future work. No field accuracy or productivity gain has been measured. The current census-inspired questionnaires include app-specific adaptations; they are not a certified official collection system.

## Explore further

- [Demo guide](docs/DEMO.md) — presenting the current workflow and handling browser speech.
- [Deployment guide](docs/DEPLOYMENT.md) — Docker, Node.js, HTTPS, and troubleshooting.
- [Answer formats](docs/ANSWER_INPUTS.md) — accepted inputs and questionnaire audit.
- [Technical guide](docs/TECHNICAL_GUIDE.md) — detailed behavior, architecture, and future extension.
- [Contributing](CONTRIBUTING.md) — code layout and development checks.
- [Original design proposal](docs/ORIGINAL_TDD.md) — historical plans; current behavior is documented above.

---

<div align="center">

**Team Squadron · India Runs on Voice**
Built to make enumeration easier to speak, check, and understand.

[Try Janaganana ↗](https://janaganana-squadron.vercel.app/)

</div>

<sub>No project source-code licence has been selected. Third-party dependencies retain their own licences; see the [technical guide](docs/TECHNICAL_GUIDE.md#data-handling).</sub>
