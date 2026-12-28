import React, {useEffect, useState} from 'react';
import {Cloud} from 'lucide-react';
import {useWellness} from '../context/WellnessContext';
import * as drive from '../utils/driveBackup';
import {DriveAccount, Every, getAccount, onAccountChange, setAccount, updateAccount} from '../utils/driveAccount';

const button = 'w-full min-h-[46px] rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold disabled:opacity-40';

export const GoogleBackup: React.FC = () => {
  const {exportBackup, importBackup} = useWellness();
  const [account, setLocal] = useState<DriveAccount | null>(getAccount);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [help, setHelp] = useState('');
  const [confirm, setConfirm] = useState<'' | 'restore' | 'overwrite' | 'delete' | 'logout'>('');
  useEffect(() => onAccountChange(() => setLocal(getAccount())), []);

  if (!drive.driveAvailable()) return null;

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setMessage('');
    setHelp('');
    setConfirm('');
    try {
      await work();
    } catch (e) {
      // most sign-in failures are the Google Cloud entry not matching this app
      void drive.appIdentity().then((id) => setHelp(`Check that your Android client in Google Cloud has package ${id.packageName} and SHA-1 ${id.sha1}`)).catch(() => {});
      setMessage(e instanceof Error ? e.message : String((e as any)?.message ?? e));
    }
    setBusy(false);
  };

  const save = async (session: drive.DriveSession) => {
    await drive.upload(session, exportBackup());
    updateAccount({lastBackup: Date.now(), note: ''});
    setMessage('Backed up.');
  };

  const signIn = () => run(async () => {
    const session = await drive.connect();
    setAccount({email: session.email, every: 'daily', wifiOnly: true, lastBackup: 0, note: ''});
    // first backup happens straight away; an existing one is never replaced without asking
    if (!session.file) await save(session);
    else setMessage('Signed in. A backup already exists: tap Restore to bring it back, or Back up now to replace it.');
  });

  const backUpNow = () => run(async () => {
    const session = await drive.connect();
    if (session.file && session.file.modifiedTime !== drive.lastSync()) setConfirm('overwrite');
    else await save(session);
  });

  const yes = () => run(async () => {
    if (confirm === 'logout') {
      await drive.signOut();
      setAccount(null);
      setMessage('Logged out. Your backup is still in your Google Drive.');
      return;
    }
    const session = await drive.connect();
    if (confirm === 'overwrite') await save(session);
    else if (!session.file) setMessage('There is no backup in Google Drive yet.');
    else if (confirm === 'restore') {
      importBackup(await drive.download(session));
      updateAccount({lastBackup: Date.now(), note: ''});
      setMessage('Restored.');
    } else {
      await drive.remove(session);
      // switched off so the deleted backup is not made again on its own
      updateAccount({lastBackup: 0, every: 'off', note: ''});
      setMessage('Deleted from Google Drive. Automatic backup is now off.');
    }
  });

  const questions = {
    restore: 'Replace everything on this phone with the Google backup?',
    overwrite: 'The Google backup was made elsewhere or is newer. Replace it with this phone’s data?',
    delete: 'Delete your backup from Google Drive?',
    logout: 'Log out of Google? Automatic backup will stop. Your data stays on this phone.',
  };

  return (
    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2.5">
      <h4 className="text-sm font-bold flex items-center gap-2"><Cloud className="w-4 h-4 text-sky-600" /> Google backup</h4>
      {!account ? (
        <>
          <button type="button" className={button} disabled={busy} onClick={signIn}>
            <span className="font-extrabold text-sky-600">G</span> Continue with Google
          </button>
          <p className="text-xs text-slate-500">Tidewell can only see its own hidden backup, nothing else in your Drive.</p>
        </>
      ) : confirm ? (
        <>
          <p className="text-sm font-semibold">{questions[confirm]}</p>
          <div className="flex gap-2">
            <button type="button" className={button} onClick={() => setConfirm('')}>Cancel</button>
            <button type="button" className={button} disabled={busy} onClick={yes}>Yes</button>
          </div>
        </>
      ) : (
        <>
          <p className="text-xs text-slate-500 break-all">
            {account.email}
            {account.lastBackup ? ` · last backup ${new Date(account.lastBackup).toLocaleString()}` : ''}
          </p>
          <div className="text-xs font-semibold">Back up automatically</div>
          <div className="grid grid-cols-3 gap-2">
            {(['off', 'daily', 'weekly'] as Every[]).map((every) => (
              <button type="button" key={every} aria-pressed={account.every === every} onClick={() => updateAccount({every})}
                className={`${button} capitalize ${account.every === every ? '!border-sky-600 !bg-sky-600 text-white' : ''}`}>{every}</button>
            ))}
          </div>
          {account.every !== 'off' && (
            <>
              <label className="flex items-center gap-2.5 text-sm min-h-[40px]">
                <input type="checkbox" checked={account.wifiOnly} onChange={(e) => updateAccount({wifiOnly: e.target.checked})} className="w-4 h-4" />
                Only on Wi-Fi
              </label>
              <p className="text-xs text-slate-500">It runs when you open the app and a backup is due.</p>
            </>
          )}
          {account.note && <p className="text-xs font-semibold text-amber-700 dark:text-amber-400">{account.note}</p>}
          <button type="button" className={button} disabled={busy} onClick={backUpNow}>Back up now</button>
          <button type="button" className={button} disabled={busy} onClick={() => setConfirm('restore')}>Restore from Google</button>
          <button type="button" className={`${button} text-rose-600`} disabled={busy} onClick={() => setConfirm('delete')}>Delete my Google backup</button>
          <button type="button" className={button} disabled={busy} onClick={() => setConfirm('logout')}>Log out</button>
        </>
      )}
      {message && <p role="status" className="text-xs font-semibold">{message}</p>}
      {help && <p className="text-xs break-all select-text">{help}</p>}
    </div>
  );
};
