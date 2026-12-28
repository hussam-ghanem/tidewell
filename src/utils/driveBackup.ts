// Backup to the app's own hidden folder in Google Drive (the narrowest Drive permission).
const FILE = 'tidewell-backup.json';
const SYNC_KEY = 'tidewell_drive_last_sync';

const plugin = () => (window as any).Capacitor?.Plugins?.TidewellTraining;
export const driveAvailable = () => Boolean(plugin()?.googleSignIn);
export const appIdentity = (): Promise<{packageName: string; sha1: string}> => plugin().appIdentity();
export const lastSync = () => localStorage.getItem(SYNC_KEY) ?? '';

async function api(token: string, url: string, init: RequestInit = {}) {
  const res = await fetch(url, {...init, headers: {...init.headers, Authorization: `Bearer ${token}`}});
  if (!res.ok) throw new Error(`Google Drive said ${res.status}`);
  return res;
}

export interface DriveSession {
  token: string;
  email: string;
  file: {id: string; modifiedTime: string} | null;
}

let lastToken = '';
export const onWifi = async (): Promise<boolean> => Boolean((await plugin().onWifi()).wifi);

/** Forgets the Google permission so another account can be chosen next time. The backup stays in Drive. */
export async function signOut() {
  if (!lastToken) {
    try {
      lastToken = (await plugin().googleSignIn({silent: true})).accessToken;
    } catch {
      return; // nothing granted, so nothing to forget
    }
  }
  await plugin().googleSignOut({token: lastToken});
  lastToken = '';
  localStorage.removeItem(SYNC_KEY);
}

/** Opens Google's account chooser if needed, then looks for an earlier backup. */
export async function connect(silent = false): Promise<DriveSession> {
  const {accessToken} = await plugin().googleSignIn({silent});
  lastToken = accessToken;
  const about = await (await api(accessToken, 'https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)')).json();
  const list = await (await api(accessToken, `https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q=name%3D'${FILE}'&orderBy=modifiedTime%20desc&fields=files(id,modifiedTime)`)).json();
  return {token: accessToken, email: about.user?.emailAddress ?? '', file: list.files?.[0] ?? null};
}

export async function upload(s: DriveSession, json: string): Promise<DriveSession> {
  let id = s.file?.id;
  if (!id) {
    const made = await api(s.token, 'https://www.googleapis.com/drive/v3/files', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({name: FILE, parents: ['appDataFolder']})});
    id = (await made.json()).id;
  }
  const done = await (await api(s.token, `https://www.googleapis.com/upload/drive/v3/files/${id}?uploadType=media&fields=id,modifiedTime`, {method: 'PATCH', headers: {'Content-Type': 'application/json'}, body: json})).json();
  localStorage.setItem(SYNC_KEY, done.modifiedTime);
  return {...s, file: done};
}

export async function download(s: DriveSession): Promise<string> {
  const text = await (await api(s.token, `https://www.googleapis.com/drive/v3/files/${s.file!.id}?alt=media`)).text();
  localStorage.setItem(SYNC_KEY, s.file!.modifiedTime);
  return text;
}

export async function remove(s: DriveSession): Promise<DriveSession> {
  await api(s.token, `https://www.googleapis.com/drive/v3/files/${s.file!.id}`, {method: 'DELETE'});
  localStorage.removeItem(SYNC_KEY);
  return {...s, file: null};
}
