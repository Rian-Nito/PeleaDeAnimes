export class ArenaRecording {
  private recorder?: MediaRecorder;
  private video?: Blob;
  private stopTimer?: number;

  constructor(private readonly canvas: HTMLCanvasElement, private readonly changed: () => void) {}

  get supported() { return typeof MediaRecorder !== 'undefined' && typeof this.canvas.captureStream === 'function'; }
  get recording() { return this.recorder?.state === 'recording'; }
  get ready() { return Boolean(this.video); }

  start() {
    if (!this.supported || this.recorder) return;
    let stream: MediaStream | undefined;
    const chunks: Blob[] = [];
    try {
      const capture = this.canvas.captureStream(30);
      stream = capture;
      const preferred = ['video/webm;codecs=vp8', 'video/webm', 'video/mp4']
        .find(type => MediaRecorder.isTypeSupported(type));
      const recorder = new MediaRecorder(capture, { mimeType: preferred, videoBitsPerSecond: 2_500_000 });
      recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
      recorder.onstop = () => {
        window.clearTimeout(this.stopTimer);
        capture.getTracks().forEach(track => track.stop());
        this.video = chunks.length ? new Blob(chunks, { type: recorder.mimeType }) : undefined;
        this.recorder = undefined;
        this.changed();
      };
      recorder.start(1000);
      this.recorder = recorder;
      this.video = undefined;
      this.stopTimer = window.setTimeout(() => this.stop(), 300_000);
      this.changed();
    } catch {
      stream?.getTracks().forEach(track => track.stop());
    }
  }

  stop() {
    if (this.recording) this.recorder?.stop();
  }

  download() {
    if (!this.video) return;
    const url = URL.createObjectURL(this.video);
    const link = document.createElement('a');
    link.href = url;
    link.download = `pelea-video-da-arena.${this.video.type.startsWith('video/mp4') ? 'mp4' : 'webm'}`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
