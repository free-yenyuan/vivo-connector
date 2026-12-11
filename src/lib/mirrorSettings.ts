export type MirrorSettings = {
  maxSize: number;
  fps: number;
  bitrate: number;
  codec: "h264" | "h265";
  audio: boolean;
  mute: boolean;
  mouse: boolean;
  keyboard: boolean;
  clipboard: boolean;
};

const STORAGE_KEY = "vc-mirror-settings";

const defaults: MirrorSettings = {
  maxSize: 2560,
  fps: 60,
  bitrate: 12,
  codec: "h264",
  audio: true,
  mute: false,
  mouse: true,
  keyboard: true,
  clipboard: true,
};

const maxSizes = [0, 1920, 2560];
const frameRates = [60, 90, 120];
const bitrates = [8, 12, 16, 24];

function pickNumber(value: unknown, allowed: number[], fallback: number) {
  const number = Number(value);
  return allowed.includes(number) ? number : fallback;
}

function pickBoolean(value: unknown, fallback: boolean) {
  return typeof value === "boolean" ? value : fallback;
}

export function loadMirrorSettings(): MirrorSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...defaults };
    const parsed = JSON.parse(raw) as Partial<MirrorSettings>;
    return {
      maxSize: pickNumber(parsed.maxSize, maxSizes, defaults.maxSize),
      fps: pickNumber(parsed.fps, frameRates, defaults.fps),
      bitrate: pickNumber(parsed.bitrate, bitrates, defaults.bitrate),
      codec: parsed.codec === "h265" ? "h265" : "h264",
      audio: pickBoolean(parsed.audio, defaults.audio),
      mute: pickBoolean(parsed.mute, defaults.mute),
      mouse: pickBoolean(parsed.mouse, defaults.mouse),
      keyboard: pickBoolean(parsed.keyboard, defaults.keyboard),
      clipboard: pickBoolean(parsed.clipboard, defaults.clipboard),
    };
  } catch {
    return { ...defaults };
  }
}

export function saveMirrorSettings(patch: Partial<MirrorSettings>) {
  const next = { ...loadMirrorSettings(), ...patch };
  localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
}
