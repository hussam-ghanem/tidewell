import React, {useState} from 'react';
import {Cloud} from 'lucide-react';
import {useWellness} from '../context/WellnessContext';
import * as drive from '../utils/driveBackup';

const button = 'w-full min-h-[46px] rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold disabled:opacity-40';

export const GoogleBackup: React.FC = () => {
  const {exportBackup, importBackup} = useWellness();
  const [session, setSession] = useState<drive.DriveSession | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [help, setHelp] = useState('');
  const [confirm, setConfirm] = useState<'' | 'restore' | 'overwrite' | 'delete'>('');

  if (!drive.driveAvailable()) return null;

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setMessage('');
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

  const signIn = () => run(async () => {
    let s = await drive.connect();
    // first backup happens straight away; an existing one is never replaced without asking
    if (!s.file) {
      s = await drive.upload(s, exportBackup());
      setMessage('Signed in and backed up.');
    } else setMessage('Signed in. A backup already exists: choose what to do.');
    setSession(s);
  });

  const newerElsewhere = session?.file && session.file.modifiedTime !== drive.lastSync();
  const backup = () => run(async () => { setSession(await drive.upload(session!, exportBackup())); setMessage('Backed up.'); });

  return (
    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-2">
      <h4 className="text-sm font-bold flex items-center gap-2"><Cloud className="w-4 h-4 text-sky-600" /> Google backup</h4>
      {!session ? (
        <>
          <button type="button" className={button} disabled={busy} onClick={signIn}>
            <span className="font-extrabold text-sky-600">G</span> Continue with Google
          </button>
          <p className="text-xs text-slate-500">Tidewell can only see its own hidden backup, nothing else in your Drive.</p>
        </>
      ) : (
        <>
          <p className="text-xs text-slate-500">{session.email}{session.file ? ` · last backup ${new Date(session.file.modifiedTime).toLocaleString()}` : ''}</p>
          {confirm ? (
            <>
              <p className="text-sm font-semibold">
                {confirm === 'restore' ? 'Replace everything on this phone with the Google backup?' : confirm === 'overwrite' ? 'The Google backup was made elsewhere or is newer. Replace it with this phone’s data?' : 'Delete your backup from Google Drive?'}
              </p>
              <div className="flex gap-2">
                <button type="button" className={button} onClick={() => setConfirm('')}>Cancel</button>
                <button type="button" className={button} onClick={() => confirm === 'overwrite' ? backup() : run(async () => {
                  if (confirm === 'restore') { importBackup(await drive.download(session)); setMessage('Restored.'); }
                  else { setSession(await drive.remove(session)); setMessage('Deleted from Google Drive.'); }
                })}>Yes</button>
              </div>
            </>
          ) : (
            <>
              <button type="button" className={button} disabled={busy} onClick={() => (newerElsewhere ? setConfirm('overwrite') : backup())}>Back up now</button>
              {session.file && <button type="button" className={button} disabled={busy} onClick={() => setConfirm('restore')}>Restore from Google</button>}
              {session.file && <button type="button" className={`${button} text-rose-600`} disabled={busy} onClick={() => setConfirm('delete')}>Delete my Google backup</button>}
            </>
          )}
        </>
      )}
      {message && <p role="status" className="text-xs font-semibold">{message}</p>}
      {help && !session && <p className="text-xs break-all select-text">{help}</p>}
    </div>
  );
};
