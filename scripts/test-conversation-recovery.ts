import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { censusSurveys } from "../lib/survey/census";
async function main() {
  const base = process.env.CONVERSATION_TEST_URL ?? "http://localhost:3100";
  const created = await fetch(base + "/api/conversations", {
    method: "POST",
    headers: { origin: base, "content-type": "application/json" },
    body: JSON.stringify({
      surveyId: censusSurveys[0].id,
      locale: "en-IN",
      consent: true,
      accessCode: "local-test",
    }),
  });
  assert.equal(created.status, 200);
  let state = await created.json();
  const id = state.id,
    cookie = created.headers.get("set-cookie")!.split(";")[0],
    epoch = randomUUID(),
    audio = await readFile(process.argv[2]);
  const headers = { origin: base, cookie };
  const chunks: Buffer[] = [];
  for (let i = 0; i < audio.length; i += 3200)
    chunks.push(audio.subarray(i, i + 3200));
  const upload = (sequence: number, body: Buffer) =>
    fetch(
      `${base}/api/conversations/${id}/audio?epoch=${epoch}&sequence=${sequence}`,
      { method: "POST", headers, body: new Uint8Array(body) },
    );
  assert.equal((await upload(0, chunks[0])).status, 200);
  assert.equal((await upload(0, chunks[0])).status, 200);
  assert.equal(
    (await upload(0, Buffer.alloc(chunks[0].length, 7))).status,
    400,
  );
  let r = await fetch(`${base}/api/conversations/${id}`, {
    method: "POST",
    headers: { ...headers, "content-type": "application/json" },
    body: JSON.stringify({
      action: "finish",
      revision: state.revision,
      manifest: { [epoch]: chunks.length - 1 },
    }),
  });
  assert.equal(r.status, 400);
  for (let i = 1; i < chunks.length; i++)
    assert.equal((await upload(i, chunks[i])).status, 200);
  const recover = () =>
    fetch(
      `${base}/api/conversations/${id}/audio?epoch=${epoch}&recover=true&lastSequence=${chunks.length - 1}`,
      { method: "POST", headers },
    );
  assert.equal((await recover()).status, 200);
  assert.equal((await recover()).status, 200);
  for (let attempt = 0; attempt < 120; attempt++) {
    await new Promise((r) => setTimeout(r, 1000));
    state = await (
      await fetch(`${base}/api/conversations/${id}`, { headers: { cookie } })
    ).json();
    if (
      state.clips.length &&
      state.clips.every((x: { status: string }) => x.status === "done")
    )
      break;
  }
  assert.ok(state.clips.length);
  assert.ok(state.clips.every((x: { status: string }) => x.status === "done"));
  assert.equal(
    state.jobs.filter((j: { kind: string }) => j.kind === "recover").length,
    1,
  );
  assert.equal(
    state.jobs.filter((j: any) => j.kind.includes("extract")).length,
    0,
  );
  const finish = await fetch(`${base}/api/conversations/${id}`, {
    method: "POST",
    headers: { ...headers, "content-type": "application/json" },
    body: JSON.stringify({
      action: "finish",
      revision: state.revision,
      manifest: { [epoch]: chunks.length - 1 },
    }),
  });
  assert.equal(finish.status, 200);
  for (let attempt = 0; attempt < 120; attempt++) {
    await new Promise((r) => setTimeout(r, 1000));
    state = await (
      await fetch(`${base}/api/conversations/${id}`, { headers: { cookie } })
    ).json();
    if (state.analysis?.status === "done") break;
  }
  assert.equal(state.analysis?.status, "done");
  assert.ok(
    Object.values(state.session.data.answers).some(
      (a: any) => a.state === "captured",
    ),
  );
  console.log(
    "Interrupted upload, duplicate upload, changed-content rejection, missing-manifest barrier, idempotent recovery job, stored PCM replay, finalized transcript and Gemini proposals: passed",
  );
  await fetch(`${base}/api/conversations/${id}`, { method: "DELETE", headers });
  assert.equal(
    (await fetch(`${base}/api/conversations/${id}`, { headers: { cookie } }))
      .status,
    404,
  );
  console.log("Deletion immediately denies access: passed");
}
void main().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
