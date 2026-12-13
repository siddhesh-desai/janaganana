import { WebSocket } from "ws";
import { readFile } from "node:fs/promises";
import { exportJSON, exportCSV } from "../lib/engine/export";
import { targets, fieldFor, answerFor } from "../lib/engine/session";
import { censusSurveys } from "../lib/survey/census";
async function main() {
  const base = process.env.CONVERSATION_TEST_URL ?? "http://localhost:3100";
  const r = await fetch(base + "/api/conversations", {
    method: "POST",
    headers: { origin: base, "content-type": "application/json" },
    body: JSON.stringify({
      surveyId: censusSurveys[0].id,
      locale: "en-IN",
      consent: true,
      accessCode: process.env.CONVERSATION_DEMO_ACCESS_CODE ?? "local-test",
    }),
  });
  if (!r.ok) throw new Error("Create failed " + r.status);
  const c = await r.json(),
    cookie = r.headers.get("set-cookie")!.split(";")[0];
  const audio = await readFile(process.argv[2]);
  let partial = 0,
    final = 0,
    updated = 0;
  const durable = (await (await fetch(base + "/api/conversations")).json())
    .durable;
  const epoch = crypto.randomUUID();
  let sequence = 0;
  const ws = new WebSocket(
    base.replace("http", "ws") +
      "/api/conversation-stream?id=" +
      c.id +
      "&epoch=" +
      epoch,
    { headers: { origin: base, cookie } },
  );
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      ws.close();
      reject(new Error("Live test timeout"));
    }, 120000);
    ws.on("error", reject);
    ws.on("message", async (raw) => {
      const e = JSON.parse(raw.toString());
      if (e.event === "session.begin") {
        for (let i = 0; i < audio.length; i += 3200) {
          const raw = audio.subarray(i, i + 3200);
          if (durable) {
            const framed = Buffer.alloc(raw.length + 4);
            framed.writeUInt32BE(sequence++);
            raw.copy(framed, 4);
            ws.send(framed);
          } else ws.send(raw);
          await new Promise((r) => setTimeout(r, 100));
        }
        ws.send(JSON.stringify({ event: "end", lastSequence: sequence - 1 }));
      }
      if (e.event === "transcript.partial") partial++;
      if (e.event === "transcript.final") final++;
      if (e.event === "draft.updated") updated++;
      if (e.event === "error") reject(new Error("Stream error " + e.code));
    });
    ws.on("close", () => {
      clearTimeout(timer);
      resolve();
    });
  });
  let state = await (
    await fetch(base + "/api/conversations/" + c.id, { headers: { cookie } })
  ).json();
  for (
    let attempt = 0;
    durable &&
    state.clips.some((x: { status: string }) => x.status === "processing") &&
    attempt < 90;
    attempt++
  ) {
    await new Promise((r) => setTimeout(r, 1000));
    state = await (
      await fetch(base + "/api/conversations/" + c.id, { headers: { cookie } })
    ).json();
  }
  console.log(
    JSON.stringify({
      partialEvents: partial,
      finalEvents: final,
      draftUpdates: updated,
      storedSegments: state.clips?.length,
      proposals: state.clips?.reduce(
        (n: number, x: { proposals: unknown[] }) => n + x.proposals.length,
        0,
      ),
      statuses: state.clips?.map((x: { status: string }) => x.status),
    }),
  );
  let latest = state;
  for (
    let attempt = 0;
    latest.streamingUntil > Date.now() && attempt < 20;
    attempt++
  ) {
    await new Promise((r) => setTimeout(r, 100));
    latest = await (
      await fetch(base + "/api/conversations/" + c.id, { headers: { cookie } })
    ).json();
  }
  const mutate = async (action: string, extra: object = {}) => {
    const r = await fetch(base + "/api/conversations/" + c.id, {
      method: "POST",
      headers: { origin: base, cookie, "content-type": "application/json" },
      body: JSON.stringify({ action, revision: latest.revision, ...extra }),
    });
    const b = await r.json();
    if (!r.ok) throw new Error(action + ": " + b.error);
    latest = b;
  };
  if (
    (latest.jobs ?? []).some((j: { kind: string }) =>
      j.kind.includes("extract"),
    )
  )
    throw new Error("LLM extraction ran before Complete");
  if (
    Object.values(latest.session.data.answers).some(
      (a: any) => a.state !== "missing",
    )
  )
    throw new Error("Draft changed during recording");
  console.log(
    "Recording remained transcript-only; zero extraction jobs before Complete: passed",
  );
  await mutate(
    "finish",
    durable ? { manifest: { [epoch]: sequence - 1 } } : {},
  );
  for (let attempt = 0; attempt < 120; attempt++) {
    await new Promise((r) => setTimeout(r, 1000));
    latest = await (
      await fetch(base + "/api/conversations/" + c.id, { headers: { cookie } })
    ).json();
    if (
      latest.analysis?.status === "done" &&
      (latest.jobs ?? []).every(
        (j: any) => j.status === "done" || j.status === "cancelled",
      )
    )
      break;
  }
  if (latest.analysis?.status !== "done")
    throw new Error(
      "Completed-interview extraction failed: " + latest.analysis?.error,
    );
  const captured = Object.values(latest.session.data.answers).filter(
    (a: any) => a.state === "captured",
  ).length;
  if (!captured) throw new Error("Typed output did not populate the form");
  if (
    latest.jobs.filter((j: any) => j.kind === "extract-interview").length !== 1
  )
    throw new Error("Expected one extraction job for the complete interview");
  for (const item of latest.clips
    .flatMap((x: any) => x.proposals)
    .filter((x: any) => x.status === "pending"))
    await mutate("reject", { proposalId: item.id });
  console.log(
    "One completed-conversation extraction job populated " +
      captured +
      " typed household answers",
  );
  for (const target of targets(latest.session)) {
    if (
      answerFor(latest.session, target)?.state === "missing" &&
      fieldFor(latest.session, target)?.allowUnknown
    )
      await mutate("answer", { target, state: "unknown" });
  }
  await mutate("complete", { reviewed: true });
  if (
    !exportJSON(latest.session).includes("survey-response-v1") ||
    !exportCSV(latest.session).includes("session_id")
  )
    throw new Error("Exports failed");
  await mutate("reopen");
  console.log(
    "Review, manual follow-ups, completion, JSON/CSV export and reopen: passed",
  );
  await fetch(base + "/api/conversations/" + c.id, {
    method: "DELETE",
    headers: { origin: base, cookie },
  });
  if (
    !partial ||
    !final ||
    !updated ||
    state.clips.some((x: { status: string }) => x.status !== "done")
  )
    throw new Error("Live pipeline failed");
}
void main().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
