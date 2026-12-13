import { audioBuffer } from "./local-buffer";
export async function startRealtime(
  id: string,
  onEvent: (event: Record<string, unknown>) => void,
) {
  const epoch = crypto.randomUUID();
  let sequence = 0;
  let pendingSaves = Promise.resolve();
  const capabilities = await (await fetch("/api/conversations")).json();
  const durable = !!capabilities.durable;
  if (durable) {
    for (const f of await audioBuffer.all())
      if (Date.now() - f.createdAt > 86400000) await audioBuffer.remove(f.key);
  }
  const sendFrame = (data: ArrayBuffer) => {
    const seq = sequence++;
    pendingSaves = pendingSaves
      .then(async () => {
        if (durable) {
          await audioBuffer.put({
            key: `${id}/${epoch}/${seq}`,
            id,
            epoch,
            sequence: seq,
            audio: data,
            createdAt: Date.now(),
          });
          const manifest = JSON.parse(
            localStorage.getItem(`audio-manifest-${id}`) ?? "{}",
          );
          manifest[epoch] = seq;
          localStorage.setItem(
            `audio-manifest-${id}`,
            JSON.stringify(manifest),
          );
          if (
            (await audioBuffer.all()).filter((f) => f.id === id).length >= 3000
          ) {
            stop();
            onEvent({
              event: "error",
              message:
                "Five-minute local buffer reached; recover audio before continuing.",
            });
          }
        }
        if (ws.readyState === WebSocket.OPEN) {
          if (durable) {
            const framed = new Uint8Array(data.byteLength + 4);
            new DataView(framed.buffer).setUint32(0, seq, false);
            framed.set(new Uint8Array(data), 4);
            ws.send(framed);
          } else ws.send(data);
        }
      })
      .catch(() => {
        stop();
        onEvent({
          event: "error",
          message: "Local audio storage failed. Recording paused.",
        });
      });
  };
  const ws = new WebSocket(
    `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/api/conversation-stream?id=${encodeURIComponent(id)}&epoch=${epoch}`,
  );
  let stop: () => void = () => ws.close();
  try {
    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => {
        ws.close();
        reject(
          new Error(
            "The streaming server did not connect. Try starting the microphone again.",
          ),
        );
      }, 20000);
      ws.onmessage = (e) => {
        const event = JSON.parse(e.data);
        if (event.event === "session.begin") {
          clearTimeout(timeout);
          resolve();
        }
        if (event.event === "audio.ack")
          void audioBuffer.remove(`${id}/${epoch}/${event.sequence}`);
        if (event.event === "stream.limit") stop();
        onEvent(event);
      };
      ws.onerror = () => {
        clearTimeout(timeout);
        reject(new Error("Streaming connection failed"));
      };
      ws.onclose = () => {
        clearTimeout(timeout);
        reject(new Error("Streaming connection closed"));
      };
    });
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1 },
    });
    let context: AudioContext | undefined;
    try {
      if (ws.readyState !== WebSocket.OPEN)
        throw new Error(
          "The connection closed before the microphone was ready.",
        );
      context = new AudioContext({ sampleRate: 16000 });
      if (context.sampleRate !== 16000)
        throw new Error("This browser cannot capture at 16 kHz");
      await context.audioWorklet.addModule("/audio/pcm-worklet.js");
      const source = context.createMediaStreamSource(stream),
        node = new AudioWorkletNode(context, "conversation-pcm"),
        mute = context.createGain();
      mute.gain.value = 0;
      let pending: number[] = [];
      node.port.onmessage = (e) => {
        for (const value of e.data as Float32Array)
          pending.push(
            Math.round(
              Math.max(-1, Math.min(1, value)) * (value < 0 ? 32768 : 32767),
            ),
          );
        if (pending.length >= 1600) {
          const b = new ArrayBuffer(pending.length * 2),
            v = new DataView(b);
          pending.forEach((n, i) => v.setInt16(i * 2, n, true));
          pending = [];
          sendFrame(b);
          if (ws.readyState !== WebSocket.OPEN || ws.bufferedAmount >= 64000) {
            stop();
            onEvent({
              event: "error",
              message:
                "Network backlog. Recording paused; review the last utterance.",
            });
          }
        }
      };
      source.connect(node);
      node.connect(mute);
      mute.connect(context.destination);
      await context.resume();
      let stopped = false;
      stop = () => {
        if (stopped) return;
        stopped = true;
        node.port.onmessage = null;
        if (pending.length) {
          const b = new ArrayBuffer(pending.length * 2),
            v = new DataView(b);
          pending.forEach((n, i) => v.setInt16(i * 2, n, true));
          sendFrame(b);
        }
        source.disconnect();
        node.disconnect();
        stream.getTracks().forEach((t) => t.stop());
        void context!.close();
        void pendingSaves.then(() => {
          if (ws.readyState === WebSocket.OPEN)
            ws.send(
              JSON.stringify({ event: "end", lastSequence: sequence - 1 }),
            );
        });
        setTimeout(() => ws.close(), 90000);
      };
      ws.onclose = () => {
        const unexpected = !stopped;
        stop();
        if (unexpected)
          onEvent({
            event: "error",
            message:
              "Connection interrupted. Pending audio is retained; use Recover stored audio before finishing.",
          });
        onEvent({ event: "stream.closed" });
      };
      return stop;
    } catch (e) {
      stream.getTracks().forEach((t) => t.stop());
      await context?.close();
      throw e;
    }
  } catch (e) {
    ws.close();
    throw e;
  }
}
