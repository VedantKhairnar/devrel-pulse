import type { MetricKey } from '../types.js';
import { plays, type Play } from './plays.js';

export { plays, type Play } from './plays.js';
export { thresholds, statusFor, type Threshold } from './thresholds.js';

export const metricKeys = Object.keys(plays) as MetricKey[];

export function getPlay(key: string): Play | undefined {
  return (plays as Record<string, Play>)[key];
}

export function allPlays(): Play[] {
  return metricKeys.map((k) => plays[k]);
}
