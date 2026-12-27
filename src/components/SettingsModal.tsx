import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  AlertTriangle,
  Bell,
  Check,
  Cloud,
  CloudSun,
  Copy,
  Database,
  Download,
  Droplet,
  Edit3,
  MapPin,
  Moon,
  Pin,
  Plus,
  RotateCcw,
  Search,
  Share2,
  ShieldAlert,
  Star,
  Sun,
  Trash2,
  Upload,
  User,
  Volume2,
  X,
} from 'lucide-react';
import {AnimatePresence, motion} from 'motion/react';
import {useWellness} from '../context/WellnessContext';
import {GoogleBackup} from './GoogleBackup';
import {
  ActivityBaseline,
  BiologicalSex,
  CupPreset,
  DrinkIconKey,
  FemaleModifier,
  NotificationSoundId,
  VolumeUnit,
  WeightUnit,
} from '../types/wellness';
import {
  computeBaseWaterGoalMl,
  displayToMl,
  formatTimeShort,
  mlToDisplay,
} from '../utils/wellnessEngine';
import {GeocodingResult, searchLocations} from '../utils/weatherService';
import {
  playReminderSound,
  requestNotificationPermission,
  sendBrowserNotification,
  SOUND_PRESET_OPTIONS,
} from '../utils/notifications';
import {
  exportNativeAndroidBackup,
  getNativeNotificationDiagnostics,
  isNativeAndroidApp,
  NativeNotificationDiagnostics,
  openNativeAutostartSettings,
  openNativeBatterySettings,
  openNativeExactAlarmSettings,
} from '../utils/nativeWidgetBridge';
import {LocalSyncAdapter} from '../utils/syncAdapter';
import {createTrailingDebouncer} from '../utils/debouncer';
import {DrinkIcon} from './DrinkIcon';
import {PWAInstallButton} from './PWAInstallBanner';

const ICON_KEYS: DrinkIconKey[] = [
  'droplet',
  'sparkles',
  'zap',
  'tea',
  'coffee',
  'milk',
  'citrus',
  'cup',
  'wine',
];

const DRINK_COLORS = [
  '#0284C7',
  '#0EA5E9',
  '#10B981',
  '#14B8A6',
  '#6366F1',
  '#F59E0B',
  '#92400E',
  '#EC4899',
  '#EF4444',
];

type SettingsSection = 'profile' | 'drinks' | 'reminders' | 'backup';

