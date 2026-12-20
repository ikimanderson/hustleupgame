import { Mode, PAR_SECONDS, TIME_BONUS_PER_SEC, TOKEN_DOLLARS } from "./config";

/** 252.37 -> "4:12.3" (digits=1) or "4:12.37" (digits=2) */
export function formatTime(sec: number, digits: 1 | 2 = 1) {
  const safe = Math.max(0, sec);
  const scale = digits === 1 ? 10 : 100;
  const total = Math.floor(safe * scale);
  const frac = total % scale;
  const whole = Math.floor(total / scale);
  const m = Math.floor(whole / 60);
  const s = whole % 60;
  return `${m}:${String(s).padStart(2, "0")}.${String(frac).padStart(digits, "0")}`;
}

/** 12500 -> "$12,500" */
export function formatMoney(dollars: number) {
  const n = Math.max(0, Math.round(dollars));
  return "$" + String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

export const raised = (tokens: number) => tokens * TOKEN_DOLLARS;

export function timeBonus(mode: Mode, sec: number) {
  return Math.max(0, Math.round((PAR_SECONDS[mode] - sec) * TIME_BONUS_PER_SEC));
}
