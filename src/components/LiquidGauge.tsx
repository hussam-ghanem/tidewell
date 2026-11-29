import React from 'react';
import {motion} from 'motion/react';
import {VolumeUnit} from '../types/wellness';
import {mlToDisplay} from '../utils/wellnessEngine';

interface LiquidGaugeProps {
  intakeMl: number;
  goalMl: number;
  unit: VolumeUnit;
  cutoffActive?: boolean;
  onHero?: boolean;
  defaultCupLabel?: string;
  onTapDefaultCup?: () => void;
}

export const LiquidGauge: React.FC<LiquidGaugeProps> = ({
  intakeMl,
  goalMl,
  unit,
  cutoffActive = false,
  onHero = false,
  defaultCupLabel,
  onTapDefaultCup,
}) => {
  const rawPct = goalMl > 0 ? Math.round((intakeMl / goalMl) * 100) : 0;
  const clampedPct = Math.max(0, Math.min(100, rawPct));
  const remainingMl = Math.max(0, goalMl - intakeMl);

  const size = 236;
  const strokeWidth = 11;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (clampedPct / 100) * circumference;

  const innerTop = 20;
  const innerHeight = 196;
  const fillY = innerTop + innerHeight * (1 - clampedPct / 100);

  const ringColor = cutoffActive
    ? '#A5B4FC'
    : rawPct >= 100
      ? '#34D399'
      : onHero
        ? '#FFFFFF'
        : '#0284C7';

  const circleContent = (
    <div className="relative flex items-center justify-center select-none">
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        className="overflow-visible drop-shadow-sm"
        role="img"
        aria-label={`Hydration progress ${rawPct}%`}
      >
        <defs>
          <clipPath id="tidewell-tank-clip">
            <circle cx={size / 2} cy={size / 2} r={96} />
          </clipPath>
          <linearGradient id="tidewell-wave-back" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={onHero ? '#FFFFFF' : '#38BDF8'} stopOpacity={onHero ? '0.22' : '0.32'} />
            <stop offset="100%" stopColor={onHero ? '#E0F2FE' : '#0284C7'} stopOpacity={onHero ? '0.36' : '0.52'} />
          </linearGradient>
          <linearGradient id="tidewell-wave-front" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={onHero ? '#FFFFFF' : '#0EA5E9'} stopOpacity={onHero ? '0.36' : '0.50'} />
            <stop offset="100%" stopColor={onHero ? '#BAE6FD' : '#0369A1'} stopOpacity={onHero ? '0.55' : '0.72'} />
          </linearGradient>
        </defs>

        {/* Inner Tank Backdrop */}
        <circle
          cx={size / 2}
          cy={size / 2}
          r={96}
          className={onHero ? 'fill-white/10' : 'fill-sky-50/80 dark:fill-slate-900/90'}
        />

        {/* Animated Dual-Layer Liquid Wave */}
        <g clipPath="url(#tidewell-tank-clip)">
          {clampedPct > 0 && (
            <g
              style={{
                transform: `translateY(${fillY}px)`,
                transition: 'transform 700ms cubic-bezier(0.16, 1, 0.3, 1)',
              }}
            >
              <path
                className="animate-wave-slow"
                d="M 0 0 Q 30 -11 60 0 T 120 0 T 180 0 T 240 0 T 300 0 T 360 0 T 420 0 T 480 0 L 480 240 L 0 240 Z"
                fill="url(#tidewell-wave-back)"
              />
              <path
                className="animate-wave-fast"
                d="M 0 4 Q 30 13 60 4 T 120 4 T 180 4 T 240 4 T 300 4 T 360 4 T 420 4 T 480 4 L 480 240 L 0 240 Z"
                fill="url(#tidewell-wave-front)"
              />
            </g>
          )}
        </g>

        {/* Outer Track */}
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={strokeWidth}
          className={onHero ? 'stroke-white/20' : 'stroke-slate-200/80 dark:stroke-slate-800'}
        />

        {/* Outer Progress Ring */}
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={strokeWidth}
          stroke={ringColor}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
          style={{transition: 'stroke-dashoffset 700ms cubic-bezier(0.16, 1, 0.3, 1)'}}
        />
      </svg>

      {/* Center Readout */}
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-6">
        <span
          className={`font-mono-tabular text-5xl font-extrabold tracking-tight ${
            onHero ? 'text-white' : 'text-slate-900 dark:text-white'
          }`}
        >
          {rawPct}%
        </span>
        <span
          className={`mt-1.5 font-mono-tabular text-sm font-semibold ${
            onHero ? 'text-white/95' : 'text-slate-800 dark:text-slate-100'
          }`}
        >
          {mlToDisplay(intakeMl, unit)}
        </span>
        <span
          className={`mt-0.5 text-xs ${
            onHero ? 'text-sky-100/90' : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          of {mlToDisplay(goalMl, unit)}
        </span>
        <div
          className={`mt-2 text-[11px] font-medium ${
            onHero ? 'text-white/90' : 'text-slate-600 dark:text-slate-300'
          }`}
        >
          {remainingMl > 0 ? `${mlToDisplay(remainingMl, unit)} left` : 'Target reached'}
        </div>
      </div>
    </div>
  );

  if (!onTapDefaultCup) {
    return <div className="shrink-0">{circleContent}</div>;
  }

  return (
    <div className="flex flex-col items-center shrink-0">
      <motion.button
        type="button"
        onClick={onTapDefaultCup}
        whileHover={{scale: 1.02}}
        whileTap={{scale: 0.94}}
        transition={{duration: 0.15}}
        aria-label={
          defaultCupLabel
            ? `Tap circle to log default cup (${defaultCupLabel})`
            : 'Tap circle to log default cup'
        }
        className="rounded-full focus:outline-none focus-visible:ring-4 focus-visible:ring-white/60 cursor-pointer"
      >
        {circleContent}
      </motion.button>
      {defaultCupLabel && (
        <span
          className={`mt-2.5 text-[11px] font-medium tracking-tight ${
            onHero ? 'text-sky-100/90' : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          Tap circle · {defaultCupLabel}
        </span>
      )}
    </div>
  );
};
