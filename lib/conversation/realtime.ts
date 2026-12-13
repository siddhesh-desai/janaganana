import { audioBuffer } from "./local-buffer";

export type MicrophoneStartup = "permission" | "audio" | "connection";

export async function startRealtime(
  getConversationId: (signal: AbortSignal) => Promise<string>,
  onEvent: (event: Record<string, unknown>) => void,
  {
    signal,
    onStartup,
  }: {
    signal?: AbortSignal;
    onStartup?: (phase: MicrophoneStartup) => void;
  } = {},
) {
  const startup = new AbortController();
  const abort = () => startup.abort(signal?.reason);
  signal?.throwIfAborted();
  signal?.addEventListener("abort", abort, { once: true });
  const aborted = new Promise<never>((_, reject) => {
    startup.signal.addEventListener(
      "abort",
      () => reject(startup.signal.reason),
      { once: true },
    );
  });
  let timer: ReturnType<typeof setTimeout> | undefined;
  function phase(status: MicrophoneStartup, timeout: number, message: string) {
    clearTimeout(timer);
    timer = setTimeout(() => startup.abort(new Error(message)), timeout);
    onStartup?.(status);
  }

  let stream: MediaStream | undefined;
  let audioContext: AudioContext | undefined;
  let socket: WebSocket | undefined;
  let abandoned = false;
  function releaseMicrophone() {
    stream?.getTracks().forEach((track) => track.stop());
    if (audioContext) void audioContext.close().catch(() => {});
  }

  try {
    if (!navigator.mediaDevices?.getUserMedia)
      throw new Error(
        "Open this page on HTTPS or localhost to use the microphone.",
      );

    phase(
      "permission",
      30000,
      "Microphone permission timed out. Allow access in your browser and try again.",
    );
    const context = new AudioContext({ sampleRate: 16000 });
    audioContext = context;
    // Begin resuming in the click handler, before permission or network awaits.
    const audioReady = context.resume();
    void audioReady.catch(() => {});
    const request = navigator.mediaDevices
      .getUserMedia({ audio: { channelCount: 1 } })
      .then((input) => {
        if (abandoned || startup.signal.aborted)
          input.getTracks().forEach((track) => track.stop());
        else stream = input;
        return input;
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "NotAllowedError")
          throw new Error(
            "Microphone access was denied. Allow it in your browser and try again.",
          );
        if (error instanceof DOMException && error.name === "NotFoundError")
          throw new Error(
            "No microphone was found. Connect a microphone and try again.",
          );
        throw error;
      });
    const input = await Promise.race([request, aborted]);

    phase(
      "audio",
      10000,
      "The browser could not start audio capture. Try the microphone again.",
    );
    if (context.sampleRate !== 16000)
      throw new Error("This browser cannot capture at 16 kHz");
    await Promise.race([
      Promise.all([
        context.audioWorklet.addModule("/audio/pcm-worklet.js"),
        audioReady,
      ]),
      aborted,
    ]);
    phase(
      "connection",
      20000,
      "Could not connect to live transcription in time. Try the microphone again.",
    );
    const id = await Promise.race([getConversationId(startup.signal), aborted]);
    const durable = await Promise.race([
      fetch("/api/conversations", { signal: startup.signal }).then(
        async (response) => {
          if (!response.ok)
            throw new Error("Could not check conversation availability.");
          const capabilities = await response.json();
          return !!capabilities.durable;
        },
      ),
      aborted,
    ]);
    if (durable) {
      for (const f of await Promise.race([audioBuffer.all(), aborted])) {
        if (Date.now() - f.createdAt > 86400000)
          await Promise.race([audioBuffer.remove(f.key), aborted]);
      }
    }

    const epoch = crypto.randomUUID();
    let sequence = 0;
    let pendingSaves = Promise.resolve();
    const ws = new WebSocket(
      `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/api/conversation-stream?id=${encodeURIComponent(id)}&epoch=${epoch}`,
    );
    socket = ws;
    let stop = () => ws.close();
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
              (await audioBuffer.all()).filter((f) => f.id === id).length >=
              3000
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

    await Promise.race([
      new Promise<void>((resolve, reject) => {
        ws.onmessage = (message) => {
          const event = JSON.parse(message.data);
          if (event.event === "session.begin") resolve();
          if (event.event === "error")
            reject(
              new Error(
                String(event.message ?? "Live transcription failed to start."),
              ),
            );
          if (event.event === "audio.ack")
            void audioBuffer.remove(`${id}/${epoch}/${event.sequence}`);
          onEvent(event);
        };
        ws.onerror = () => reject(new Error("Streaming connection failed"));
        ws.onclose = () => reject(new Error("Streaming connection closed"));
      }),
      aborted,
    ]);
    if (ws.readyState !== WebSocket.OPEN)
      throw new Error("Streaming connection closed");
    startup.signal.throwIfAborted();

    const source = context.createMediaStreamSource(input),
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
    let stopped = false;
    let closeTimer: ReturnType<typeof setTimeout> | undefined;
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
      mute.disconnect();
      releaseMicrophone();
      void pendingSaves.then(() => {
        if (ws.readyState === WebSocket.OPEN)
          ws.send(JSON.stringify({ event: "end", lastSequence: sequence - 1 }));
      });
      if (ws.readyState === WebSocket.OPEN)
        closeTimer = setTimeout(() => ws.close(), 90000);
    };
    ws.onclose = () => {
      clearTimeout(closeTimer);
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
    source.connect(node);
    node.connect(mute);
    mute.connect(context.destination);
    return stop;
  } catch (error) {
    abandoned = true;
    socket?.close();
    releaseMicrophone();
    throw error;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", abort);
  }
}
