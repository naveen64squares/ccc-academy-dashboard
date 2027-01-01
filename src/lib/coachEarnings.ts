import type { AttendanceLog, Coach } from '../types/database';

/**
 * Returns the coach's effective per-class fee for a single attendance row.
 * - Non-present sessions (Absent, Excused, Rescheduled, Holiday) always earn 0.
 * - Prefers the exact per-class fee (`log.coach_fee`) set by Master Admin.
 * - Falls back to the coach's default per-class rate when `rate_type === 'hourly'`.
 */
export function getEffectiveClassFee(
  log: AttendanceLog,
  coach?: Coach | null,
): number {
  if (log.status !== 'present') return 0;

  const explicitFee = Number(log.coach_fee);
  if (Number.isFinite(explicitFee) && explicitFee > 0) {
    return explicitFee;
  }

  const defaultRate = coach?.hourly_or_monthly_rate;
  if (
    coach?.rate_type === 'hourly' &&
    defaultRate !== null &&
    defaultRate !== undefined &&
    Number.isFinite(defaultRate) &&
    defaultRate > 0
  ) {
    const deducted = Number(log.classes_deducted);
    const multiplier = Number.isFinite(deducted) && deducted > 0 ? deducted : 1;
    return Math.round(defaultRate * multiplier * 100) / 100;
  }

  return 0;
}

export interface CoachMonthEarningsSummary {
  present: number;
  absent: number;
  rescheduled: number;
  holiday: number;
  pricedPresentSessions: number;
  presentFeesSum: number;
  totalEarned: number;
  paidOut: number;
  pendingPayout: number;
  sourceKind: 'per_class' | 'retainer' | 'none';
}

/**
 * Computes monthly earnings for a single coach from their attendance logs.
 * Guarantees that the sum of Present rows matches the My Earnings total.
 */
export function computeCoachMonthEarnings(
  logs: AttendanceLog[],
  coach?: Coach | null,
): CoachMonthEarningsSummary {
  const presentLogs = logs.filter((l) => l.status === 'present');
  const absent = logs.filter(
    (l) => l.status === 'absent_unexcused' || l.status === 'absent_excused',
  ).length;
  const rescheduled = logs.filter((l) => l.status === 'rescheduled').length;
  const holiday = logs.filter((l) => l.status === 'holiday').length;

  let presentFeesSum = 0;
  let pricedPresentSessions = 0;
  for (const l of presentLogs) {
    const fee = getEffectiveClassFee(l, coach);
    presentFeesSum += fee;
    if (fee > 0) pricedPresentSessions++;
  }

  const rate = coach?.hourly_or_monthly_rate ?? null;
  const hasMonthlyRetainer =
    coach?.rate_type === 'monthly' &&
    rate !== null &&
    Number.isFinite(rate) &&
    rate > 0;

  let totalEarned = 0;
  let sourceKind: CoachMonthEarningsSummary['sourceKind'] = 'none';

  if (presentFeesSum > 0) {
    totalEarned = presentFeesSum;
    sourceKind = 'per_class';
  } else if (hasMonthlyRetainer) {
    totalEarned = coach?.active ? rate! : 0;
    sourceKind = 'retainer';
  }

  const paidOut = 0;
  const pendingPayout = Math.max(0, totalEarned - paidOut);

  return {
    present: presentLogs.length,
    absent,
    rescheduled,
    holiday,
    pricedPresentSessions,
    presentFeesSum,
    totalEarned,
    paidOut,
    pendingPayout,
    sourceKind,
  };
}
