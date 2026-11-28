export type Facing = 'user' | 'environment';

/** Starts the camera into a <video> element. Stops any stream already attached. */
export async function startCamera(video: HTMLVideoElement, facing: Facing): Promise<MediaStream> {
  stopCamera(video);
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error(
      'Camera not available. On a phone this page must be opened over HTTPS (or on localhost).',
    );
  }
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: false,
    video: {
      facingMode: { ideal: facing },
      width: { ideal: 1280 },
      height: { ideal: 720 },
      frameRate: { ideal: 30 },
    },
  });
  video.srcObject = stream;
  video.muted = true;
  video.playsInline = true;
  await video.play();
  return stream;
}

export function stopCamera(video: HTMLVideoElement): void {
  const s = video.srcObject;
  if (s instanceof MediaStream) s.getTracks().forEach((t) => t.stop());
  video.srcObject = null;
}
