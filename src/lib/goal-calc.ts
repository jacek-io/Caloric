import { GOAL_MAX } from "./store";

/** Goal calculator: Mifflin-St Jeor. Answers live in component state only and are never stored. */
export const CALC_STEPS = ["sex", "age", "height", "weight", "activity", "aim"] as const;
export type CalcStep = (typeof CALC_STEPS)[number];
export const CALC_RANGE = { age: [18, 100], height: [120, 230], weight: [35, 250] } as const;
export const ACTIVITY = { minimal: 1.2, low: 1.375, average: 1.55, high: 1.725 } as const;
export const AIM = { lose: 0.85, keep: 1, gain: 1.1 } as const;
export const SEX = { female: -161, male: 5, skip: -78 } as const; // skip: the average of both formulas

export type CalcAnswers = {
  sex: keyof typeof SEX | null;
  age: string;
  height: string;
  weight: string;
  activity: keyof typeof ACTIVITY | null;
  aim: keyof typeof AIM | null;
};
export const emptyAnswers: CalcAnswers = { sex: null, age: "", height: "", weight: "", activity: null, aim: null };

export function calcResult(c: CalcAnswers): { maintain: number; goal: number } {
  const bmr = 10 * Number(c.weight) + 6.25 * Number(c.height) - 5 * Number(c.age) + SEX[c.sex ?? "skip"];
  const maintain = bmr * ACTIVITY[c.activity ?? "minimal"];
  // Never suggest less than 1,200 kcal: below that a diet needs supervision.
  const goal = Math.min(GOAL_MAX, Math.max(1200, Math.round((maintain * AIM[c.aim ?? "keep"]) / 50) * 50));
  return { maintain: Math.round(maintain / 10) * 10, goal };
}
