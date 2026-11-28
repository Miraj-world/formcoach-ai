/** Records the camera stream during a set (only when the person opted in to saving video). */
export interface Recording {
  /** performance.now() when recording started, on the same clock as the session timestamps. */
  startTime: number;
  stop(): Promise<{ blob: Blob; mimeType: string } | null>;
}

const CANDIDATES = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4'];

export function startRecording(stream: MediaStream): Recording | null {
  if (typeof MediaRecorder === 'undefined') return null;
  const mimeType = CANDIDATES.find((t) => MediaRecorder.isTypeSupported(t));
  if (!mimeType) return null;
  // ~1.5 Mbit/s keeps a 1-minute set around 11 MB.
  const rec = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 1_500_000 });
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => {
    if (e.data.size) chunks.push(e.data);
  };
  const startTime = performance.now();
  rec.start(1000);
  return {
    startTime,
    stop: () =>
      new Promise((resolve) => {
        if (rec.state === 'inactive') return resolve(chunks.length ? { blob: new Blob(chunks, { type: mimeType }), mimeType } : null);
        rec.onstop = () => resolve(chunks.length ? { blob: new Blob(chunks, { type: mimeType }), mimeType } : null);
        rec.stop();
      }),
  };
}
