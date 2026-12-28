// The signed-in Google account and the automatic backup.
import * as drive from './driveBackup';

export type Every = 'off' | 'daily' | 'weekly';
export interface DriveAccount { email: string; every: Every; wifiOnly: boolean; lastBackup: number; note: string }

const KEY = 'tidewell_drive_account';
const listeners = new Set<() => void>();

export function getAccount(): DriveAccount | null {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? 'null');
  } catch {
    return null;
  }
}
export function setAccount(account: DriveAccount | null) {
  if (account) localStorage.setItem(KEY, JSON.stringify(account));
  else localStorage.removeItem(KEY);
  listeners.forEach((f) => f());
}
export function updateAccount(change: Partial<DriveAccount>) {
  const now = getAccount();
  if (now) setAccount({...now, ...change});
}
export const onAccountChange = (f: () => void) => {
  listeners.add(f);
  return () => {
    listeners.delete(f);
  };
};

const DAY = 86_400_000;
export const isDue = (a: DriveAccount, now = Date.now()) =>
  a.every !== 'off' && now - a.lastBackup >= (a.every === 'daily' ? DAY : 7 * DAY);

let running = false;
/** Runs when the app is opened. Never shows a Google window and never replaces a newer backup. */
export async function autoBackup(exportBackup: () => string, hasData: boolean): Promise<void> {
  const account = getAccount();
  if (running || !account || !hasData || !drive.driveAvailable() || !isDue(account) || !navigator.onLine) return;
  running = true;
  try {
    if (account.wifiOnly && !(await drive.onWifi())) return;
    const session = await drive.connect(true);
    if (session.file && session.file.modifiedTime !== drive.lastSync()) {
      updateAccount({note: 'Automatic backup is paused: Google has a backup from another phone or install. Tap “Back up now” or “Restore” to choose.'});
      return;
    }
    await drive.upload(session, exportBackup());
    updateAccount({lastBackup: Date.now(), note: ''});
  } catch {
    updateAccount({note: 'The last automatic backup did not work. Tap “Back up now” to try.'});
  } finally {
    running = false;
  }
}
