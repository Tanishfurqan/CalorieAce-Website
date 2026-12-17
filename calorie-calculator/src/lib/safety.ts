// Shared safety rules for every CalorieAce calculator, roadmap and saved plan.
// Keep the numbers here so they can't drift apart between pages.

/** Calculators are for adults only. */
export const MIN_AGE = 18;
export const MAX_AGE = 120;

/** Lowest daily weight-loss target we will ever show (kcal/day), by sex.
 *  Matches the low end of the 2013 AHA/ACC/TOS guideline ranges. */
export const CALORIE_FLOOR = { male: 1500, female: 1200 } as const;

/** BMI below this is underweight (CDC); no weight-loss plans below it. */
export const MIN_HEALTHY_BMI = 18.5;

/** If the minimum leaves less than this much loss a week, we give no deficit. */
export const MIN_RATE_KG_PER_WEEK = 0.1;

/** Rough energy content of 1 kg of body weight, used for pace estimates. */
export const KCAL_PER_KG = 7700;

/** Macro split used everywhere: 25% protein, 45% carbs, 30% fat.
 *  All three sit inside the adult Acceptable Macronutrient Distribution Ranges. */
export const MACRO_SPLIT = { protein: 0.25, carbs: 0.45, fat: 0.3 } as const;

export type Sex = 'male' | 'female';

export function calorieFloor(sex: string): number {
  return sex === 'male' ? CALORIE_FLOOR.male : CALORIE_FLOOR.female;
}

export function sexWord(sex: string): string {
  return sex === 'male' ? 'men' : 'women';
}

export function bmi(weightKg: number, heightCm: number): number {
  const m = heightCm / 100;
  return weightKg / (m * m);
}

/** Lowest weight (kg) that keeps BMI at or above 18.5 for this height. */
export function minHealthyWeightKg(heightCm: number): number {
  const m = heightCm / 100;
  return MIN_HEALTHY_BMI * m * m;
}

export function macroGrams(calories: number) {
  return {
    proteinG: Math.round((calories * MACRO_SPLIT.protein) / 4),
    carbsG: Math.round((calories * MACRO_SPLIT.carbs) / 4),
    fatG: Math.round((calories * MACRO_SPLIT.fat) / 9),
  };
}

export type InputCheck =
  | { ok: true }
  | { ok: false; reason: 'under-18' | 'invalid' };

/** Validate the shared calculator inputs. Under-18s get no targets at all. */
export function checkInputs(age: number, weightKg: number, heightCm: number): InputCheck {
  if (!Number.isFinite(age) || age <= 0 || age > MAX_AGE) return { ok: false, reason: 'invalid' };
  if (!Number.isFinite(weightKg) || weightKg < 20 || weightKg > 400) return { ok: false, reason: 'invalid' };
  if (!Number.isFinite(heightCm) || heightCm < 100 || heightCm > 250) return { ok: false, reason: 'invalid' };
  if (age < MIN_AGE) return { ok: false, reason: 'under-18' };
  return { ok: true };
}

export type LossPlan =
  | { kind: 'ok'; target: number; deficit: number; rateKgPerWeek: number }
  | {
      kind: 'floored';
      target: number;
      deficit: number;
      rateKgPerWeek: number;
      requestedTarget: number;
      floor: number;
    }
  | { kind: 'no-deficit'; target: number; floor: number; reason: 'at-floor' | 'too-small'; maxRateKgPerWeek?: number };

/** Apply the calorie floor to a requested daily deficit. */
export function planLoss(maintenance: number, requestedDeficit: number, sex: string): LossPlan {
  const floor = calorieFloor(sex);
  if (maintenance <= floor) return { kind: 'no-deficit', target: maintenance, floor, reason: 'at-floor' };
  const requestedTarget = maintenance - requestedDeficit;
  if (requestedTarget >= floor) {
    return { kind: 'ok', target: requestedTarget, deficit: requestedDeficit, rateKgPerWeek: rateFromDeficit(requestedDeficit) };
  }
  const deficit = maintenance - floor;
  const maxRate = rateFromDeficit(deficit);
  // A pace this slow isn't a useful plan: treat it like maintenance at the minimum.
  if (maxRate < MIN_RATE_KG_PER_WEEK) {
    return { kind: 'no-deficit', target: maintenance, floor, reason: 'too-small', maxRateKgPerWeek: maxRate };
  }
  return { kind: 'floored', target: floor, deficit, rateKgPerWeek: rateFromDeficit(deficit), requestedTarget, floor };
}

/** 1200 -> "1,200" */
export function fmt(n: number): string {
  return Math.round(n).toLocaleString('en-US');
}

export function rateFromDeficit(dailyDeficit: number): number {
  return (dailyDeficit * 7) / KCAL_PER_KG;
}

/** "about 0.4 kg (0.9 lb)" */
export function formatRate(kgPerWeek: number): string {
  const kg = Math.round(kgPerWeek * 100) / 100;
  const lb = Math.round(kgPerWeek * 2.20462 * 10) / 10;
  return `about ${kg} kg (${lb} lb)`;
}

export const MESSAGES = {
  under18:
    "CalorieAce's calculators are designed for adults 18 and over, so we can't give you a calorie target. Teens are still growing, and their needs vary a lot from person to person. If you have questions about eating or weight, a doctor, school nurse or registered dietitian can help.",
  invalid: 'Please check your age, weight and height. Those numbers look outside the range this calculator can work with.',
  underweight: (bmiValue: number) =>
    `Your BMI is ${bmiValue.toFixed(1)}, which is below the healthy range of 18.5 to under 25, so we don't give weight-loss plans. If you're worried about your weight or your eating, please talk to a doctor or registered dietitian. They can help you find an approach that's right for you.`,
  goalUnderweight: (goalBmi: number, minWeightText: string) =>
    `That goal would put your BMI at ${goalBmi.toFixed(1)}, below the healthy range of 18.5 to under 25, so we can't build a plan for it. The lowest goal we can plan for at your height is about ${minWeightText}. If you're thinking about going lower, please talk to a doctor or registered dietitian first.`,
  noDeficit: (maintenance: number, floor: number, sex: string) =>
    `Your estimated maintenance level is ${fmt(maintenance)} calories a day, which is at or below the ${fmt(floor)}-calorie minimum that weight-loss guidelines use for ${sexWord(sex)}. So we're not suggesting a deficit. A doctor or registered dietitian can help you plan safely.`,
  tooSmall: (maintenance: number, floor: number, sex: string) =>
    `Your estimated maintenance level is ${fmt(maintenance)} calories a day, only just above the ${fmt(floor)}-calorie minimum that weight-loss guidelines use for ${sexWord(sex)}. Eating at that minimum would mean losing less than 0.1 kg (0.2 lb) a week, so we're not suggesting a deficit. A doctor or registered dietitian can help you plan safely.`,
  floored: (requestedTarget: number, floor: number, sex: string, rateText: string) =>
    `Your chosen speed would mean eating ${fmt(requestedTarget)} calories a day, below the ${fmt(floor)}-calorie minimum that weight-loss guidelines use for ${sexWord(sex)}. We've set your target to ${fmt(floor)} calories instead. At that level you'd lose ${rateText} a week: slower, but more realistic and safer.`,
} as const;
