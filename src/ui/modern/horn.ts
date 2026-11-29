/**
 * Optional alarm horn: a two-tone chime through Web Audio while new alarms
 * are unacknowledged. It is chosen per window (so a second monitor does not
 * double the sound) and off by default.
 */
const KEY = 'unit1.horn';
const REPEAT_S = 2.5;

export class Horn {
  private ac: AudioContext | undefined;
  private nextAt = 0;
  private lastCount = 0;
  enabled: boolean;

  constructor() {
    let on = false;
    try {
      on = sessionStorage.getItem(KEY) === '1';
    } catch {
      /* storage unavailable */
    }
    this.enabled = on;
  }

  /** Turn the horn on or off. Call from a user gesture so audio is allowed to start. */
  set(on: boolean): void {
    this.enabled = on;
    try {
      sessionStorage.setItem(KEY, on ? '1' : '0');
    } catch {
      /* storage unavailable */
    }
    if (on) {
      this.context();
      this.nextAt = 0;
    }
  }

  /** Resume audio after a user gesture (browsers start contexts suspended). */
  unlock(): void {
    if (this.enabled) void this.context()?.resume();
  }

  /** Called with the number of unacknowledged alarms on every frame. */
  update(unacked: number): void {
    const rising = unacked > this.lastCount;
    this.lastCount = unacked;
    if (!this.enabled || unacked <= 0) {
      this.nextAt = 0;
      return;
    }
    const ac = this.context();
    if (!ac || ac.state !== 'running') return;
    if (rising || ac.currentTime >= this.nextAt) {
      this.chime(ac);
      this.nextAt = ac.currentTime + REPEAT_S;
    }
  }

  dispose(): void {
    void this.ac?.close();
    this.ac = undefined;
  }

  private context(): AudioContext | undefined {
    if (!this.ac) {
      try {
        this.ac = new AudioContext();
      } catch {
        return undefined;
      }
    }
    return this.ac;
  }

  private chime(ac: AudioContext): void {
    const t0 = ac.currentTime + 0.01;
    const gain = ac.createGain();
    gain.connect(ac.destination);
    gain.gain.setValueAtTime(0, t0);
    const tones = [880, 660, 880, 660];
    tones.forEach((f, i) => {
      const osc = ac.createOscillator();
      osc.type = 'square';
      osc.frequency.value = f;
      osc.connect(gain);
      const t = t0 + i * 0.18;
      osc.start(t);
      osc.stop(t + 0.16);
      gain.gain.setValueAtTime(0.06, t);
      gain.gain.setValueAtTime(0, t + 0.16);
    });
  }
}
