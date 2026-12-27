// The Android web view has no speech or reliable screen lock of its own, so the app plugin does both.
const plugin = () => (window as any).Capacitor?.Plugins?.TidewellTraining;

export function speak(text: string, on: boolean) {
  if (!on) return;
  if (plugin()) plugin().speak({text});
  else if ('speechSynthesis' in window) {
    speechSynthesis.cancel();
    speechSynthesis.speak(new SpeechSynthesisUtterance(text));
  }
}

let lock: any = null;
export async function keepAwake(on: boolean) {
  if (plugin()) return plugin().keepAwake({on});
  try {
    if (on) lock = await (navigator as any).wakeLock?.request('screen');
    else await lock?.release();
  } catch {
    // the screen may still sleep; the workout is saved as you go
  }
}
