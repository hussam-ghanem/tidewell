import {NotificationSoundId} from '../types/wellness';
import {
  isNativeAndroidApp,
  requestNativeAndroidNotificationPermission,
  showNativeAndroidNotification,
} from './nativeWidgetBridge';

export interface SoundPresetOption {
  id: NotificationSoundId;
  label: string;
  description: string;
}

export const SOUND_PRESET_OPTIONS: SoundPresetOption[] = [
  {id: 'water-drop', label: 'Water Drop', description: 'Crisp double droplet pop'},
  {id: 'bright-chime', label: 'Bright Chime', description: 'Clear 3-note chime (easy to hear)'},
  {id: 'crystal-bell', label: 'Crystal Bell', description: 'Resonant harmonic bell ring'},
  {id: 'loud-alarm', label: 'Loud Alert', description: 'Strong high-visibility dual tone'},
  {id: 'gentle-gong', label: 'Evening Wind-Down', description: 'Warm chord for bedtime cutoff'},
  {id: 'custom', label: 'Custom Audio File', description: 'Your own uploaded sound'},
];

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as {webkitAudioContext?: typeof AudioContext}).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
    sharedAudioCtx = new AudioCtx();
  }
  if (sharedAudioCtx.state === 'suspended') {
    sharedAudioCtx.resume().catch(() => {
      // Ignore resume restriction prior to user gesture
    });
  }
  return sharedAudioCtx;
}

function scheduleTone(
  ctx: AudioContext,
  startOffsetSec: number,
  durationSec: number,
  freqStart: number,
  freqEnd: number,
  type: OscillatorType,
  peakGain: number
) {
  const start = ctx.currentTime + startOffsetSec;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freqStart, start);
  if (freqEnd !== freqStart) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), start + durationSec * 0.85);
  }

  gain.gain.setValueAtTime(0.001, start);
  gain.gain.linearRampToValueAtTime(peakGain, start + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.001, start + durationSec);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(start);
  osc.stop(start + durationSec + 0.02);
}

export interface SoundPlaybackOptions {
  soundId?: NotificationSoundId;
  volume?: number; // 0.2 to 1.0
  customSoundDataUrl?: string | null;
  variant?: 'sip' | 'reminder' | 'cutoff';
}

export function playReminderSound(options: SoundPlaybackOptions = {}): void {
  const {
    soundId = 'bright-chime',
    volume = 0.8,
    customSoundDataUrl = null,
    variant = 'reminder',
  } = options;

  const clampedVol = Math.max(0.15, Math.min(1, volume));

  // Play custom uploaded audio file if configured (except subtle log tap unless desired)
  if (soundId === 'custom' && customSoundDataUrl) {
    try {
      const audio = new Audio(customSoundDataUrl);
      audio.volume = variant === 'sip' ? Math.min(1, clampedVol * 0.75) : clampedVol;
      audio.play().catch(() => {
        playSynthPreset('bright-chime', clampedVol, variant);
      });
      return;
    } catch {
      // Fallback to synthesized chime
    }
  }

  const effectivePreset: NotificationSoundId =
    soundId === 'custom'
      ? 'bright-chime'
      : variant === 'cutoff' && soundId === 'water-drop'
        ? 'gentle-gong'
        : soundId;

  playSynthPreset(effectivePreset, clampedVol, variant);
}

function playSynthPreset(
  preset: NotificationSoundId,
  volume: number,
  variant: 'sip' | 'reminder' | 'cutoff'
): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    // Master gain scaled so high slider values are genuinely loud & clear
    const baseGain = (variant === 'sip' ? 0.35 : 0.6) * volume;

    switch (preset) {
      case 'water-drop': {
        scheduleTone(ctx, 0, 0.14, 580, 1080, 'sine', baseGain * 0.8);
        if (variant !== 'sip') {
          scheduleTone(ctx, 0.15, 0.16, 720, 1320, 'sine', baseGain * 0.85);
        }
        break;
      }
      case 'crystal-bell': {
        scheduleTone(ctx, 0, 0.45, 1046.5, 1046.5, 'triangle', baseGain * 0.75);
        scheduleTone(ctx, 0, 0.45, 1567.98, 1567.98, 'sine', baseGain * 0.35);
        if (variant !== 'sip') {
          scheduleTone(ctx, 0.22, 0.55, 1318.5, 1318.5, 'triangle', baseGain * 0.8);
        }
        break;
      }
      case 'loud-alarm': {
        scheduleTone(ctx, 0, 0.18, 880, 987.77, 'triangle', Math.min(0.9, baseGain * 1.15));
        scheduleTone(ctx, 0.22, 0.18, 880, 1174.66, 'triangle', Math.min(0.9, baseGain * 1.15));
        if (variant !== 'sip') {
          scheduleTone(ctx, 0.46, 0.24, 987.77, 1318.5, 'triangle', Math.min(0.95, baseGain * 1.2));
        }
        break;
      }
      case 'gentle-gong': {
        scheduleTone(ctx, 0, 0.5, 523.25, 392.0, 'sine', baseGain * 0.85);
        scheduleTone(ctx, 0.18, 0.6, 392.0, 293.66, 'triangle', baseGain * 0.65);
        break;
      }
      case 'bright-chime':
      default: {
        if (variant === 'sip') {
          scheduleTone(ctx, 0, 0.16, 659.25, 987.77, 'sine', baseGain * 0.75);
        } else if (variant === 'cutoff') {
          scheduleTone(ctx, 0, 0.25, 659.25, 659.25, 'triangle', baseGain * 0.85);
          scheduleTone(ctx, 0.2, 0.3, 523.25, 523.25, 'triangle', baseGain * 0.85);
          scheduleTone(ctx, 0.42, 0.45, 392.0, 392.0, 'sine', baseGain * 0.8);
        } else {
          scheduleTone(ctx, 0, 0.18, 587.33, 587.33, 'triangle', baseGain * 0.85);
          scheduleTone(ctx, 0.14, 0.18, 783.99, 783.99, 'triangle', baseGain * 0.9);
          scheduleTone(ctx, 0.28, 0.32, 1046.5, 1046.5, 'sine', baseGain * 0.95);
        }
        break;
      }
    }
  } catch {
    // Ignore audio context autoplay errors
  }
}

export async function requestNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (isNativeAndroidApp()) {
    const nativeRes = await requestNativeAndroidNotificationPermission();
    if (nativeRes) return nativeRes;
  }
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  if (Notification.permission === 'granted') return 'granted';
  try {
    return await Notification.requestPermission();
  } catch {
    return 'unsupported';
  }
}

export function sendBrowserNotification(title: string, body: string): void {
  if (isNativeAndroidApp()) {
    void showNativeAndroidNotification(title, body);
    return;
  }
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;

  try {
    if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
      navigator.serviceWorker.ready.then((reg) => {
        reg.showNotification(title, {
          body,
          icon: '/pwa-192x192.png',
          badge: '/pwa-192x192.png',
          tag: 'tidewell-reminder',
        });
      });
    } else {
      new Notification(title, {body, icon: '/pwa-192x192.png'});
    }
  } catch {
    // Notification fallback silently ignored
  }
}
