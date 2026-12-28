'use client';

/**
 * صدای اعلان‌های داخل اپلیکیشن و پنل مدیریت
 *
 * - بدون فایل صوتی خارجی (تولید مستقیم با Web Audio API — سریع و بدون خطای شبکه)
 * - ذخیره وضعیت فعال/بی‌صدا در localStorage با کلید `pars:notif-sound` (پیش‌فرض: فعال)
 * - باز کردن خودکار قفل صوتی مرورگر با اولین تعامل کاربر
 */

const STORAGE_KEY = 'pars:notif-sound';

let audioCtx: AudioContext | null = null;
let unlockInstalled = false;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!audioCtx) {
    try {
      audioCtx = new Ctor();
    } catch {
      return null;
    }
  }
  return audioCtx;
}

export function isNotificationSoundEnabled(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const val = localStorage.getItem(STORAGE_KEY);
    return val !== '0';
  } catch {
    return true;
  }
}

export function setNotificationSoundEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY, enabled ? '1' : '0');
  } catch {
    /* حافظه مرورگر در دسترس نیست */
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('pars:notif-sound-changed', { detail: enabled }));
  }
}

/** باز کردن قفل AudioContext با اولین لمس/کلیک/کلید کاربر */
export function installNotificationSoundUnlock(): void {
  if (typeof window === 'undefined' || unlockInstalled) return;
  unlockInstalled = true;
  const unlock = () => {
    const ctx = getAudioContext();
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume().catch(() => undefined);
    }
    window.removeEventListener('pointerdown', unlock);
    window.removeEventListener('keydown', unlock);
  };
  window.addEventListener('pointerdown', unlock, { passive: true, once: true });
  window.addEventListener('keydown', unlock, { passive: true, once: true });
}

/** پخش زنگ ملایم و حرفه‌ای دو‌نتی برای اعلان جدید */
export function playNotificationSound(force = false): void {
  if (!force && !isNotificationSoundEnabled()) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  const trigger = () => {
    try {
      const now = ctx.currentTime;
      // دو نت گرم و کوتاه شبیه زنگوله (E5 → A5)
      const notes = [
        { freq: 659.25, start: 0, duration: 0.22, gain: 0.14 },
        { freq: 880, start: 0.11, duration: 0.34, gain: 0.12 },
      ];
      for (const note of notes) {
        const osc = ctx.createOscillator();
        const vol = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(note.freq, now + note.start);
        vol.gain.setValueAtTime(0.0001, now + note.start);
        vol.gain.exponentialRampToValueAtTime(note.gain, now + note.start + 0.02);
        vol.gain.exponentialRampToValueAtTime(0.0001, now + note.start + note.duration);
        osc.connect(vol);
        vol.connect(ctx.destination);
        osc.start(now + note.start);
        osc.stop(now + note.start + note.duration + 0.02);
      }
    } catch {
      /* مرورگر پخش صوت را محدود کرده است */
    }
  };

  if (ctx.state === 'suspended') {
    void ctx.resume().then(trigger).catch(() => undefined);
  } else {
    trigger();
  }
}
