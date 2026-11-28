# Demo guide

Use the same browser and device intended for the presentation. The current app supports English and Hindi; browser speech availability and installed TTS voices vary by device. Use a fictional household.

## Before presenting

1. Start the app using the [deployment guide](DEPLOYMENT.md).
2. Open `/setup`, choose the mode and language, and use **Test question voice** for Self voice. Confirm you can hear it, not just that a voice is listed.
3. Grant microphone permission when prompted. For remote hosting, use HTTPS. `http://localhost:3000` is suitable for local testing; a phone visiting a laptop's plain HTTP LAN address may not permit microphone access.
4. Check one real spoken answer in each demo language on the target browser. Automated tests use simulated speech and do not measure pronunciation or recognition accuracy.
5. Clear only a disposable test session before recording. Keep the manual form as a usable input alternative.

## A three-minute walkthrough

| Time      | Show                                                                                                                                      |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| 0:00–0:20 | The shared-device interview, English/Hindi choices, and three input modes.                                                                |
| 0:20–1:20 | Self voice: question playback, automatic microphone, valid answer preview and three-second progress bar. Edit a name before accepting it. |
| 1:20–1:45 | Tap an option to advance immediately. Use Try again to re-answer without hearing the full question repeated.                              |
| 1:45–2:10 | Assisted voice waits for a screen mic tap; Form entry uses normal inputs and selects.                                                     |
| 2:10–2:45 | Review the completed record, show a correction and its evidence, acknowledge the review, and Submit record. Download JSON or CSV.         |
| 2:45–3:00 | Explain the current limits: browser speech, a local rule parser, and browser-local storage. Survey creation is future work.               |

This timing is a suggested recording outline, not a measured completion time. Use separate clearly labelled clips when showing multiple sessions or modes. Do not present Sample replay as live recognition.

## Scripted household

For a short live run, start with one person and answer each question directly:

| Question       | English answer   | Hindi answer |
| -------------- | ---------------- | ------------ |
| Household size | One              | एक           |
| Full name      | Ramesh Patil     | रमेश पाटिल    |
| Relationship   | Head             | मुखिया        |
| Age            | Forty two        | बयालीस       |
| Education      | Higher secondary | बारहवीं       |
| Occupation     | Farmer           | किसान        |

Names may need spelling correction. Text/number chips in the spoken preview are editable; opening the editor stops the timer. Save & next accepts a valid correction immediately. Tapped choices and typed answers also advance immediately.

For the full three-member scenario, the exact labelled inputs are in [`fixtures/demo.ts`](../fixtures/demo.ts): Ramesh (42, head, higher secondary, farmer), Sunita (38 corrected to 39, spouse, graduate, teacher), Aarav (10, son, primary, not applicable). Household size plus five fields for each member produces 16 resolved fields.

## Show a recoverable error

- Give an out-of-range age: the record should stay unchanged and request another answer.
- Leave a required field missing: review should block submission.
- Give a conflicting value without correction language: it requires explicit confirmation.
- Refresh an interview: the draft returns, with the microphone paused until a deliberate tap.

## Evidence to record

Keep actual observations separate from targets: browser/device, language, scripted expected answers, captured answers before manual correction, corrections, elapsed time including review, failures, and whether the interview completed. A completed scripted interview does not establish field accuracy for unrestricted speech.
