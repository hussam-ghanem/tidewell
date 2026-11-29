import React from 'react';
import {
  Bike,
  Citrus,
  Coffee,
  CupSoda,
  Droplet,
  Dumbbell,
  Footprints,
  Home,
  Leaf,
  Milk,
  Sparkles,
  Trophy,
  Wine,
  Zap,
} from 'lucide-react';
import {DrinkIconKey, WorkoutCategory} from '../types/wellness';

export const DrinkIcon: React.FC<{iconKey: DrinkIconKey; className?: string; color?: string}> = ({
  iconKey,
  className = 'w-5 h-5',
  color,
}) => {
  const style = color ? {color} : undefined;
  switch (iconKey) {
    case 'sparkles':
      return <Sparkles className={className} style={style} />;
    case 'coffee':
      return <Coffee className={className} style={style} />;
    case 'tea':
      return <Leaf className={className} style={style} />;
    case 'milk':
      return <Milk className={className} style={style} />;
    case 'zap':
      return <Zap className={className} style={style} />;
    case 'citrus':
      return <Citrus className={className} style={style} />;
    case 'cup':
      return <CupSoda className={className} style={style} />;
    case 'wine':
      return <Wine className={className} style={style} />;
    case 'droplet':
    default:
      return <Droplet className={className} style={style} />;
  }
};

export const WorkoutIcon: React.FC<{category: WorkoutCategory; className?: string}> = ({
  category,
  className = 'w-5 h-5',
}) => {
  switch (category) {
    case 'gym':
      return <Dumbbell className={className} />;
    case 'running':
      return <Footprints className={className} />;
    case 'cycling':
      return <Bike className={className} />;
    case 'sports':
      return <Trophy className={className} />;
    case 'home':
      return <Home className={className} />;
    case 'walking':
    case 'workout':
    default:
      return <Dumbbell className={className} />;
  }
};

export const WORKOUT_CATEGORY_LABELS: Record<WorkoutCategory, string> = {
  workout: 'Worked Out',
  gym: 'Gym',
  running: 'Run',
  walking: 'Walk',
  home: 'Home Workout',
  cycling: 'Cycling',
  sports: 'Sports',
};
