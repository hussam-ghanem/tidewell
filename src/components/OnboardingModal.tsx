import React, {useState} from 'react';
import {CloudSun, Droplet, MapPin, Moon, Search} from 'lucide-react';
import {motion} from 'motion/react';
import {useWellness} from '../context/WellnessContext';
import {BiologicalSex, VolumeUnit, WeightUnit} from '../types/wellness';
import {
  computeBaseWaterGoalMl,
  computeSleepCycleRecommendations,
  formatTimeShort,
  mlToDisplay,
} from '../utils/wellnessEngine';
import {GeocodingResult, searchLocations} from '../utils/weatherService';
import {isNativeAndroidApp} from '../utils/nativeWidgetBridge';
import {requestNotificationPermission} from '../utils/notifications';

export const OnboardingModal: React.FC = () => {
  const {
    snapshot,
    weatherLoading,
    updateProfile,
    updateReminders,
    detectGpsWeather,
    setLocationAndFetchWeather,
  } = useWellness();

  const [cityQuery, setCityQuery] = useState('');
  const [cityResults, setCityResults] = useState<GeocodingResult[]>([]);
  const [weightInput, setWeightInput] = useState<string>(String(snapshot.profile.weight));

  const autostartSkip =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('autostart') === '1';

  if (snapshot.profile.onboardingComplete || autostartSkip) return null;

  const {profile} = snapshot;
  const calc = computeBaseWaterGoalMl(profile, snapshot.weatherCache);
  const recommendedBed = computeSleepCycleRecommendations(profile.wakeTime)[1];

  const handleCitySearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cityQuery.trim().length < 2) return;
    try {
      const results = await searchLocations(cityQuery);
      setCityResults(results);
    } catch {
      // Ignore offline search error
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <motion.div
        initial={{opacity: 0, y: 20, scale: 0.97}}
        animate={{opacity: 1, y: 0, scale: 1}}
        transition={{duration: 0.24, ease: [0.16, 1, 0.3, 1]}}
        className="w-full max-w-lg rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 sm:p-8 shadow-2xl max-h-[92vh] overflow-y-auto"
      >
        <div className="flex items-center gap-2.5 text-sky-600 dark:text-sky-400">
          <Droplet className="w-6 h-6" />
          <span className="font-display text-xl font-bold text-slate-900 dark:text-white">
            Welcome to Tidewell
          </span>
        </div>
        <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-300">
          Just a few quick basics—sleep bedtimes and weather heat adjust automatically.
        </p>

        <div className="mt-6 space-y-5">
          {/* Sex & Unit */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                Biological Sex
              </label>
              <div className="grid grid-cols-2 gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl">
                {(['male', 'female'] as BiologicalSex[]).map((sex) => (
                  <button
                    key={sex}
                    type="button"
                    onClick={() => updateProfile({sex})}
                    className={`py-2 rounded-lg text-xs font-semibold capitalize ${
                      profile.sex === sex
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
                Drink Units
              </label>
              <div className="grid grid-cols-2 gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl">
                {(['ml', 'oz'] as VolumeUnit[]).map((u) => (
                  <button
                    key={u}
                    type="button"
                    onClick={() => updateProfile({volumeUnit: u})}
                    className={`py-2 rounded-lg text-xs font-semibold uppercase ${
                      profile.volumeUnit === u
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

          {/* Weight */}
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
              Body Weight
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
                className="flex-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm font-mono-tabular text-slate-900 dark:text-white"
              />
              <select
                value={profile.weightUnit}
                onChange={(e) => updateProfile({weightUnit: e.target.value as WeightUnit})}
                className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm text-slate-900 dark:text-white"
              >
                <option value="kg">kg</option>
                <option value="lbs">lbs</option>
              </select>
            </div>
          </div>

          {/* Target Wake-up Time -> Suggests Bedtime Automatically */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white">
                <Moon className="w-4 h-4 text-indigo-500" />
                When do you want to wake up?
              </div>
              <input
                type="time"
                value={profile.wakeTime}
                onChange={(e) => updateProfile({wakeTime: e.target.value})}
                className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs font-mono-tabular text-slate-900 dark:text-white"
              />
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Suggested bedtime: <strong className="text-indigo-600 dark:text-indigo-400">{formatTimeShort(recommendedBed.bedTimeHHmm)}</strong> (5 sleep cycles · 7.5h), and Tidewell will keep learning your real rhythm as you log nights.
            </p>
          </div>

          {/* Country / GPS Auto-Heat */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white">
                <CloudSun className="w-4 h-4 text-sky-500" />
                Location for Auto-Heat
              </div>
              <button
                type="button"
                onClick={detectGpsWeather}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-sky-600 text-white text-[11px] font-semibold hover:bg-sky-700"
              >
                <MapPin className="w-3 h-3" />
                {weatherLoading ? 'Locating...' : 'Use GPS'}
              </button>
            </div>

            {snapshot.weatherCache && (
              <p className="text-xs text-emerald-700 dark:text-emerald-400 font-medium">
                Synced: {snapshot.weatherCache.locationName} · {snapshot.weatherCache.currentTempC}°C (Peak {snapshot.weatherCache.peakTempC}°C)
              </p>
            )}

            <form onSubmit={handleCitySearch} className="flex gap-2">
              <input
                type="text"
                placeholder="Search city or country (optional)"
                value={cityQuery}
                onChange={(e) => setCityQuery(e.target.value)}
                className="flex-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white"
              />
              <button
                type="submit"
                className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1"
              >
                <Search className="w-3.5 h-3.5" />
                Find
              </button>
            </form>

            {cityResults.length > 0 && (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl overflow-hidden max-h-48 overflow-y-auto">
                {cityResults.slice(0, 6).map((c) => (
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
                      }}
                      className="w-full px-3 py-2 text-left text-xs hover:bg-sky-50 dark:hover:bg-sky-950/50 flex justify-between gap-2"
                    >
                      <span className="font-medium text-slate-900 dark:text-white">
                        {c.name}
                        {c.admin1 ? `, ${c.admin1}` : ''}
                      </span>
                      <span className="text-slate-500 shrink-0">{c.country}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="rounded-2xl bg-sky-50 dark:bg-sky-950/50 border border-sky-200 dark:border-sky-800 p-4 text-center">
            <span className="text-xs text-sky-700 dark:text-sky-300 font-medium">
              Your Personalized Daily Hydration Goal
            </span>
            <div className="mt-1 font-mono-tabular text-2xl font-bold text-slate-900 dark:text-white">
              {mlToDisplay(calc.recommendedBaseMl, profile.volumeUnit)}
            </div>
          </div>

          <div className="pt-1">
            <button
              type="button"
              onClick={async () => {
                if (isNativeAndroidApp() && !snapshot.reminders.browserNotificationsEnabled) {
                  const res = await requestNotificationPermission();
                  if (res === 'granted') {
                    updateReminders({browserNotificationsEnabled: true});
                  }
                }
                updateProfile({onboardingComplete: true});
              }}
              className="w-full rounded-xl bg-sky-600 text-white py-3 text-sm font-semibold hover:bg-sky-700 transition min-h-[48px]"
            >
              Get Started
            </button>
          </div>
        </div>
      </motion.div>
    </div>
  );
};
