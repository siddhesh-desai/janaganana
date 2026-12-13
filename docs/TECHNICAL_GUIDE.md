# Technical guide

Implementation details, browser behavior, architecture, and current limitations. For startup and the judge walkthrough, see the [README](../README.md).

For the server-backed Conversation Interview mode, survey guidance, selected-language translation, durable audio and worker setup, see [Conversation Interview](CONVERSATION.md). The browser-local storage and bounded parser descriptions below apply to Self voice, Assisted voice and Form entry.

> The five-field household examples below describe the original engine fixture, not the current setup catalog. Setup now offers Houselisting and Housing Census and Population Enumeration. Use the [demo guide](DEMO.md) for the current interface.

## Pages and browser navigation

The landing-page language switch offers English (`/?lang=en`) and Hindi (`/?lang=hi`), including the previews, impact calculator, methodology, and page metadata. The selected language is shareable and survives refresh.

`/` introduces Janaganana with illustrated workflows, an interactive interview-mode preview, and an impact scenario calculator. Survey buttons lead to `/setup`, a full-screen language → survey → entry-mode wizard. Back preserves selections, and a saved interview can be resumed from any step. Each interview mode has a route: `/interview/self`, `/interview/assisted`, and `/interview/form`. `/interview` restores the saved mode. `/review` checks the current record, and `/complete` shows the submitted record and exports.

The landing page includes compact Census 2027 phase cards and the official self-enumeration → SE ID → enumerator-visit sequence. Timeline sources were checked on 30 November 2026 against the [latest PIB update](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2337054&lang=1&reg=1). Both phase questionnaires can be explored in each mode. Secure cross-device draft handoff, visit tracking and official portal integration remain proposed work.

