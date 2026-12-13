# Contributing

Use Node.js 24 and run `npm ci`. Start local development with `npm run dev`.

## Before changing code

Read [`AGENTS.md`](AGENTS.md) and the relevant documentation bundled with the installed Next.js version. The app uses newer App Router behavior; avoid assuming an older Next.js convention.

The current product supports English and Hindi. Marathi strings remain for schema compatibility; older Marathi drafts reopen in Hindi. Keep the current UI and the reusable survey engine separate.

## Project boundaries

- `app/`: route files, persistent survey layout, CSS, and health endpoint.
- `components/`: setup, focused voice interface, manual form, review and orchestration.
- `lib/survey/`: serializable definitions and repository interface. Add surveys through validated definitions.
- `lib/engine/`: extraction, atomic validation, conflicts, corrections, evidence, history and exports.
- `lib/voice-interview.ts`, `lib/browser-tts.ts`: speech sequencing and browser playback. Keep late/cancelled callbacks from mutating a newer turn.
- `lib/storage.ts`: validated browser-local draft loading and compatibility.
- `fixtures/`: explicitly fictional replay inputs.
- `tests/`: domain and simulated browser integration tests.

The current renderer includes household-specific presentation copy. A future form builder should produce `SurveyDefinition` data, publish immutable versions, and pin each response to its original definition. See the [Round 3 sequence](docs/TECHNICAL_GUIDE.md#round-3-sequence) in the technical guide.

## Validation

```sh
npm test
npm run typecheck
npm run build
```

GitHub Actions runs these checks for pushes to `main` and pull requests. Action versions are pinned to commit SHAs.

Use the existing Prettier configuration/defaults for changed files. `npm run format` formats the source tree. Tests should exercise observable behavior or a meaningful failure case. Voice tests simulate browser adapters; test real audio separately on the intended devices.

Update the README and relevant guides when behavior, commands, supported languages, routes, or deployment assumptions change. The historical design proposal is not a statement that every proposed feature shipped.

## Repository contents

Commit source, tests, fictional fixtures, package manifests/lockfile, Docker configuration and docs. Keep `.env` files, credentials, private keys, local agent configuration, dependencies, generated builds, coverage, logs and respondent exports out of Git. `.env.example` contains no secrets.

No project source-code licence has been selected. Do not add a permissive licence or change distribution terms without the owner's decision. Dependencies retain their own licences.