export const SettingsModal: React.FC<{
  initialSection?: SettingsSection;
  onClose: () => void;
}> = ({initialSection = 'profile', onClose}) => {
  const {
    snapshot,
    totalGoalMl,
    cutoffStatus,
    weatherLoading,
    weatherError,
    updateProfile,
    updateReminders,
    saveCupPreset,
    setDefaultCup,
    togglePinWidgetCup,
    deleteCupPreset,
    resetDrinksAndCupsToDefaults,
    detectGpsWeather,
    setLocationAndFetchWeather,
    resetAllData,
    exportBackup,
    importBackup,
    testCutoffAlert,
    toggleTheme,
  } = useWellness();

  const [section, setSection] = useState<SettingsSection>(initialSection);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const id = window.setTimeout(() => setReady(true), 60);
    return () => window.clearTimeout(id);
  }, []);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);
  const [statusMsg, setStatusMsg] = useState<string>('');
  const [statusTone, setStatusTone] = useState<'info' | 'success' | 'warn'>('info');
  const [confirmReset, setConfirmReset] = useState(false);

  // Android Reminder Diagnostics
  const isNative = isNativeAndroidApp();
  const [nativeDiag, setNativeDiag] = useState<NativeNotificationDiagnostics | null>(null);

  useEffect(() => {
    if (!isNative || section !== 'reminders') return;
    void getNativeNotificationDiagnostics().then((res) => {
      if (res) setNativeDiag(res);
    });
  }, [isNative, section]);

  // Location Search State
  const [cityQuery, setCityQuery] = useState('');
  const [cityResults, setCityResults] = useState<GeocodingResult[]>([]);
  const [searchingCity, setSearchingCity] = useState(false);

  // Profile & Reminder Numeric Inputs + Volume Slider (local state + debounced commits for 60/120fps typing)
  const [weightInput, setWeightInput] = useState<string>(String(snapshot.profile.weight));
  const [manualGoalInput, setManualGoalInput] = useState<string>(
    snapshot.profile.manualWaterGoalMl
      ? mlToDisplay(snapshot.profile.manualWaterGoalMl, snapshot.profile.volumeUnit, false)
      : ''
  );
  const [intervalInput, setIntervalInput] = useState<string>(
    String(snapshot.reminders.intervalMin)
  );
  const [cutoffMinInput, setCutoffMinInput] = useState<string>(
    String(snapshot.profile.preSleepCutoffMin)
  );
  const [volumeDraft, setVolumeDraft] = useState<number>(
    snapshot.reminders.soundVolume ?? 0.85
  );

  // Add & Edit Cup State
  const [newCupLabel, setNewCupLabel] = useState('');
  const [newCupVol, setNewCupVol] = useState<string>('');
  const [newCupIcon, setNewCupIcon] = useState<DrinkIconKey>('droplet');
  const [newCupColor, setNewCupColor] = useState('#0284C7');
  const [newCupDrink, setNewCupDrink] = useState('water');

  const [editingCupId, setEditingCupId] = useState<string | null>(null);
  const [editCupLabel, setEditCupLabel] = useState('');
  const [editCupVol, setEditCupVol] = useState<string>('250');
  const [editCupIcon, setEditCupIcon] = useState<DrinkIconKey>('droplet');
  const [editCupColor, setEditCupColor] = useState('#0284C7');

  const unit = snapshot.profile.volumeUnit;
  const calc = useMemo(
    () => computeBaseWaterGoalMl(snapshot.profile, snapshot.weatherCache),
    [snapshot.profile, snapshot.weatherCache]
  );
  const syncMeta = useMemo(
    () => LocalSyncAdapter.getSyncMetadata(snapshot),
    [
      snapshot.hydrationLogs.length,
      snapshot.sleepSessions.length,
      snapshot.workouts.length,
      snapshot.lastLocalSaveAt,
    ]
  );

  const weightDebouncerRef = useRef(
    createTrailingDebouncer<number>(260, (val) => updateProfile({weight: val}))
  );
  const goalDebouncerRef = useRef(
    createTrailingDebouncer<number | null>(260, (val) => updateProfile({manualWaterGoalMl: val}))
  );
  const intervalDebouncerRef = useRef(
    createTrailingDebouncer<number>(260, (val) => updateReminders({intervalMin: val}))
  );
  const cutoffDebouncerRef = useRef(
    createTrailingDebouncer<number>(260, (val) => updateProfile({preSleepCutoffMin: val}))
  );
  const volumeDebouncerRef = useRef(
    createTrailingDebouncer<number>(220, (val) => updateReminders({soundVolume: val}))
  );

  const flushAllDrafts = useCallback(() => {
    weightDebouncerRef.current.flush();
    goalDebouncerRef.current.flush();
    intervalDebouncerRef.current.flush();
    cutoffDebouncerRef.current.flush();
    volumeDebouncerRef.current.flush();
  }, []);

  useEffect(() => () => flushAllDrafts(), [flushAllDrafts]);

  const handleCloseModal = useCallback(() => {
    flushAllDrafts();
    onClose();
  }, [flushAllDrafts, onClose]);

  useEffect(() => {
    if (!weightDebouncerRef.current.hasPending()) {
      setWeightInput(String(snapshot.profile.weight));
    }
  }, [snapshot.profile.weight]);

  useEffect(() => {
    if (!goalDebouncerRef.current.hasPending()) {
      setManualGoalInput(
        snapshot.profile.manualWaterGoalMl
          ? mlToDisplay(snapshot.profile.manualWaterGoalMl, snapshot.profile.volumeUnit, false)
          : ''
      );
    }
  }, [snapshot.profile.manualWaterGoalMl, snapshot.profile.volumeUnit]);

  useEffect(() => {
    if (!intervalDebouncerRef.current.hasPending()) {
      setIntervalInput(String(snapshot.reminders.intervalMin));
    }
  }, [snapshot.reminders.intervalMin]);

  useEffect(() => {
    if (!cutoffDebouncerRef.current.hasPending()) {
      setCutoffMinInput(String(snapshot.profile.preSleepCutoffMin));
    }
  }, [snapshot.profile.preSleepCutoffMin]);

  useEffect(() => {
    if (!volumeDebouncerRef.current.hasPending()) {
      setVolumeDraft(snapshot.reminders.soundVolume ?? 0.85);
    }
  }, [snapshot.reminders.soundVolume]);

  const notifyStatus = (msg: string, tone: 'info' | 'success' | 'warn' = 'info') => {
    setStatusMsg(msg);
    setStatusTone(tone);
  };

  const handleUnitSwitch = (nextUnit: VolumeUnit) => {
    if (nextUnit === unit) return;
    updateProfile({volumeUnit: nextUnit});
    setEditingCupId(null);

    const parsedCup = parseFloat(newCupVol);
    if (Number.isFinite(parsedCup) && parsedCup > 0) {
      setNewCupVol(mlToDisplay(displayToMl(parsedCup, unit), nextUnit, false));
    }
    if (snapshot.profile.manualWaterGoalMl) {
      setManualGoalInput(mlToDisplay(snapshot.profile.manualWaterGoalMl, nextUnit, false));
    }
  };

  const handleCitySearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cityQuery.trim().length < 2) return;
    setSearchingCity(true);
    try {
      const results = await searchLocations(cityQuery);
      setCityResults(results);
      if (results.length === 0) notifyStatus('No matching cities found. Try another spelling.', 'warn');
    } catch {
      notifyStatus('Could not search locations while offline.', 'warn');
    } finally {
      setSearchingCity(false);
    }
  };

  const handleAddCup = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCupLabel.trim()) return;
    const parsed = parseFloat(newCupVol);
    if (!Number.isFinite(parsed) || parsed <= 0) return;
    const volMl = displayToMl(parsed, unit);
    const cupId = `cup-${Date.now()}`;
    const createdName = newCupLabel.trim();
    saveCupPreset({
      id: cupId,
      label: createdName,
      volumeMl: Math.max(30, volMl),
      drinkTypeId: newCupDrink,
      iconKey: newCupIcon,
      colorHex: newCupColor,
      pinnedToWidget: false,
    });
    setNewCupLabel('');
    setNewCupVol('');
    notifyStatus(`Added "${createdName}" to your cups.`, 'success');
  };

  const startEditCup = (cup: CupPreset) => {
    const linked = snapshot.drinks.find((d) => d.id === cup.drinkTypeId);
    setEditingCupId(cup.id);
    setEditCupLabel(cup.label);
    setEditCupVol(mlToDisplay(cup.volumeMl, unit, false));
    setEditCupIcon(cup.iconKey ?? linked?.iconKey ?? 'droplet');
    setEditCupColor(cup.colorHex ?? linked?.colorHex ?? '#0284C7');
  };

  const saveEditedCup = (cup: CupPreset) => {
    if (!editCupLabel.trim()) return;
    const parsed = parseFloat(editCupVol);
    if (!Number.isFinite(parsed) || parsed <= 0) return;
    saveCupPreset({
      ...cup,
      label: editCupLabel.trim(),
      volumeMl: Math.max(30, displayToMl(parsed, unit)),
      iconKey: editCupIcon,
      colorHex: editCupColor,
    });
    setEditingCupId(null);
    notifyStatus(`Saved changes to "${editCupLabel.trim()}".`, 'success');
  };

  const handleCustomSoundUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 1_500_000) {
      notifyStatus('Please choose a short notification clip under 1.5 MB.', 'warn');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      updateReminders({
        soundEnabled: true,
        soundId: 'custom',
        customSoundDataUrl: dataUrl,
        customSoundName: file.name,
      });
      notifyStatus(`Custom notification sound "${file.name}" saved.`, 'success');
      playReminderSound({
        soundId: 'custom',
        volume: snapshot.reminders.soundVolume ?? 0.85,
        customSoundDataUrl: dataUrl,
        variant: 'reminder',
      });
    };
    reader.readAsDataURL(file);
  };

  const handleEnableBrowserNotifs = async () => {
    const res = await requestNotificationPermission();
    if (res === 'granted') {
      updateReminders({browserNotificationsEnabled: true});
      sendBrowserNotification(
        'Tidewell Notifications Active',
        'Hydration reminders and bedtime cutoff alerts are active.'
      );
      if (snapshot.reminders.soundEnabled) {
        playReminderSound({
          soundId: snapshot.reminders.soundId ?? 'bright-chime',
          volume: snapshot.reminders.soundVolume ?? 0.85,
          customSoundDataUrl: snapshot.reminders.customSoundDataUrl,
          variant: 'reminder',
        });
      }
      if (isNative) {
        void getNativeNotificationDiagnostics().then((d) => d && setNativeDiag(d));
      }
      notifyStatus('Push notifications enabled and test alert sent.', 'success');
    } else if (res === 'denied') {
      updateReminders({browserNotificationsEnabled: false});
      notifyStatus('Notifications are blocked in Android or browser app settings.', 'warn');
    } else {
      notifyStatus('System notifications are not supported in this browser.', 'warn');
    }
  };

  const handleDownloadJson = async (preferShare = false) => {
    const data = exportBackup();
    const fileName = `tidewell-backup-${new Date().toISOString().slice(0, 10)}.json`;

    if (isNative) {
      try {
        const res = await exportNativeAndroidBackup(fileName, data, preferShare);
        if (res?.saved) {
          notifyStatus(
            res.mode === 'downloads'
              ? `Saved "${res.fileName}" to your Android Downloads folder.`
              : `Opened Android share menu for "${res.fileName}".`,
            'success'
          );
          return;
        }
      } catch {
        // Fall through to browser download / clipboard fallback
      }
    }

    try {
      const blob = new Blob([data], {type: 'application/json;charset=utf-8'});
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      a.rel = 'noopener';
      a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      window.setTimeout(() => {
        a.remove();
        URL.revokeObjectURL(url);
      }, 1500);
      notifyStatus(`Downloaded "${fileName}".`, 'success');
    } catch {
      await handleCopyBackupJson();
    }
  };

  const handleCopyBackupJson = async () => {
    const data = exportBackup();
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(data);
        notifyStatus('Backup JSON copied to clipboard.', 'success');
        return;
      }
    } catch {
      // Fallback to hidden textarea below
    }

    try {
      const ta = document.createElement('textarea');
      ta.value = data;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
      notifyStatus('Backup JSON copied to clipboard.', 'success');
    } catch {
      notifyStatus('Could not copy automatically. Try Download JSON.', 'warn');
    }
  };

  const handleFileImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        importBackup(String(reader.result));
        notifyStatus('Backup restored successfully.', 'success');
      } catch {
        notifyStatus('Invalid backup JSON file.', 'warn');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const navTabs: Array<{
    id: SettingsSection;
    label: string;
    icon: React.ComponentType<{className?: string}>;
  }> = [
    {id: 'profile', label: 'Body & Heat', icon: User},
    {id: 'drinks', label: 'Cups', icon: Droplet},
    {id: 'reminders', label: 'Reminders', icon: Bell},
    {id: 'backup', label: 'Backup', icon: Database},
  ];

  return (
    <motion.div
      initial={{opacity: 0}}
      animate={{opacity: 1}}
      exit={{opacity: 0}}
      transition={{duration: 0.14}}
      onClick={(e) => {
        if (e.target === e.currentTarget) handleCloseModal();
      }}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/65 p-0 sm:p-4"
    >
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-label="Settings"
        initial={{opacity: 0, y: 14}}
        animate={{opacity: 1, y: 0}}
        exit={{opacity: 0, y: 10}}
        transition={{duration: 0.16, ease: [0.16, 1, 0.3, 1]}}
        className="w-full sm:max-w-2xl rounded-t-[28px] sm:rounded-[28px] bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 shadow-xl max-h-[92vh] flex flex-col overflow-hidden"
      >
        {/* Top Header */}
        <div className="bg-white dark:bg-slate-900 px-5 sm:px-6 pt-4 pb-3 border-b border-slate-200/80 dark:border-slate-800">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold tracking-tight text-slate-900 dark:text-white">
                Settings
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Daily goal <span className="font-mono-tabular font-semibold text-sky-600 dark:text-sky-400">{mlToDisplay(totalGoalMl, unit)}</span> · Cutoff {formatTimeShort(cutoffStatus.cutoffTimeFormatted)}
              </p>
            </div>
            <button
              type="button"
              onClick={handleCloseModal}
              aria-label="Close settings"
              className="p-2 rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 min-h-[40px] min-w-[40px] flex items-center justify-center transition"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Section Switcher */}
          <div className="mt-3 grid grid-cols-4 gap-1 rounded-2xl bg-slate-100 dark:bg-slate-800/80 p-1">
            {navTabs.map((t) => {
              const Icon = t.icon;
              const active = section === t.id;
              return (
                <button
                  type="button"
                  key={t.id}
                  onClick={() => {
                    setSection(t.id);
                    setConfirmReset(false);
                  }}
                  className={`flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-1.5 py-2 px-1.5 rounded-xl text-[11px] sm:text-xs font-semibold transition min-h-[42px] ${
                    active
                      ? 'bg-white dark:bg-slate-900 text-sky-600 dark:text-sky-400 shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{t.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="p-4 sm:p-6 overflow-y-auto space-y-4 flex-1">
          {statusMsg && (
            <div
              className={`rounded-2xl border px-4 py-2.5 text-xs flex items-center justify-between gap-3 ${
                statusTone === 'success'
                  ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
                  : statusTone === 'warn'
                    ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200'
                    : 'bg-sky-50 dark:bg-sky-950/50 border-sky-200 dark:border-sky-800 text-sky-800 dark:text-sky-200'
              }`}
            >
              <span>{statusMsg}</span>
              <button
                type="button"
                onClick={() => setStatusMsg('')}
                aria-label="Dismiss notice"
                className="opacity-70 hover:opacity-100 shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* 1. BODY PROFILE & AUTOMATIC WEATHER */}
          {ready && section === 'profile' && (
            <div className="space-y-4">
              {/* Weather & Location Card */}
              <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 sm:p-5 space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-xl bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400 flex items-center justify-center">
                      <CloudSun className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                        Local Heat &amp; Weather
                      </h3>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Adds +{mlToDisplay(calc.heatAdjustmentMl, unit)} on warm/hot days
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={detectGpsWeather}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-sky-600 text-white text-xs font-semibold hover:bg-sky-700 min-h-[38px]"
                  >
                    <MapPin className="w-3.5 h-3.5" />
                    {weatherLoading ? 'Locating...' : 'Use GPS'}
                  </button>
                </div>

                {snapshot.weatherCache && (
                  <p className="text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/50 rounded-xl px-3 py-2">
                    <strong>
                      {snapshot.weatherCache.locationName}
                      {snapshot.profile.location?.admin1
                        ? `, ${snapshot.profile.location.admin1}`
                        : ''}
                    </strong>{' '}
                    ({snapshot.weatherCache.country}) ·{' '}
                    <span className="font-mono-tabular">{snapshot.weatherCache.currentTempC}°C</span> now · Peak{' '}
                    <span className="font-mono-tabular">{snapshot.weatherCache.peakTempC}°C</span> ·{' '}
                    {snapshot.weatherCache.transitionNote}
                  </p>
                )}

                {weatherError && (
                  <p className="text-xs text-amber-600 dark:text-amber-400">{weatherError}</p>
                )}

                <form onSubmit={handleCitySearch} className="flex gap-2">
                  <input
                    type="text"
                    placeholder="Search city (e.g., Austin, US or Cairo, Egypt)"
                    value={cityQuery}
                    onChange={(e) => setCityQuery(e.target.value)}
                    className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2.5 text-xs text-slate-900 dark:text-white"
                  />
                  <button
                    type="submit"
                    className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 min-h-[38px]"
                  >
                    <Search className="w-3.5 h-3.5" />
                    {searchingCity ? '...' : 'Find'}
                  </button>
                </form>

                {cityResults.length > 0 && (
                  <ul className="divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 overflow-hidden max-h-52 overflow-y-auto">
                    {cityResults.map((c) => (
                      <li key={c.id}>
                        <button
                          type="button"
                          onClick={async () => {
                            setCityResults([]);
                            setCityQuery('');
                            await setLocationAndFetchWeather({
                              name: c.name,
                              admin1: c.admin1,
                              country: c.country,
                              latitude: c.latitude,
                              longitude: c.longitude,
                            });
                            notifyStatus(
                              `Updated weather location to ${c.name}${c.admin1 ? `, ${c.admin1}` : ''} (${c.country}).`,
                              'success'
                            );
                          }}
                          className="w-full px-3 py-2.5 text-left text-xs hover:bg-sky-50 dark:hover:bg-sky-950/50 flex items-center justify-between gap-2"
                        >
                          <span className="font-medium text-slate-900 dark:text-white">
                            {c.name}
                            {c.admin1 ? `, ${c.admin1}` : ''}
                          </span>
                          <span className="text-slate-500 dark:text-slate-400 shrink-0">
                            {c.country}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              {/* Body & Units Card */}
              <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 sm:p-5 space-y-4">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Body Profile &amp; Units
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                      Biological Sex
                    </label>
                    <div className="grid grid-cols-2 gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl">
                      {(['male', 'female'] as BiologicalSex[]).map((sex) => (
                        <button
                          type="button"
                          key={sex}
                          onClick={() =>
                            updateProfile({
                              sex,
                              femaleModifier: sex === 'male' ? 'none' : snapshot.profile.femaleModifier,
                            })
                          }
                          className={`py-2 rounded-lg text-xs font-semibold capitalize transition ${
                            snapshot.profile.sex === sex
                              ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                              : 'text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {sex}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                      Volume Unit
                    </label>
                    <div className="grid grid-cols-2 gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl">
                      {(['ml', 'oz'] as VolumeUnit[]).map((u) => (
                        <button
                          type="button"
                          key={u}
                          onClick={() => handleUnitSwitch(u)}
                          className={`py-2 rounded-lg text-xs font-semibold uppercase transition ${
                            snapshot.profile.volumeUnit === u
                              ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                              : 'text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {u}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {snapshot.profile.sex === 'female' && (
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                      Additional Hydration Need
                    </label>
                    <div className="grid grid-cols-3 gap-2">
                      {(
                        [
                          {id: 'none', label: 'Standard'},
                          {id: 'pregnant', label: 'Pregnant (+300ml)'},
                          {id: 'nursing', label: 'Nursing (+700ml)'},
                        ] as Array<{id: FemaleModifier; label: string}>
                      ).map((m) => (
                        <button
                          type="button"
                          key={m.id}
                          onClick={() => updateProfile({femaleModifier: m.id})}
                          className={`py-2 px-2 rounded-xl border text-xs font-medium transition ${
                            snapshot.profile.femaleModifier === m.id
                              ? 'border-sky-600 bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300'
                              : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                      Weight
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="number"
                        min={25}
                        max={400}
                        step="any"
                        inputMode="decimal"
                        value={weightInput}
                        onChange={(e) => {
                          setWeightInput(e.target.value);
                          const num = parseFloat(e.target.value);
                          if (Number.isFinite(num) && num >= 25 && num <= 400) {
                            weightDebouncerRef.current.schedule(num);
                          }
                        }}
                        onBlur={() => {
                          const num = parseFloat(weightInput);
                          const safe = Number.isFinite(num) ? Math.min(400, Math.max(25, num)) : 70;
                          weightDebouncerRef.current.cancel();
                          setWeightInput(String(safe));
                          if (safe !== snapshot.profile.weight) {
                            updateProfile({weight: safe});
                          }
                        }}
                        className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2.5 text-sm font-mono-tabular text-slate-900 dark:text-white"
                      />
                      <select
                        value={snapshot.profile.weightUnit}
                        onChange={(e) => updateProfile({weightUnit: e.target.value as WeightUnit})}
                        className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2.5 text-sm text-slate-900 dark:text-white"
                      >
                        <option value="kg">kg</option>
                        <option value="lbs">lbs</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                      Daily Activity Level
                    </label>
                    <select
                      value={snapshot.profile.baselineActivity}
                      onChange={(e) =>
                        updateProfile({baselineActivity: e.target.value as ActivityBaseline})
                      }
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2.5 text-sm text-slate-900 dark:text-white"
                    >
                      <option value="sedentary">Sedentary</option>
                      <option value="moderate">Moderate</option>
                      <option value="active">Active</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                    Manual Water Goal Override ({unit})
                  </label>
                  <input
                    type="number"
                    min={1}
                    step="any"
                    inputMode="decimal"
                    placeholder={`Auto (${mlToDisplay(calc.recommendedBaseMl, unit, false)})`}
                    value={manualGoalInput}
                    onChange={(e) => {
                      setManualGoalInput(e.target.value);
                      const raw = e.target.value.trim();
                      if (!raw) {
                        goalDebouncerRef.current.schedule(null);
                        return;
                      }
                      const v = parseFloat(raw);
                      if (Number.isFinite(v) && v > 0) {
                        goalDebouncerRef.current.schedule(displayToMl(v, unit));
                      }
                    }}
                    onBlur={() => {
                      goalDebouncerRef.current.flush();
                    }}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2.5 text-sm font-mono-tabular text-slate-900 dark:text-white"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
                  <label className="flex items-center gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={snapshot.profile.streakGraceEnabled}
                      onChange={(e) => updateProfile({streakGraceEnabled: e.target.checked})}
                      className="rounded border-slate-300 text-sky-600"
                    />
                    <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      1-day Streak Grace
                    </span>
                  </label>

                  <button
                    type="button"
                    onClick={toggleTheme}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 min-h-[38px]"
                  >
                    {snapshot.theme === 'dark' ? (
                      <>
                        <Sun className="w-3.5 h-3.5 text-amber-400" />
                        Light Mode
                      </>
                    ) : (
                      <>
                        <Moon className="w-3.5 h-3.5 text-slate-600" />
                        Dark Mode
                      </>
                    )}
                  </button>
                </div>
              </section>
            </div>
          )}

          {/* 2. CUPS & WIDGET PINNING */}
          {ready && section === 'drinks' && (
            <div className="space-y-4">
              <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 sm:p-5 space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      Add Custom Cup
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Star a default for Quick Sip &amp; Circle widget · Pin up to 4 to bar widgets.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      resetDrinksAndCupsToDefaults();
                      notifyStatus('Restored default cups.', 'success');
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[36px]"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Defaults
                  </button>
                </div>

                <form onSubmit={handleAddCup} className="space-y-3 pt-1">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <input
                      type="text"
                      placeholder="Cup name (e.g., Tea, Bottle)"
                      value={newCupLabel}
                      onChange={(e) => setNewCupLabel(e.target.value)}
                      className="sm:col-span-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2.5 text-xs text-slate-900 dark:text-white"
                      required
                    />
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        min={1}
                        step="any"
                        inputMode="decimal"
                        placeholder={unit === 'oz' ? '12' : '350'}
                        value={newCupVol}
                        onChange={(e) => setNewCupVol(e.target.value)}
                        className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2.5 text-xs font-mono-tabular text-slate-900 dark:text-white"
                        required
                      />
                      <span className="text-xs font-medium text-slate-500 dark:text-slate-400 shrink-0">
                        {unit}
                      </span>
                    </div>
                  </div>

                  <label className="flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300">
                    What’s in it?
                    <select
                      value={newCupDrink}
                      onChange={(e) => setNewCupDrink(e.target.value)}
                      className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2.5 text-xs text-slate-900 dark:text-white"
                    >
                      {snapshot.drinks.filter((d) => !d.archived).map((d) => (
                        <option key={d.id} value={d.id}>{d.name}</option>
                      ))}
                    </select>
                  </label>

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-1">
                      {ICON_KEYS.map((ik) => (
                        <button
                          type="button"
                          key={ik}
                          onClick={() => setNewCupIcon(ik)}
                          aria-label={`Choose ${ik} icon`}
                          className={`p-2 rounded-lg border transition ${
                            newCupIcon === ik
                              ? 'border-sky-600 bg-sky-50 dark:bg-sky-950/60'
                              : 'border-transparent hover:bg-slate-100 dark:hover:bg-slate-800'
                          }`}
                        >
                          <DrinkIcon iconKey={ik} color={newCupColor} className="w-4 h-4" />
                        </button>
                      ))}
                    </div>

                    <div className="flex items-center gap-1.5">
                      {DRINK_COLORS.map((hex) => (
                        <button
                          type="button"
                          key={hex}
                          onClick={() => setNewCupColor(hex)}
                          aria-label={`Choose color ${hex}`}
                          className={`w-5 h-5 rounded-full transition ${
                            newCupColor === hex
                              ? 'ring-2 ring-offset-2 ring-slate-900 dark:ring-white'
                              : ''
                          }`}
                          style={{backgroundColor: hex}}
                        />
                      ))}
                    </div>
                  </div>

                  <button
                    type="submit"
                    className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-sky-600 text-white text-xs font-semibold hover:bg-sky-700 inline-flex items-center justify-center gap-1.5 min-h-[42px]"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Cup
                  </button>
                </form>
              </section>

              <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 px-4">
                <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                  {snapshot.cups.map((cup) => {
                    const linked = snapshot.drinks.find((d) => d.id === cup.drinkTypeId);
                    const iconKey = cup.iconKey ?? linked?.iconKey ?? 'droplet';
                    const colorHex = cup.colorHex ?? linked?.colorHex ?? '#0284C7';
                    const isEditing = editingCupId === cup.id;

                    if (isEditing) {
                      return (
                        <li key={cup.id} className="py-3.5 space-y-3">
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            <input
                              type="text"
                              value={editCupLabel}
                              onChange={(e) => setEditCupLabel(e.target.value)}
                              className="sm:col-span-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white"
                            />
                            <div className="flex items-center gap-1.5">
                              <input
                                type="number"
                                min={1}
                                step="any"
                                inputMode="decimal"
                                value={editCupVol}
                                onChange={(e) => setEditCupVol(e.target.value)}
                                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-2 text-xs font-mono-tabular text-slate-900 dark:text-white"
                              />
                              <span className="text-xs text-slate-500">{unit}</span>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-1">
                              {ICON_KEYS.map((ik) => (
                                <button
                                  type="button"
                                  key={ik}
                                  onClick={() => setEditCupIcon(ik)}
                                  className={`p-1.5 rounded-lg border ${
                                    editCupIcon === ik
                                      ? 'border-sky-600 bg-sky-50 dark:bg-sky-950'
                                      : 'border-transparent'
                                  }`}
                                >
                                  <DrinkIcon iconKey={ik} color={editCupColor} className="w-4 h-4" />
                                </button>
                              ))}
                            </div>
                            <div className="flex items-center gap-1.5">
                              {DRINK_COLORS.map((hex) => (
                                <button
                                  type="button"
                                  key={hex}
                                  onClick={() => setEditCupColor(hex)}
                                  className={`w-4 h-4 rounded-full ${
                                    editCupColor === hex
                                      ? 'ring-2 ring-offset-1 ring-slate-900 dark:ring-white'
                                      : ''
                                  }`}
                                  style={{backgroundColor: hex}}
                                />
                              ))}
                            </div>
                          </div>

                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setEditingCupId(null)}
                              className="px-3 py-1.5 rounded-lg text-xs font-medium text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 min-h-[36px]"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              onClick={() => saveEditedCup(cup)}
                              className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold min-h-[36px]"
                            >
                              <Check className="w-3.5 h-3.5" />
                              Save
                            </button>
                          </div>
                        </li>
                      );
                    }

                    return (
                      <li key={cup.id} className="py-3 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-9 h-9 rounded-xl bg-slate-50 dark:bg-slate-800 flex items-center justify-center shrink-0">
                            <DrinkIcon iconKey={iconKey} color={colorHex} className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                              {cup.label}
                              {cup.isDefault && (
                                <span className="ml-1.5 text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                                  · Default
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-slate-500 dark:text-slate-400 font-mono-tabular">
                              {mlToDisplay(cup.volumeMl, unit)}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-0.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => setDefaultCup(cup.id)}
                            aria-label={`Set ${cup.label} as default cup`}
                            title={cup.isDefault ? 'Default Quick Sip & Circle widget cup' : 'Set as default cup'}
                            className={`p-1.5 rounded-lg transition min-h-[36px] min-w-[36px] flex items-center justify-center ${
                              cup.isDefault
                                ? 'text-amber-500 bg-amber-50 dark:bg-amber-950/50'
                                : 'text-slate-400 hover:text-amber-500'
                            }`}
                          >
                            <Star
                              className="w-4 h-4"
                              fill={cup.isDefault ? 'currentColor' : 'none'}
                            />
                          </button>
                          <button
                            type="button"
                            onClick={() => togglePinWidgetCup(cup.id)}
                            aria-label={`${cup.pinnedToWidget ? 'Unpin' : 'Pin'} ${cup.label} on home widget`}
                            title={cup.pinnedToWidget ? 'Pinned to home-screen widget (tap to unpin)' : 'Pin to home-screen widget'}
                            className={`p-1.5 rounded-lg transition min-h-[36px] min-w-[36px] flex items-center justify-center ${
                              cup.pinnedToWidget
                                ? 'text-sky-600 dark:text-sky-400 bg-sky-50 dark:bg-sky-950/50'
                                : 'text-slate-400 hover:text-sky-600'
                            }`}
                          >
                            <Pin className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => startEditCup(cup)}
                            aria-label="Edit cup"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-sky-600 min-h-[36px] min-w-[36px] flex items-center justify-center"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteCupPreset(cup.id)}
                            aria-label="Delete cup"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 min-h-[36px] min-w-[36px] flex items-center justify-center"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </section>
            </div>
          )}

          {/* 3. REMINDERS & BEDTIME CUTOFF */}
          {ready && section === 'reminders' && (
            <div className="space-y-4">
              {/* Hydration Cadence Card */}
              <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 sm:p-5 space-y-4">
                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <div>
                    <span className="text-sm font-bold text-slate-900 dark:text-white block">
                      Hydration Reminders
                    </span>
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      Resets automatically whenever you log a drink
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    checked={snapshot.reminders.enabled}
                    onChange={(e) => updateReminders({enabled: e.target.checked})}
                    className="h-5 w-5 rounded text-sky-600 shrink-0"
                  />
                </label>

                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3.5">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                      Reminder Mode
                    </label>
                    <select
                      value={snapshot.reminders.mode}
                      onChange={(e) =>
                        updateReminders({
                          mode: e.target.value as 'smart-deficit' | 'fixed-interval',
                        })
                      }
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2.5 text-xs text-slate-900 dark:text-white"
                    >
                      <option value="smart-deficit">
                        Smart Pace (only alerts in-app when behind pace; background alarms repeat on interval)
                      </option>
                      <option value="fixed-interval">
                        Fixed Interval (always repeats every X minutes)
                      </option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                      Reminder Interval (5–360 min)
                    </label>
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          min={5}
                          max={360}
                          value={intervalInput}
                          onChange={(e) => {
                            setIntervalInput(e.target.value);
                            const n = parseInt(e.target.value, 10);
                            if (Number.isFinite(n) && n >= 5 && n <= 360) {
                              intervalDebouncerRef.current.schedule(n);
                            }
                          }}
                          onBlur={() => {
                            const n = parseInt(intervalInput, 10);
                            const safe = Number.isFinite(n) ? Math.min(360, Math.max(5, n)) : 60;
                            intervalDebouncerRef.current.cancel();
                            setIntervalInput(String(safe));
                            if (safe !== snapshot.reminders.intervalMin) {
                              updateReminders({intervalMin: safe});
                            }
                          }}
                          className="w-20 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm font-mono-tabular font-semibold text-slate-900 dark:text-white"
                        />
                        <span className="text-xs text-slate-500 dark:text-slate-400">min</span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {[20, 30, 45, 60, 90].map((m) => (
                          <button
                            type="button"
                            key={m}
                            onClick={() => {
                              intervalDebouncerRef.current.cancel();
                              setIntervalInput(String(m));
                              updateReminders({intervalMin: m});
                            }}
                            className={`px-2.5 py-1.5 rounded-lg border text-xs font-mono-tabular font-semibold transition ${
                              snapshot.reminders.intervalMin === m
                                ? 'border-sky-600 bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300'
                                : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            {m}m
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <label className="flex items-center justify-between gap-3 pt-1 cursor-pointer">
                    <span className="text-xs text-slate-600 dark:text-slate-300">
                      Pause nudges during bedtime cutoff &amp; sleeping hours
                    </span>
                    <input
                      type="checkbox"
                      checked={snapshot.reminders.respectSleepHours}
                      onChange={(e) => updateReminders({respectSleepHours: e.target.checked})}
                      className="rounded border-slate-300 text-sky-600 shrink-0"
                    />
                  </label>
                </div>
              </section>

              {/* Bedtime Cutoff Card */}
              <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 sm:p-5 space-y-3">
                <label className="flex items-center justify-between cursor-pointer gap-3">
                  <div>
                    <span className="text-sm font-bold text-slate-900 dark:text-white block">
                      Stop-Drinking Cutoff Alert
                    </span>
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      Starts at{' '}
                      <strong className="font-mono-tabular text-slate-700 dark:text-slate-200">
                        {formatTimeShort(cutoffStatus.cutoffTimeFormatted)}
                      </strong>{' '}
                      ({snapshot.profile.preSleepCutoffMin}m before bed · alerts 30m &amp; 5m prior)
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    checked={snapshot.reminders.cutoffAlertEnabled}
                    onChange={(e) => updateReminders({cutoffAlertEnabled: e.target.checked})}
                    className="h-5 w-5 rounded text-indigo-600 shrink-0"
                  />
                </label>

                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-slate-600 dark:text-slate-300">
                      Before bedtime:
                    </span>
                    <input
                      type="number"
                      min={5}
                      max={240}
                      value={cutoffMinInput}
                      onChange={(e) => {
                        setCutoffMinInput(e.target.value);
                        const n = parseInt(e.target.value, 10);
                        if (Number.isFinite(n) && n >= 5 && n <= 240) {
                          cutoffDebouncerRef.current.schedule(n);
                        }
                      }}
                      onBlur={() => {
                        const n = parseInt(cutoffMinInput, 10);
                        const safe = Number.isFinite(n) ? Math.min(240, Math.max(5, n)) : 60;
                        cutoffDebouncerRef.current.cancel();
                        setCutoffMinInput(String(safe));
                        if (safe !== snapshot.profile.preSleepCutoffMin) {
                          updateProfile({preSleepCutoffMin: safe});
                        }
                      }}
                      className="w-20 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-xs font-mono-tabular font-semibold text-slate-900 dark:text-white"
                    />
                    <span className="text-xs text-slate-500 dark:text-slate-400">min</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {[30, 45, 60, 90].map((m) => (
                      <button
                        type="button"
                        key={m}
                        onClick={() => {
                          cutoffDebouncerRef.current.cancel();
                          setCutoffMinInput(String(m));
                          updateProfile({preSleepCutoffMin: m});
                        }}
                        className={`px-2.5 py-1 rounded-lg border text-xs font-mono-tabular font-semibold transition ${
                          snapshot.profile.preSleepCutoffMin === m
                            ? 'border-indigo-600 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300'
                            : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {m}m
                      </button>
                    ))}
                  </div>
                </div>
              </section>

              {/* Daily Workout Reminders Card */}
              <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 sm:p-5 space-y-3.5">
                <label className="flex items-center justify-between cursor-pointer gap-3">
                  <div>
                    <span className="text-sm font-bold text-slate-900 dark:text-white block">
                      Daily Workout Reminder
                    </span>
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      Automatically stops for the day once you log a workout
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    aria-label="Enable daily workout reminder"
                    checked={Boolean(snapshot.reminders.workoutReminderEnabled)}
                    onChange={(e) =>
                      updateReminders({workoutReminderEnabled: e.target.checked})
                    }
                    className="h-5 w-5 rounded text-emerald-600 shrink-0"
                  />
                </label>

                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3">
                  <div>
                    <span className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                      How often?
                    </span>
                    <div className="grid grid-cols-2 gap-1.5 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl">
                      {(
                        [
                          {id: 'once', label: 'Once a day (Recommended)'},
                          {id: 'twice', label: 'Twice a day (+ backup)'},
                        ] as const
                      ).map((opt) => {
                        const active =
                          (snapshot.reminders.workoutReminderFrequency ?? 'once') === opt.id;
                        return (
                          <button
                            type="button"
                            key={opt.id}
                            onClick={() =>
                              updateReminders({workoutReminderFrequency: opt.id})
                            }
                            className={`py-2 px-2 rounded-lg text-[11px] font-semibold transition ${
                              active
                                ? 'bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-400 shadow-xs'
                                : 'text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                        {snapshot.reminders.workoutReminderFrequency === 'twice'
                          ? 'First reminder time'
                          : 'Reminder time'}
                      </label>
                      <input
                        type="time"
                        aria-label="Primary workout reminder time"
                        value={snapshot.reminders.workoutReminderTime ?? '17:00'}
                        onChange={(e) => {
                          if (/^\d{2}:\d{2}$/.test(e.target.value)) {
                            updateReminders({workoutReminderTime: e.target.value});
                          }
                        }}
                        className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs font-mono-tabular font-semibold text-slate-900 dark:text-white"
                      />
                    </div>

                    {snapshot.reminders.workoutReminderFrequency === 'twice' && (
                      <div>
                        <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                          Second backup nudge
                        </label>
                        <input
                          type="time"
                          aria-label="Second workout reminder time"
                          value={snapshot.reminders.workoutReminderSecondTime ?? '19:30'}
                          onChange={(e) => {
                            if (/^\d{2}:\d{2}$/.test(e.target.value)) {
                              updateReminders({workoutReminderSecondTime: e.target.value});
                            }
                          }}
                          className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs font-mono-tabular font-semibold text-slate-900 dark:text-white"
                        />
                      </div>
                    )}
                  </div>
                </div>
              </section>

              {/* Sound Card */}
              <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 sm:p-5 space-y-4">
                <label className="flex items-center justify-between cursor-pointer">
                  <div>
                    <span className="text-sm font-bold text-slate-900 dark:text-white block">
                      Sound &amp; Volume
                    </span>
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      Chime preset or your own audio clip
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    checked={snapshot.reminders.soundEnabled}
                    onChange={(e) => updateReminders({soundEnabled: e.target.checked})}
                    className="h-5 w-5 rounded text-sky-600"
                  />
                </label>

                <div className="space-y-3 pt-3 border-t border-slate-100 dark:border-slate-800">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                      Sound Tone
                    </label>
                    <select
                      value={snapshot.reminders.soundId ?? 'bright-chime'}
                      onChange={(e) => {
                        const nextId = e.target.value as NotificationSoundId;
                        updateReminders({soundId: nextId});
                        playReminderSound({
                          soundId: nextId,
                          volume: snapshot.reminders.soundVolume ?? 0.85,
                          customSoundDataUrl: snapshot.reminders.customSoundDataUrl,
                          variant: 'reminder',
                        });
                      }}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2.5 text-xs text-slate-900 dark:text-white"
                    >
                      {SOUND_PRESET_OPTIONS.map((opt) => (
                        <option
                          key={opt.id}
                          value={opt.id}
                          disabled={opt.id === 'custom' && !snapshot.reminders.customSoundDataUrl}
                        >
                          {opt.label} — {opt.description}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <div className="flex items-center justify-between text-xs mb-1">
                      <span className="inline-flex items-center gap-1.5 font-medium text-slate-600 dark:text-slate-300">
                        <Volume2 className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                        Volume
                      </span>
                      <span className="font-mono-tabular font-semibold text-slate-900 dark:text-white">
                        {Math.round(volumeDraft * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.2}
                      max={1}
                      step={0.05}
                      value={volumeDraft}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        setVolumeDraft(v);
                        volumeDebouncerRef.current.schedule(v);
                      }}
                      onPointerUp={() => volumeDebouncerRef.current.flush()}
                      onBlur={() => volumeDebouncerRef.current.flush()}
                      className="w-full accent-sky-600 cursor-pointer"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => audioInputRef.current?.click()}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        {snapshot.reminders.customSoundName ? 'Replace Audio' : 'Custom Audio'}
                      </button>
                      <input
                        ref={audioInputRef}
                        type="file"
                        accept="audio/*"
                        onChange={handleCustomSoundUpload}
                        className="hidden"
                      />
                      {snapshot.reminders.customSoundDataUrl && (
                        <button
                          type="button"
                          onClick={() => {
                            updateReminders({
                              customSoundDataUrl: null,
                              customSoundName: null,
                              soundId:
                                snapshot.reminders.soundId === 'custom'
                                  ? 'bright-chime'
                                  : snapshot.reminders.soundId,
                            });
                            notifyStatus('Removed custom audio file.');
                          }}
                          className="text-xs text-rose-600 dark:text-rose-400 hover:underline px-2 py-1"
                        >
                          Remove ({snapshot.reminders.customSoundName ?? 'Audio'})
                        </button>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        playReminderSound({
                          soundId: snapshot.reminders.soundId ?? 'bright-chime',
                          volume: snapshot.reminders.soundVolume ?? 0.85,
                          customSoundDataUrl: snapshot.reminders.customSoundDataUrl,
                          variant: 'reminder',
                        })
                      }
                      className="px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-slate-800 text-white text-xs font-semibold hover:opacity-90"
                    >
                      Test Sound
                    </button>
                  </div>
                </div>
              </section>

              {/* Push Notifications & Android Reliability Card */}
              <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 sm:p-5 space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleEnableBrowserNotifs}
                    className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-white text-xs font-semibold min-h-[42px] transition ${
                      snapshot.reminders.browserNotificationsEnabled
                        ? 'bg-emerald-600 hover:bg-emerald-700'
                        : 'bg-sky-600 hover:bg-sky-700'
                    }`}
                  >
                    <Bell className="w-4 h-4" />
                    {snapshot.reminders.browserNotificationsEnabled
                      ? 'Notifications Active · Test'
                      : 'Enable Push Notifications'}
                  </button>
                  {snapshot.reminders.browserNotificationsEnabled && (
                    <button
                      type="button"
                      onClick={() => {
                        updateReminders({browserNotificationsEnabled: false});
                        notifyStatus('Push notifications turned off.');
                      }}
                      className="px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[42px]"
                    >
                      Turn Off
                    </button>
                  )}
                    <button
                      type="button"
                      onClick={() => {
                        testCutoffAlert();
                        handleCloseModal();
                      }}
                      className="px-4 py-2.5 rounded-xl border border-indigo-200 dark:border-indigo-800 text-xs font-medium text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 min-h-[42px]"
                    >
                      Preview Cutoff
                    </button>
                  </div>

                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {snapshot.reminders.browserNotificationsEnabled
                      ? `Scheduled outside the app: every ${snapshot.reminders.intervalMin}m, plus 30m & 5m warnings before your ${formatTimeShort(cutoffStatus.cutoffTimeFormatted)} cutoff.`
                      : 'Turn on push notifications to receive hydration nudges and 30m / 5m pre-cutoff warnings even when closed.'}
                  </p>

                  {isNative && (
                    <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                      <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                        Background Widgets &amp; Alarms (Android)
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                        Many Android phones stop widgets and reminders after you close an app. To prevent that, set battery use to <strong>No restrictions</strong> (or <strong>Unrestricted</strong>), allow <strong>Exact Alarms</strong>, and turn on <strong>Autostart</strong> if your phone has that setting.
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => void openNativeAutostartSettings()}
                          className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          Allow Autostart
                        </button>
                        <button
                          type="button"
                          onClick={() => void openNativeBatterySettings()}
                          className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          {nativeDiag?.ignoringBatteryOptimizations
                            ? 'Battery: Unrestricted ✓'
                            : 'Set Battery: No Restrictions'}
                        </button>
                        <button
                          type="button"
                          onClick={() => void openNativeExactAlarmSettings()}
                          className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          {nativeDiag?.canScheduleExactAlarms
                            ? 'Exact Alarms: Allowed ✓'
                            : 'Allow Exact Alarms'}
                        </button>
                      </div>
                    </div>
                  )}
                </section>
              </div>
            )}

          {/* 4. BACKUP, SYNC & RESET */}
          {ready && section === 'backup' && (
            <div className="space-y-4">
              <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 sm:p-5 flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
                  <Cloud className="w-5 h-5" />
                </div>
                <div className="text-xs leading-relaxed">
                  <div className="font-bold text-slate-900 dark:text-white">
                    Offline-First Storage
                  </div>
                  <p className="text-slate-600 dark:text-slate-300 mt-0.5">
                    {syncMeta.pendingChangesCount} total records saved locally on your device. Export a JSON backup anytime before switching phones or reinstalling.
                  </p>
                </div>
              </section>

              <GoogleBackup />

              <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 sm:p-5 space-y-3">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Export &amp; Restore
                </h3>
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => void handleDownloadJson(false)}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-sky-600 text-white text-xs font-semibold hover:bg-sky-700 min-h-[42px]"
                  >
                    <Download className="w-4 h-4" />
                    Export JSON Backup
                  </button>

                  {isNative && (
                    <button
                      type="button"
                      onClick={() => void handleDownloadJson(true)}
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[42px]"
                    >
                      <Share2 className="w-4 h-4" />
                      Share / Save Copy
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => void handleCopyBackupJson()}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[42px]"
                  >
                    <Copy className="w-4 h-4" />
                    Copy JSON
                  </button>

                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[42px]"
                  >
                    <Upload className="w-4 h-4" />
                    Restore Backup
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="application/json,.json"
                    onChange={handleFileImport}
                    className="hidden"
                  />

                  <PWAInstallButton />
                </div>
              </section>

              {/* Danger Zone with Explicit Confirmation Warning */}
              <section className="rounded-2xl bg-white dark:bg-slate-900 border border-rose-200/80 dark:border-rose-900/60 p-4 sm:p-5 space-y-3">
                <div className="flex items-start gap-3">
                  <div className="w-9 h-9 rounded-xl bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                    <ShieldAlert className="w-5 h-5" />
                  </div>
                  <div className="flex-1">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      Reset Local Data
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Clear all logged water, sleep sessions, workouts, and custom cups to start fresh.
                    </p>
                  </div>
                </div>

                <AnimatePresence mode="wait">
                  {!confirmReset ? (
                    <motion.div
                      key="reset-trigger"
                      initial={{opacity: 0}}
                      animate={{opacity: 1}}
                      exit={{opacity: 0}}
                    >
                      <button
                        type="button"
                        onClick={() => setConfirmReset(true)}
                        className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-rose-300 dark:border-rose-800 text-rose-600 dark:text-rose-400 text-xs font-semibold hover:bg-rose-50 dark:hover:bg-rose-950/40 min-h-[42px]"
                      >
                        <RotateCcw className="w-4 h-4" />
                        Reset All Data
                      </button>
                    </motion.div>
                  ) : (
                    <motion.div
                      key="reset-confirm"
                      initial={{opacity: 0, y: 6}}
                      animate={{opacity: 1, y: 0}}
                      exit={{opacity: 0}}
                      role="alertdialog"
                      aria-label="Confirm reset all data"
                      className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 p-4 space-y-3"
                    >
                      <div className="flex items-start gap-2.5 text-rose-800 dark:text-rose-200">
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                        <div className="text-xs leading-relaxed">
                          <strong>Are you sure?</strong> This will permanently erase all hydration logs, sleep records, workouts, and custom settings on this device unless you exported a JSON backup first.
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setConfirmReset(false)}
                          className="px-4 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 min-h-[38px]"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            resetAllData();
                            setWeightInput('74');
                            setManualGoalInput('');
                            setIntervalInput('75');
                            setCutoffMinInput('60');
                            setVolumeDraft(0.85);
                            setConfirmReset(false);
                            notifyStatus('All local records have been erased.', 'info');
                          }}
                          className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold min-h-[38px]"
                        >
                          Yes, Erase Everything
                        </button>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </section>
            </div>
          )}
        </div>
      </motion.div>
    </motion.div>
  );
};
