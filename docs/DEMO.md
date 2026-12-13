# Demo guide

Open the [live demo](https://janaganana-squadron.vercel.app/) or run the app locally using the [deployment guide](DEPLOYMENT.md). Use the same browser and device intended for the presentation. The current app supports English and Hindi; browser speech availability and installed TTS voices vary by device. Use a fictional household.

## Before presenting

1. Start the app using the [deployment guide](DEPLOYMENT.md).
2. Open `/setup`, choose English or Hindi, choose a questionnaire, then choose Self voice. Start a disposable session to confirm you can hear the question. The current catalog offers Houselisting and Housing Census and Population Enumeration.
3. Grant microphone permission when prompted. For remote hosting, use HTTPS. `http://localhost:3000` is suitable for local testing; a phone visiting a laptop's plain HTTP LAN address may not permit microphone access.
4. Check one real spoken answer in each demo language on the target browser. Automated tests use simulated speech and do not measure pronunciation or recognition accuracy.
5. Clear only a disposable test session before recording. Keep the manual form as a usable input alternative.

## A three-minute walkthrough

| Time      | Show                                                                                                                                                     |
| --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0:00–0:20 | The shared-device interview, English/Hindi choices, and three input modes.                                                                               |
| 0:20–1:20 | Self voice: question playback, automatic microphone, valid answer preview and two-second progress bar. Edit a name before accepting it.                  |
| 1:20–1:45 | Tap an option to advance immediately. Use Try again to re-answer without hearing the full question repeated.                                             |
| 1:45–2:10 | Assisted voice waits for a screen mic tap; Form entry uses normal inputs and selects.                                                                    |
| 2:10–2:45 | Show review validation, a correction, and its evidence. If you prepared a complete fictional record, acknowledge review, submit, and export JSON or CSV. |
| 2:45–3:00 | Explain the current limits: browser speech, a local rule parser, and browser-local storage. Survey creation is future work.                              |

This timing is a suggested recording outline, not a measured completion time. Use separate clearly labelled clips when showing multiple sessions or modes. Do not present Sample replay as live recognition.

## Sample answers for the current setup

For a short capture demo, choose **English → Houselisting and Housing Census → Self voice** (or Form entry). Answer the active question directly. These are the opening items of the full questionnaire, not a complete record:

| Question                  | English answer | Hindi answer |
| ------------------------- | -------------- | ------------ |
| Building number           | 12             | १२           |
| Census house number       | 12             | १२           |
| Floor material            | Cement         | सीमेंट         |
| Wall material             | Burnt brick    | पक्की ईंट      |
| Roof material             | Concrete       | कंक्रीट        |
| Use of census house       | Residence      | आवास         |
| Condition                 | Good           | अच्छी         |
| Household number          | 1              | १            |
| Persons normally residing | 3              | ३            |
| Head of household         | Ramesh Patil   | रमेश पाटिल    |

Names may need spelling correction. Text/number chips in the spoken preview are editable; opening the editor stops the timer. Save & next accepts a valid correction immediately. Tapped choices and typed answers also advance immediately.

Continue through the remaining on-screen questions with consistent fictional answers to demonstrate submission. Review blocks incomplete records. For a three-minute presentation, capture a few answers live and use a separately prepared complete fictional session or a clearly labelled clip for submission/export. Drafts stay in the browser: prepare another session in a separate browser profile if you need both ready at once.

### Original household engine fixture

[`fixtures/demo.ts`](../fixtures/demo.ts) contains the original five-field-per-person household example: Ramesh (42, head, higher secondary, farmer), Sunita (38 corrected to 39, spouse, graduate, teacher), and Aarav (10, son, primary, not applicable). Household size plus five fields for each member produces 16 resolved fields in that fixture. This tests the reusable engine; it is not the questionnaire shown in the current setup catalog.

## Show a recoverable error

- Give an out-of-range age: the record should stay unchanged and request another answer.
- Leave a required field missing: review should block submission.
- Give a conflicting value without correction language: it requires explicit confirmation.
- Refresh an interview: the draft returns, with the microphone paused until a deliberate tap.

## Evidence to record

Keep actual observations separate from targets: browser/device, language, scripted expected answers, captured answers before manual correction, corrections, elapsed time including review, failures, and whether the interview completed. A completed scripted interview does not establish field accuracy for unrestricted speech.
