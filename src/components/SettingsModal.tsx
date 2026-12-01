import React, {useRef, useState} from 'react';
import {
  Bell,
  Check,
  Cloud,
  CloudSun,
  Download,
  Edit3,
  MapPin,
  Moon,
  Pin,
  Plus,
  RotateCcw,
  Search,
  Star,
  Sun,
  Trash2,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import {motion} from 'motion/react';
import {useWellness} from '../context/WellnessContext';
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
import {LocalSyncAdapter} from '../utils/syncAdapter';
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

export const SettingsModal: React.FC<{
  initialSection?: 'profile' | 'drinks' | 'reminders' | 'backup';
  onClose: () => void;
}> = ({initialSection = 'profile', onClose}) => {
  const {
    snapshot,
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

  const [section, setSection] = useState<'profile' | 'drinks' | 'reminders' | 'backup'>(initialSection);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);
  const [statusMsg, setStatusMsg] = useState<string>('');

  // Location Search State
  const [cityQuery, setCityQuery] = useState('');
  const [cityResults, setCityResults] = useState<GeocodingResult[]>([]);
  const [searchingCity, setSearchingCity] = useState(false);

  // Local text state for weight, manual goal, custom reminder interval & cutoff minutes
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

  // Simple Add & Edit Cup State (Name + Size + Icon + Color)
  const [newCupLabel, setNewCupLabel] = useState('');
  const [newCupVol, setNewCupVol] = useState<string>('');
  const [newCupIcon, setNewCupIcon] = useState<DrinkIconKey>('droplet');
  const [newCupColor, setNewCupColor] = useState('#0284C7');

  const [editingCupId, setEditingCupId] = useState<string | null>(null);
  const [editCupLabel, setEditCupLabel] = useState('');
  const [editCupVol, setEditCupVol] = useState<string>('250');
  const [editCupIcon, setEditCupIcon] = useState<DrinkIconKey>('droplet');
  const [editCupColor, setEditCupColor] = useState('#0284C7');

  const unit = snapshot.profile.volumeUnit;
  const calc = computeBaseWaterGoalMl(snapshot.profile, snapshot.weatherCache);
  const syncMeta = LocalSyncAdapter.getSyncMetadata(snapshot);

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
      if (results.length === 0) setStatusMsg('No matching cities found. Try another spelling.');
    } catch {
      setStatusMsg('Could not search locations while offline.');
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
    const drinkId = `cupdrink-${Date.now()}`;
    const createdName = newCupLabel.trim();
    saveCupPreset({
      id: cupId,
      label: createdName,
      volumeMl: Math.max(30, volMl),
      drinkTypeId: drinkId,
      iconKey: newCupIcon,
      colorHex: newCupColor,
      pinnedToWidget: false,
    });
    setNewCupLabel('');
    setNewCupVol('');
    setStatusMsg(`Added "${createdName}" to your cups.`);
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
  };

  const handleCustomSoundUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 1_500_000) {
      setStatusMsg('Please choose a short notification clip under 1.5 MB.');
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
      setStatusMsg(`Custom notification sound "${file.name}" saved.`);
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
        'Smart hydration reminders and bedtime cutoff alerts are enabled.'
      );
      if (snapshot.reminders.soundEnabled) {
        playReminderSound({
          soundId: snapshot.reminders.soundId ?? 'bright-chime',
          volume: snapshot.reminders.soundVolume ?? 0.85,
          customSoundDataUrl: snapshot.reminders.customSoundDataUrl,
          variant: 'reminder',
        });
      }
      setStatusMsg('Push notifications enabled and test alert sent.');
    } else if (res === 'denied') {
      updateReminders({browserNotificationsEnabled: false});
      setStatusMsg('Notifications are blocked in Android or browser app settings.');
    } else {
      setStatusMsg('System notifications are not supported in this browser.');
    }
  };

  const handleDownloadJson = () => {
    const data = exportBackup();
    const blob = new Blob([data], {type: 'application/json'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tidewell-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleFileImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        importBackup(String(reader.result));
        setStatusMsg('Backup restored successfully.');
      } catch {
        setStatusMsg('Invalid backup JSON file.');
      }
    };
    reader.readAsText(file);
  };

  return (
    <motion.div
      initial={{opacity: 0}}
      animate={{opacity: 1}}
      exit={{opacity: 0}}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-sm p-0 sm:p-4"
    >
      <motion.div
        initial={{opacity: 0, y: 24, scale: 0.98}}
        animate={{opacity: 1, y: 0, scale: 1}}
        transition={{duration: 0.22, ease: [0.16, 1, 0.3, 1]}}
        className="w-full sm:max-w-2xl rounded-t-3xl sm:rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl max-h-[92vh] flex flex-col overflow-hidden"
      >
        <div className="px-4 sm:px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            Settings &amp; Customization
          </h2>
          <button
            onClick={onClose}
            aria-label="Close settings"
            className="p-2 rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 min-h-[40px] min-w-[40px] flex items-center justify-center"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-4 sm:px-6 pt-3 pb-2 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-1.5">
          {(
            [
              {id: 'profile', label: 'Body & Weather'},
              {id: 'drinks', label: 'Cups'},
              {id: 'reminders', label: 'Reminders & Cutoff'},
              {id: 'backup', label: 'Offline & Sync'},
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              onClick={() => setSection(t.id)}
              className={`px-3 py-2 rounded-xl text-xs font-semibold transition whitespace-nowrap ${
                section === t.id
                  ? 'bg-sky-600 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="p-4 sm:p-6 overflow-y-auto space-y-6 flex-1">
          {statusMsg && (
            <div className="rounded-xl bg-sky-50 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800 px-4 py-2.5 text-xs text-sky-800 dark:text-sky-200">
              {statusMsg}
            </div>
          )}

          {/* BODY PROFILE & AUTOMATIC WEATHER */}
          {section === 'profile' && (
            <div className="space-y-5">
              {/* Automatic Country / GPS Weather */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/30 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <CloudSun className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                    <span className="text-sm font-bold text-slate-900 dark:text-white">
                      Automatic Local Heat
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={detectGpsWeather}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-600 text-white text-xs font-semibold hover:bg-sky-700"
                  >
                    <MapPin className="w-3.5 h-3.5" />
                    {weatherLoading ? 'Locating...' : 'Use GPS Location'}
                  </button>
                </div>

                {snapshot.weatherCache && (
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    Active:{' '}
                    <strong>
                      {snapshot.weatherCache.locationName}
                      {snapshot.profile.location?.admin1
                        ? `, ${snapshot.profile.location.admin1}`
                        : ''}
                    </strong>{' '}
                    ({snapshot.weatherCache.country}) ·{' '}
                    <span className="font-mono-tabular">{snapshot.weatherCache.currentTempC}°C</span> now (Peak {snapshot.weatherCache.peakTempC}°C) ·{' '}
                    {snapshot.weatherCache.transitionNote}
                  </p>
                )}

                {weatherError && (
                  <p className="text-xs text-amber-600 dark:text-amber-400">{weatherError}</p>
                )}

                <form onSubmit={handleCitySearch} className="flex gap-2">
                  <input
                    type="text"
                    placeholder="Search specific city (e.g., Austin, US or Cairo, Egypt)"
                    value={cityQuery}
                    onChange={(e) => setCityQuery(e.target.value)}
                    className="flex-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white"
                  />
                  <button
                    type="submit"
                    className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1"
                  >
                    <Search className="w-3.5 h-3.5" />
                    {searchingCity ? '...' : 'Find'}
                  </button>
                </form>

                {cityResults.length > 0 && (
                  <ul className="divide-y divide-slate-200 dark:divide-slate-700 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 overflow-hidden max-h-56 overflow-y-auto">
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
                            setStatusMsg(
                              `Updated weather location to ${c.name}${c.admin1 ? `, ${c.admin1}` : ''} (${c.country}).`
                            );
                          }}
                          className="w-full px-3 py-2 text-left text-xs hover:bg-sky-50 dark:hover:bg-sky-950/50 flex items-center justify-between gap-2"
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
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                    Biological Sex
                  </label>
                  <div className="grid grid-cols-2 gap-1.5 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl">
                    {(['male', 'female'] as BiologicalSex[]).map((sex) => (
                      <button
                        key={sex}
                        onClick={() =>
                          updateProfile({
                            sex,
                            femaleModifier: sex === 'male' ? 'none' : snapshot.profile.femaleModifier,
                          })
                        }
                        className={`py-2 rounded-lg text-xs font-semibold capitalize ${
                          snapshot.profile.sex === sex
                            ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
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
                  <div className="grid grid-cols-2 gap-1.5 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl">
                    {(['ml', 'oz'] as VolumeUnit[]).map((u) => (
                      <button
                        key={u}
                        onClick={() => handleUnitSwitch(u)}
                        className={`py-2 rounded-lg text-xs font-semibold uppercase ${
                          snapshot.profile.volumeUnit === u
                            ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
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
                    Additional Need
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
                        key={m.id}
                        onClick={() => updateProfile({femaleModifier: m.id})}
                        className={`py-2 px-2 rounded-xl border text-xs font-medium ${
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

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                    Weight
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="number"
                      min={25}
                      max={400}
                      value={weightInput}
                      onChange={(e) => {
                        setWeightInput(e.target.value);
                        const num = parseFloat(e.target.value);
                        if (Number.isFinite(num) && num >= 25 && num <= 400) {
                          updateProfile({weight: num});
                        }
                      }}
                      onBlur={() => {
                        const num = parseFloat(weightInput);
                        const safe = Number.isFinite(num) ? Math.min(400, Math.max(25, num)) : 70;
                        setWeightInput(String(safe));
                        updateProfile({weight: safe});
                      }}
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono-tabular text-slate-900 dark:text-white"
                    />
                    <select
                      value={snapshot.profile.weightUnit}
                      onChange={(e) => updateProfile({weightUnit: e.target.value as WeightUnit})}
                      className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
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
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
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
                      updateProfile({manualWaterGoalMl: null});
                      return;
                    }
                    const v = parseFloat(raw);
                    if (Number.isFinite(v) && v > 0) {
                      updateProfile({manualWaterGoalMl: displayToMl(v, unit)});
                    }
                  }}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono-tabular text-slate-900 dark:text-white"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <label className="flex items-center gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={snapshot.profile.streakGraceEnabled}
                    onChange={(e) => updateProfile({streakGraceEnabled: e.target.checked})}
                    className="rounded border-slate-300 text-sky-600"
                  />
                  <span className="text-xs text-slate-700 dark:text-slate-300">
                    Enable 1-day Streak Grace
                  </span>
                </label>

                <button
                  type="button"
                  onClick={toggleTheme}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  {snapshot.theme === 'dark' ? (
                    <>
                      <Sun className="w-3.5 h-3.5 text-amber-400" />
                      Switch to Light Mode
                    </>
                  ) : (
                    <>
                      <Moon className="w-3.5 h-3.5 text-slate-600" />
                      Switch to Dark Mode
                    </>
                  )}
                </button>
              </div>
            </div>
          )}

          {/* SIMPLE CUPS MANAGER (NAME + ICON + COLOR + SIZE) */}
          {section === 'drinks' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Your Cups &amp; Drinks
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Star one for your default &amp; Circle widget · Pin up to 4 for home-screen bar widgets.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    resetDrinksAndCupsToDefaults();
                    setStatusMsg('Restored default cups.');
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[36px]"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reset Defaults
                </button>
              </div>

              {/* Simple Add Cup Form */}
              <form
                onSubmit={handleAddCup}
                className="rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 p-4 space-y-3"
              >
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <input
                    type="text"
                    placeholder="Cup name (e.g., Tea, Bottle)"
                    value={newCupLabel}
                    onChange={(e) => setNewCupLabel(e.target.value)}
                    className="sm:col-span-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-xs text-slate-900 dark:text-white"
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
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-xs font-mono-tabular text-slate-900 dark:text-white"
                      required
                    />
                    <span className="text-xs font-medium text-slate-500 dark:text-slate-400 shrink-0">
                      {unit}
                    </span>
                  </div>
                </div>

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
                            ? 'border-sky-600 bg-white dark:bg-slate-900 shadow-xs'
                            : 'border-transparent hover:bg-white/60 dark:hover:bg-slate-800'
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

              {/* Simple Cups List */}
              <ul className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-2xl px-3.5 sm:px-4">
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
                            className="sm:col-span-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white"
                          />
                          <div className="flex items-center gap-1.5">
                            <input
                              type="number"
                              min={1}
                              step="any"
                              inputMode="decimal"
                              value={editCupVol}
                              onChange={(e) => setEditCupVol(e.target.value)}
                              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs font-mono-tabular text-slate-900 dark:text-white"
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
            </div>
          )}

          {/* REMINDERS & BEDTIME CUTOFF */}
          {section === 'reminders' && (
            <div className="space-y-4">
              <label className="flex items-center justify-between p-4 rounded-2xl border border-slate-200 dark:border-slate-800 cursor-pointer">
                <div>
                  <span className="text-sm font-semibold text-slate-900 dark:text-white block">
                    Smart Hydration Reminders
                  </span>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    Automatically speeds up slightly on hot or workout days, and resets whenever you log
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={snapshot.reminders.enabled}
                  onChange={(e) => updateReminders({enabled: e.target.checked})}
                  className="h-5 w-5 rounded text-sky-600"
                />
              </label>

              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-4">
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
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-xs text-slate-900 dark:text-white"
                  >
                    <option value="smart-deficit">
                      Smart Pace (only nudges if behind schedule)
                    </option>
                    <option value="fixed-interval">
                      Fixed Interval (repeats on your exact minutes)
                    </option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                    Reminder Interval (minutes · enter any number 5–360)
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
                            updateReminders({intervalMin: n});
                          }
                        }}
                        onBlur={() => {
                          const n = parseInt(intervalInput, 10);
                          const safe = Number.isFinite(n) ? Math.min(360, Math.max(5, n)) : 60;
                          setIntervalInput(String(safe));
                          updateReminders({intervalMin: safe});
                        }}
                        className="w-24 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono-tabular font-semibold text-slate-900 dark:text-white"
                      />
                      <span className="text-xs text-slate-500 dark:text-slate-400">min</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {[20, 30, 45, 60, 90].map((m) => (
                        <button
                          type="button"
                          key={m}
                          onClick={() => {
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
              </div>

              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                <label className="flex items-center justify-between cursor-pointer gap-3">
                  <div>
                    <span className="text-sm font-semibold text-slate-900 dark:text-white block">
                      Stop-Drinking Bedtime Cutoff Alert
                    </span>
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      Starts at{' '}
                      <strong className="font-mono-tabular text-slate-700 dark:text-slate-200">
                        {formatTimeShort(cutoffStatus.cutoffTimeFormatted)}
                      </strong>{' '}
                      ({snapshot.profile.preSleepCutoffMin} min before bedtime) · shows on Home &amp; widgets
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    checked={snapshot.reminders.cutoffAlertEnabled}
                    onChange={(e) => updateReminders({cutoffAlertEnabled: e.target.checked})}
                    className="h-5 w-5 rounded text-indigo-600 shrink-0"
                  />
                </label>

                <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-slate-600 dark:text-slate-300">
                      Remind before bedtime:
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
                          updateProfile({preSleepCutoffMin: n});
                        }
                      }}
                      onBlur={() => {
                        const n = parseInt(cutoffMinInput, 10);
                        const safe = Number.isFinite(n) ? Math.min(240, Math.max(5, n)) : 60;
                        setCutoffMinInput(String(safe));
                        updateProfile({preSleepCutoffMin: safe});
                      }}
                      className="w-20 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs font-mono-tabular font-semibold text-slate-900 dark:text-white"
                    />
                    <span className="text-xs text-slate-500 dark:text-slate-400">min</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {[30, 45, 60, 90].map((m) => (
                      <button
                        type="button"
                        key={m}
                        onClick={() => {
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
              </div>

              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-4">
                <label className="flex items-center justify-between cursor-pointer">
                  <div>
                    <span className="text-sm font-semibold text-slate-900 dark:text-white block">
                      Reminder & Cutoff Sound
                    </span>
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      Choose a louder chime or upload your own notification audio
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    checked={snapshot.reminders.soundEnabled}
                    onChange={(e) => updateReminders({soundEnabled: e.target.checked})}
                    className="h-5 w-5 rounded text-sky-600"
                  />
                </label>

                <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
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
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-xs text-slate-900 dark:text-white"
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
                        Sound Volume
                      </span>
                      <span className="font-mono-tabular font-semibold text-slate-900 dark:text-white">
                        {Math.round((snapshot.reminders.soundVolume ?? 0.85) * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.2}
                      max={1}
                      step={0.05}
                      value={snapshot.reminders.soundVolume ?? 0.85}
                      onChange={(e) => updateReminders({soundVolume: Number(e.target.value)})}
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
                        {snapshot.reminders.customSoundName ? 'Replace Custom Sound' : 'Add Custom Sound'}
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
                            setStatusMsg('Removed custom audio file.');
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
              </div>

              <div className="space-y-2 pt-2">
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
                      ? 'Notifications Active · Send Test'
                      : 'Enable Push Notifications'}
                  </button>
                  {snapshot.reminders.browserNotificationsEnabled && (
                    <button
                      type="button"
                      onClick={() => {
                        updateReminders({browserNotificationsEnabled: false});
                        setStatusMsg('Push notifications turned off.');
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
                      onClose();
                    }}
                    className="px-4 py-2.5 rounded-xl border border-indigo-200 dark:border-indigo-800 text-xs font-medium text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 min-h-[42px]"
                  >
                    Preview Cutoff Alert
                  </button>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {snapshot.reminders.browserNotificationsEnabled
                    ? `Scheduled even when closed: hydration every ${snapshot.reminders.intervalMin}m and bedtime cutoff at ${formatTimeShort(cutoffStatus.cutoffTimeFormatted)}.`
                    : 'Enable push notifications to receive hydration nudges and bedtime cutoff alerts outside the app.'}
                </p>
              </div>
            </div>
          )}

          {/* OFFLINE BACKUP & FUTURE SYNC */}
          {section === 'backup' && (
            <div className="space-y-5">
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 p-4 flex items-start gap-3">
                <Cloud className="w-5 h-5 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
                <div className="text-xs leading-relaxed">
                  <div className="font-semibold text-slate-900 dark:text-white">
                    Offline-First Storage Active · Sync-Ready Adapter
                  </div>
                  <p className="text-slate-600 dark:text-slate-300 mt-1">
                    {syncMeta.pendingChangesCount} total records stored locally on your device with timestamps ready for connecting your chosen sync service later.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <PWAInstallButton />
                <button
                  onClick={handleDownloadJson}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[44px]"
                >
                  <Download className="w-4 h-4" />
                  Export JSON Backup
                </button>
                <button
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[44px]"
                >
                  <Upload className="w-4 h-4" />
                  Restore JSON Backup
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/json"
                  onChange={handleFileImport}
                  className="hidden"
                />
              </div>

              <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-3">
                <button
                  onClick={() => {
                    resetAllData();
                    setStatusMsg('All local records cleared.');
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-rose-200 dark:border-rose-900 text-rose-600 dark:text-rose-400 text-xs font-semibold hover:bg-rose-50 dark:hover:bg-rose-950/40 min-h-[42px]"
                >
                  <RotateCcw className="w-4 h-4" />
                  Reset All Data
                </button>
              </div>
            </div>
          )}
        </div>
      </motion.div>
    </motion.div>
  );
};
