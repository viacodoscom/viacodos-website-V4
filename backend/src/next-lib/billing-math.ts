/**
 * Shared billing schedule helpers for both client components and backend/API routes.
 *
 * Initial Pipeline Deposit policy:
 * - Up to $3,600 full rate: 5% initial deposit, remaining 95% after 1st cycle finishes.
 * - Above $3,600 full rate: $135 fixed initial deposit, remaining balance after 1st cycle finishes.
 * - Cycle 2 onward: 100% of the agreed full rate.
 */

export const INITIAL_DEPOSIT_PERCENT_THRESHOLD_USD = 3600;
export const INITIAL_DEPOSIT_CAP_USD = 135;

export function isCappedInitialDeposit(totalPriceUsd: number): boolean {
  return Math.max(0, Math.round(Number(totalPriceUsd) || 0)) > INITIAL_DEPOSIT_PERCENT_THRESHOLD_USD;
}

export function computeInitialDepositUsd(totalPriceUsd: number): number {
  const cleanTotal = Math.max(0, Math.round(Number(totalPriceUsd) || 0));
  if (cleanTotal === 0) return 0;
  if (cleanTotal > INITIAL_DEPOSIT_PERCENT_THRESHOLD_USD) {
    return INITIAL_DEPOSIT_CAP_USD;
  }
  return Math.round(cleanTotal * 0.05);
}