The impact calculator separates Phase 1 (20 → 14 minutes), Phase 2 (30 → 21 minutes for an illustrative three-member household), and a future verification visit (12 → 8 minutes with a prepared draft). These are unvalidated planning budgets, including checks and review, not measured savings or official census completion times. Coverage uses the historical Census 2011 baseline of 249,501,663 households ([MoSPI Statement 5.01](https://mospi.gov.in/sites/default/files/reports_and_publication/statistical_publication/EnviStats/Statement_No_5.01_18.pdf)), not a current household forecast. Results represent elapsed session hours, not staff hours or cash savings, and assume no avoided visits. Scenarios must not be added together. Timings and methodology are expandable; 10% and All India coverage presets remain.

The shared Next.js layout retains the current interview across page changes. Browser Back/Forward updates the screen. Refresh/direct links restore the browser-local draft, with voice capture paused until a deliberate tap. A missing draft returns to setup; a mode URL cannot reinterpret a saved session as another mode; opening `/complete` cannot bypass review and submission. Leaving a pending speech preview through browser navigation discards it rather than saving it late. URLs contain no respondent answers. These routes refer to this device’s draft, so sharing a link does not share a response.

## Original household engine fixture

The following examples apply to `householdSurvey` in `lib/survey/household.ts`, the original short engine fixture. Current setup selects language → survey → entry mode and offers the two census-inspired questionnaires.

1. Select English or Hindi and Self voice, Assisted voice, or Form entry for a session using the original household definition.
2. Start a live interview. Say or enter the household size, for example `3`. Empty member slots are created from that explicit count.
3. Give a labelled answer: `My name is Ramesh Patil, age 42, head, higher secondary, occupation is farmer.` The five member fields update together.
4. The next empty member becomes active. Use the examples below the interview controls to guide a fictional scenario. You can change names and ages.
5. Correct an answer: `Actually Sunita Patil age is 39.` A conflicting value without correction language requires explicit confirmation.
6. Open a field's evidence icon to inspect its source. Edit fields directly if speech or parsing fails. Unknown/refused is available only where the survey permits it.
7. Review. Missing information, count mismatches, or more than one household head prevent confirmation.
8. Acknowledge the review and confirm. Download JSON or CSV. Reopen explicitly before making further changes.

For multiple-choice questions, the app reads option names as a natural comma-separated list, without spoken numbers, and displays matching choice buttons. Voice mode uses simple option pills. Say a label, alias, number, or `option two`, or tap a choice. Option numbers only apply to the currently active multiple-choice field. Tapping interrupts playback/capture and records a manual selection; Self voice continues automatically and Assisted voice waits for the next mic tap. Changes to existing values still require conflict confirmation.

Say **repeat the question**, **read the options**, **let me try again**, or **pause**. Hindi equivalents include **फिर से पूछिए**, **विकल्प बताइए**, and **रुको**. Commands must be standalone utterances; a name or occupation containing one of these words remains data. Try again gives a short invitation and opens the microphone without repeating the question. Explicit repeat/options commands still read the question/options. Previous answers remain unchanged; to change a previous answer, select that field or give an explicit named correction. Restarting hands-free resets the retry allowance.

The built-in fictional household and translations are in `fixtures/demo.ts`. The three-member scenario resolves **16 fields**, including household size.

The active UI supports English and Hindi. Marathi translations remain in the survey schema for compatibility; older Marathi drafts reopen in Hindi with all answers and evidence preserved.

## Input modes and limitations

- **Self voice:** TTS asks one question at a time, then the microphone starts automatically. Accepted spoken answers have a two-second editable preview. The next question starts automatically.
- **Assisted voice:** The question stays on screen with no TTS. A respondent or helper reads it. Tap **Start answer** to open the mic; tap **Finish answer** or let browser endpointing finish. After accepting the answer, the next question waits for another mic tap. Tapped options and typed answers advance immediately.
- **Form entry:** Dictate into focused text fields with the installed Wispr Flow desktop app/mobile keyboard, or type and select answers. The form includes a compact setup guide and text-field focus hints. Numeric/date fields and dropdowns retain their usual controls. This uses external text insertion, not an embedded Wispr SDK or a browser button that starts Flow. A responsive conventional form provides validation, repeatable member sections, and Review & submit. No speech recognition or TTS is invoked; the page requests microphone permission on entry for the voice modes. Answers save on blur; review also saves the final focused field. All modes reach the same review and explicit **Submit record** step, which confirms the browser-local record for export.
- **Feedback:** Quiet sine-tone cues, enabled by default, mark microphone ready, detected speech, valid capture, and retry/error. A teal microphone indicator and explicit status distinguish an open mic and detected speech from idle purple. Speech detection is based on browser speech events/transcript activity, not a measured raw-audio level meter.
- **Browser microphone:** Web Speech API when available in a secure browser context. Press to record, stop, inspect the final transcript, then use the answer. There is no automatic submission of interim results. Browser speech availability and online processing depend on browser, locale, device, and provider. In Self voice, starting reads the active question aloud, opens the microphone after playback finishes, and processes a final answer after browser endpointing or approximately two seconds without transcript updates. Hands-free mode opens a focused full-viewport voice screen with one question at a time. Valid browser-microphone answers are shown in a two-second confirmation window before they are applied to the draft. Tapped choices and submitted typed answers are deliberate actions: after validation they save and advance immediately, without the countdown. Existing-value conflicts still require explicit resolution. **Confirm & next** accepts immediately; **Try again** discards the pending answer without changing the draft. Tap the spoken answer (for a single editable value) or any captured text/number chip to correct spelling or a value. Opening the editor immediately stops auto-confirm, even near the deadline. **Save & next** validates the edit, preserves the original speech value/evidence in the correction history, and advances immediately. Invalid edits remain open with the timer paused; Cancel restores a fresh two-second window when hands-free is running. A smooth, labelled **Auto-confirm answer** progress bar fills across the same two-second window. Otherwise the answer is accepted automatically and the next question begins. Pausing freezes the countdown; resuming gives a fresh two seconds. Invalid/ambiguous answers never receive this acceptance window. Final survey confirmation remains a separate manual step. Leaving voice view keeps an already validated pending answer and returns to setup. Resume preserves the saved mode. Microphone permission is requested when the page opens, and the permission-check stream is immediately released. The initial button press and browser microphone permission are required; some mobile browsers may require additional gestures. **Pause hands-free** stops playback/capture immediately. Unclear answers, invalid values, and no speech trigger a short re-answer prompt without repeating the question in Self voice; Assisted voice remains silent. After two automatic retries for the current question, the app pauses for manual help. Conflicts and permission errors pause immediately. Explicit unknown/refused answers remain governed by the survey’s field policy. Switching away from the tab also pauses capture. Final record confirmation remains manual. Choose Assisted voice at setup for respondent/interviewer-led questions with an on-screen microphone control and no TTS requirement. Setup checks the selected language’s voice automatically in the background. The playback adapter waits up to 2.5 seconds for delayed voice discovery, retains the utterance through playback, and cancels pending discovery when paused or switched. It never silently selects an English voice for Hindi. If the language is missing, Self voice is unavailable until the device exposes it; Assisted voice and Form entry still work. On Mac, download English/Hindi from Accessibility → Read & Speak (or Spoken Content) → System voice → Manage voices, then reload the page. On Android, use Accessibility → Text-to-speech output → Install voice data. Regional TTS voices depend on the device’s installed voices; there is no cloud TTS dependency. Test actual Hindi/English speech on the intended Chrome environment before a live presentation. This repository's automated tests do not establish real-world speech accuracy.
- **Dictation / typed text:** enter text or use an installed system dictation tool such as Wispr Flow. The app does not detect which external dictation product supplied the text and has no native Wispr API integration. Editing a browser transcript changes its source to dictation/typed text.
- **Example answers:** inserting a guided sample labels that answer as replay and processes it with the same parser and reducer.

Extraction is currently a bounded, **local rule parser**, not a general multilingual AI model. It supports field labels, configured select aliases, Arabic/Devanagari digits, bounded English/Hindi number words, common spoken birth-date formats, digit-sequence identifiers, direct active-field answers, and basic named corrections. Birth dates normalize to ISO, while original speech remains in source evidence; incomplete or invalid dates are rejected. For reliable multi-field text, separate labelled details with commas. It does not automatically create or identify people from arbitrary narrative speech, infer occupations from age, or identify speakers. Ambiguous references request clarification. Some interface guidance remains English when a regional interview language is selected. Fluent-speaker review of translations and real-device speech evaluation remain release tasks.

Cloud extraction/transcription, account sync, user-created forms, conditional branching, publication, and survey management are not shipped. No extraction-accuracy percentage or productivity saving has been measured or claimed.

## Extend to other surveys

Survey forms are **data**, separate from the interview engine:

```text
SurveyRepository -> validated SurveyDefinition -> version-pinned Session
                                              |
input -> ExtractionProvider -> patches -> deterministic reducer
                                              |
                                  review -> confirmation -> export
```

- `lib/survey/schema.ts`: validated, serializable form contract. Localized questions, required/unknown policy, integer/text/select fields, options/aliases, repeatable groups, and declarative cross-field constraints.
- `lib/survey/household.ts`: the first form, including all household-specific fields and constraints.
- `lib/survey/registry.ts`: repository boundary for listing/getting published definitions. Currently an in-memory catalog. The page resolves its survey here and passes the definition into the generic application.
- `lib/engine/session.ts`: generic state, atomic validated updates, conflicts, stale-response/duplicate protection, history, undo, completion and reopening. No census field IDs.
- `lib/interview-dialogue.ts`: survey-independent command detection, localized comma-separated spoken options, backwards-compatible numbered-choice recognition, and a bounded per-question retry policy.
- `components/voice-stage.tsx`: full-viewport voice UI with one active question, an accessible focus boundary, option pills, transcripts, pause/resume, and captured-answer preview.
- `lib/confirmation-timer.ts`: cancellable, single-fire two-second acceptance countdown; stale/cancelled timers cannot advance another question.
- `lib/engine/extract.ts`: extraction-provider interface and local parser driven by field hints/options. New extraction providers propose the same patches and never mutate records.
- `lib/engine/edit-captured.ts`: generic validated corrections to pending speech values, retaining original evidence and manual edit provenance.
- `lib/engine/export.ts`: definition-aware JSON and generic long-form CSV, one row per answer. JSON includes the pinned survey definition, provenance, review state, and history. Spreadsheet formula prefixes are neutralised.
- `lib/storage.ts`: browser draft persistence. The saved definition travels with the response; a future form edit cannot reinterpret earlier responses.
- `components/survey-app.tsx`: survey renderer and current product shell. Pass another validated definition to render its fields. Product copy and the guided fixture are currently tailored to the household demo; these should become per-survey presentation data when adding the Round 3 catalog.

`tests/engine.test.ts` proves an unrelated visitor-feedback survey can extract, validate, confirm and export using the same engine. The future form builder should produce `SurveyDefinition` JSON, rather than generate application code.

### Round 3 sequence

1. Add a builder that writes draft definitions validated by `surveySchema`.
2. Add preview using the existing renderer and synthetic responses.
3. Implement a durable `SurveyRepository` plus ownership/access checks; publish immutable versions.
4. Add a catalog and a survey route to resolve a published ID/version.
5. Keep response sessions pinned to their original definition. Publish changes as a new version; handle migrations explicitly.
6. Add field renderers, extraction support, and validation for new field types as a coordinated change. Add declarative conditional visibility with cycle detection and deterministic ordering when needed.

There is intentionally no form-builder button, fake catalog, account flow, or placeholder backend in the current app.

## Design and accessibility

UX4G-inspired semantic colours, Noto Sans with explicit Devanagari coverage, restrained cards, large phone controls, visible source information, and a persistent mobile review action. Fonts are bundled locally. Hands-free sequencing is isolated in `lib/voice-interview.ts`, with injectable recognition/playback adapters and cancellation of stale callbacks. Recording motion only runs while recording and respects reduced-motion preferences. Keyboard input, field editing, focus indicators, modal focus trapping, and live status announcements are implemented. This is not a claim of formal accessibility certification or government affiliation.

References: [UX4G colours](https://www.ux4g.gov.in/foundations/color), [typography](https://www.ux4g.gov.in/foundations/typography), [accessibility](https://www.ux4g.gov.in/foundations/accessibility), [SpeechRecognition](https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition), [Next.js standalone deployment](https://nextjs.org/docs/app/api-reference/config/next-config-js/output).

## Check

```sh
npm test
npm run typecheck
npm run build
```

Tests cover the English/Hindi demo and legacy Marathi extraction, new fictional values, value bounds, conflicting updates, corrections/undo, exact quote checks, idempotency, stale responses, ambiguity, unknown/refused policy, completeness, immutable confirmation, CSV escaping, and a second survey. Voice-cycle tests cover playback-before-listening, automatic endpointing, final-only submission, recoverable no-speech, pause, stale callbacks, permission errors, and timeouts with simulated browser adapters. Dialogue tests cover commands without record mutation, numeric/ordinal choices, multilingual comma-separated options, and retry limits. Confirmation timing tests cover the full two-second window, cancellation, pause/resume, stale timer replacement, and synchronized progress. Direct-answer mode is tested without TTS and when cancelling existing playback. DOM integration tests simulate browser audio and verify speech-only previews, spelling edits, immediate choice/typed acceptance, input focus, validation failures, and cancellation near the auto-confirm deadline. Actual audio quality still requires real-device testing. These are engineering checks, not a field accuracy study.

## Data handling

The application stores fictional structured answers, short source excerpts, and change history in this browser's local storage. It does not record audio, retain a separate transcript log, send transcripts to an application server, or include transcript analytics. Vercel Speed Insights is mounted in the app layout for performance monitoring on supported deployments. Browser speech itself may send audio to the browser vendor's recognition service. Local storage is not encrypted and is not appropriate for sensitive real census data. Clear session deletes the draft and history; downloaded files remain on your device. Cloud backup and cross-device sync are absent.

Third-party dependencies retain their respective licences. Fontsource Noto fonts use the SIL Open Font License; Lucide uses ISC; Next.js and React use MIT. See installed dependency notices for exact terms. UX4G is a design reference; no government emblems or claims of endorsement are used. Select a project source-code licence before public distribution.
