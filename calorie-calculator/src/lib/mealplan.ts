// Meal-plan builder: picks complete meals that fit the visitor's diet, food style and foods to avoid,
// then adjusts portions in household steps so the day lands within 5% of the calorie target
// (never under the weight-loss minimum) and inside the protein range.
// Nutrition comes from USDA FoodData Central and, for paneer, CoFID 2021 (data/meal-plan-data.ts). Pure functions: no DOM.
import { FOODS, MEALS } from '../data/meal-plan-data';
import type { FoodData, MealData } from './mealplan-types';

export type Diet = 'vegetarian' | 'veg-egg' | 'vegan' | 'jain' | 'non-veg';
export type Style = 'indian' | 'eastasian' | 'western' | 'med' | 'latin' | 'mix';
export type Allergen = 'dairy' | 'gluten' | 'nuts' | 'peanuts' | 'soy' | 'egg' | 'fish' | 'shellfish' | 'sesame' | 'beef' | 'pork';
export type Slot = 'breakfast' | 'lunch' | 'dinner' | 'snack';
export type Units = 'metric' | 'imperial';

export const DIETS: { id: Diet; label: string; note: string }[] = [
  { id: 'vegetarian', label: 'Vegetarian', note: 'No meat, fish or eggs' },
  { id: 'veg-egg', label: 'Vegetarian + egg', note: 'No meat or fish' },
  { id: 'vegan', label: 'Vegan', note: 'No animal foods, dairy or honey' },
  { id: 'jain', label: 'Jain', note: 'Vegetarian, no eggs or honey, no onion, garlic, ginger, potatoes or other root vegetables' },
  { id: 'non-veg', label: 'Non-vegetarian', note: 'Includes meat and fish' },
];

export const STYLES: { id: Style; label: string }[] = [
  { id: 'indian', label: 'Indian' },
  { id: 'eastasian', label: 'East and Southeast Asian' },
  { id: 'western', label: 'Western' },
  { id: 'med', label: 'Middle Eastern and Mediterranean' },
  { id: 'latin', label: 'Latin American' },
  { id: 'mix', label: 'Mix of everything' },
];

export const ALLERGENS: { id: Allergen; label: string }[] = [
  { id: 'dairy', label: 'Dairy' },
  { id: 'gluten', label: 'Gluten' },
  { id: 'nuts', label: 'Tree nuts' },
  { id: 'peanuts', label: 'Peanuts' },
  { id: 'soy', label: 'Soy' },
  { id: 'egg', label: 'Egg' },
  { id: 'fish', label: 'Fish' },
  { id: 'shellfish', label: 'Shellfish' },
  { id: 'sesame', label: 'Sesame' },
  { id: 'beef', label: 'Beef' },
  { id: 'pork', label: 'Pork' },
];

/** Food tags that each diet rules out. */
export const DIET_BLOCK: Record<Diet, string[]> = {
  'vegan': ['meat', 'fish', 'shellfish', 'egg', 'dairy', 'honey'],
  'vegetarian': ['meat', 'fish', 'shellfish', 'egg'],
  'veg-egg': ['meat', 'fish', 'shellfish'],
  'jain': ['meat', 'fish', 'shellfish', 'egg', 'honey', 'jainx'],
  'non-veg': [],
};

export const SLOTS: Record<3 | 4 | 5, Slot[]> = {
  3: ['breakfast', 'lunch', 'dinner'],
  4: ['breakfast', 'lunch', 'snack', 'dinner'],
  5: ['breakfast', 'snack', 'lunch', 'snack', 'dinner'],
};
/** Share of the day's calories for each slot. */
export const SHARES: Record<3 | 4 | 5, number[]> = {
  3: [0.25, 0.35, 0.40],
  4: [0.25, 0.30, 0.15, 0.30],
  5: [0.22, 0.10, 0.29, 0.10, 0.29],
};
const SLOT_TYPE: Record<Slot, string> = { breakfast: 'B', lunch: 'L', dinner: 'D', snack: 'S' };
export const SLOT_LABEL: Record<Slot, string> = { breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner', snack: 'Snack' };

export const CALORIE_TOLERANCE = 0.05;
export const PROTEIN_G_PER_KG = { min: 1.2, max: 1.6 };
export const PROTEIN_MAX_SHARE = 0.35;

export interface Prefs { diet: Diet; style: Style; avoid: Allergen[]; meals: 3 | 4 | 5 }
export interface PlanRequest extends Prefs {
  kcal: number;
  /** Lowest allowed total, e.g. the 1,200 / 1,500 weight-loss minimum. */
  minKcal: number;
  proteinMin: number;
  proteinMax: number;
  seed?: number;
}
export interface PlanMeal { slot: Slot; id: string; amounts: number[] }
export interface MealPlan { v: 2; meals: PlanMeal[]; kcal: number; protein: number }

const foodsTyped = FOODS as Record<string, FoodData>;
const mealsTyped = MEALS as MealData[];
export const MEAL_BY_ID: Record<string, MealData> = Object.fromEntries(mealsTyped.map((m) => [m.id, m]));

// ---------- tags ----------
const mealTagCache: Record<string, Set<string>> = {};
export function mealTags(meal: MealData): Set<string> {
  if (!mealTagCache[meal.id]) {
    const s = new Set<string>();
    for (const [k] of meal.items as [string, number][]) foodsTyped[k].tags.forEach((t) => s.add(t));
    mealTagCache[meal.id] = s;
  }
  return mealTagCache[meal.id];
}

export function mealAllowed(meal: MealData, diet: Diet, avoid: Allergen[]): boolean {
  const tags = mealTags(meal);
  return !DIET_BLOCK[diet].some((t) => tags.has(t)) && !avoid.some((a) => tags.has(a));
}

/** Beef and pork are never part of the Indian style. */
const STYLE_NEVER: Partial<Record<Style, string[]>> = { indian: ['beef', 'pork'] };

export function candidates(slot: Slot, prefs: Prefs): MealData[] {
  const type = SLOT_TYPE[slot];
  const never = STYLE_NEVER[prefs.style] ?? [];
  return mealsTyped.filter((m) => m.types.includes(type)
    && (prefs.style === 'mix' || m.styles.includes(prefs.style))
    && !never.some((t) => mealTags(m).has(t))
    && mealAllowed(m, prefs.diet, prefs.avoid));
}

// ---------- notes that depend on the visitor's choices ----------
const MEAT_FREE: Diet[] = ['vegetarian', 'veg-egg', 'vegan', 'jain'];
const LACTO_VEG: Diet[] = ['vegetarian', 'veg-egg', 'jain'];
export function noteApplies(cond: string, prefs: Pick<Prefs, 'diet' | 'avoid'>): boolean {
  const meatFree = MEAT_FREE.includes(prefs.diet);
  const av = (a: Allergen) => prefs.avoid.includes(a);
  switch (cond) {
    case 'all': return true;
    case 'meatfree': return meatFree;
    case 'nofish': return meatFree || av('fish');
    case 'noseafood': return meatFree || av('fish') || av('shellfish');
    case 'nomeatstock': return meatFree || av('pork') || av('beef');
    case 'noegg': return ['vegetarian', 'vegan', 'jain'].includes(prefs.diet) || av('egg');
    case 'nodairy': return prefs.diet === 'vegan' || av('dairy');
    case 'vegcheese': return LACTO_VEG.includes(prefs.diet);
    case 'gelatin': return LACTO_VEG.includes(prefs.diet) || av('pork') || av('beef');
    case 'jain': return prefs.diet === 'jain';
    case 'gluten': return av('gluten');
  }
  return false;
}
/** The meal's name and notes for these choices (e.g. "miso soup made without fish stock (dashi)"). */
export function mealDisplay(meal: MealData, prefs: Pick<Prefs, 'diet' | 'avoid'>): { name: string; notes: string[] } {
  const alt = (meal.alt ?? []).find(([c]) => noteApplies(c, prefs));
  const notes: string[] = [];
  const add = (n: string[]) => { if (noteApplies(n[0], prefs) && !notes.includes(n[1])) notes.push(n[1]); };
  (meal.notes ?? []).forEach(add);
  for (const [k] of meal.items as [string, number][]) (foodsTyped[k].notes ?? []).forEach(add);
  return { name: alt ? alt[1] : meal.name, notes };
}
export const JAIN_PRACTICE_NOTE = 'Jain practice varies. Some people also avoid other foods, such as certain vegetables or fermented foods, so adjust the plan to your own practice.';
/** Sources used by these meals, for the citation under a plan. */
export function sourcesUsed(meals: MealData[]): Set<string> {
  const s = new Set<string>();
  for (const m of meals) for (const [k] of m.items as [string, number][]) s.add(foodsTyped[k].source);
  return s;
}

// ---------- protein ----------
/** 1.2–1.6 g per kg, but never more than 35% of calories. If even 1.2 g/kg would pass 35%,
 *  the range becomes 30–35% of calories. */
export function proteinRange(weightKg: number, kcal: number): { min: number; max: number; capped: boolean } {
  const cap = Math.floor((PROTEIN_MAX_SHARE * kcal) / 4);
  const max = Math.min(Math.round(PROTEIN_G_PER_KG.max * weightKg), cap);
  let min = Math.round(PROTEIN_G_PER_KG.min * weightKg);
  let capped = max < Math.round(PROTEIN_G_PER_KG.max * weightKg);
  if (min > max - 5) { min = Math.min(min, Math.round((0.30 * kcal) / 4)); capped = true; }
  return { min, max, capped };
}

export function calorieBand(kcal: number, minKcal: number) {
  return { lo: Math.max(minKcal, kcal * (1 - CALORIE_TOLERANCE)), hi: kcal * (1 + CALORIE_TOLERANCE) };
}

// ---------- units ----------
export function unitStep(food: FoodData): number {
  const u = food.unit as any[];
  switch (u[0]) {
    case 'cup': case 'cupl': return 0.25;
    case 'tbsp': return 0.5;
    case 'tsp': return 1;
    case 'piece': return u[4] ?? 1;
    case 'g': return u[1];
  }
  return 1;
}
export function gramsOf(food: FoodData, amount: number): number {
  const u = food.unit as any[];
  return u[0] === 'g' ? amount : amount * u[1];
}

export function itemNutrition(foodKey: string, amount: number) {
  const f = foodsTyped[foodKey];
  const g = gramsOf(f, amount);
  return { grams: g, kcal: (g * f.kcal) / 100, protein: (g * f.protein) / 100, fat: (g * f.fat) / 100, carbs: (g * f.carbs) / 100 };
}

export function mealNutrition(meal: MealData, amounts: number[]) {
  let kcal = 0, protein = 0, fat = 0, carbs = 0;
  (meal.items as [string, number][]).forEach(([k], i) => {
    const n = itemNutrition(k, amounts[i]);
    kcal += n.kcal; protein += n.protein; fat += n.fat; carbs += n.carbs;
  });
  return { kcal, protein, fat, carbs };
}

export function planTotals(meals: PlanMeal[]) {
  let kcal = 0, protein = 0;
  for (const pm of meals) {
    const n = mealNutrition(MEAL_BY_ID[pm.id], pm.amounts);
    kcal += n.kcal; protein += n.protein;
  }
  return { kcal, protein };
}

// ---------- random ----------
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function shuffle<T>(arr: T[], rand: () => number): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

// ---------- portion fitting ----------
const MIN_SCALE = 0.5, MAX_SCALE = 2.5;
/** Most a single meal should hold of a food, in the food's own unit (pieces, cups, tsp, tbsp or grams). */
export const MAX_AMOUNT: Record<string, number> = {
  banana: 2, apple: 2, orange: 2, egg: 4, tortilla: 6, roti: 4, wwbread: 4, pita: 2, dosa: 3, idli: 6, dates: 4, ricecake: 4,
  oil: 3, olive: 3, ghee: 2, pb: 2, tahini: 2, honey: 2, soysauce: 3, hummus: 4, coconutmilk: 4, olives: 10, salsa: 4, raisins: 2, miso: 2, limejuice: 3, lemonjuice: 3,
  almonds: 40, walnuts: 40, cashews: 40, peanuts: 40, pumpkinseed: 30, sunseed: 30, chia: 20,
  feta: 60, mozzarella: 60, cheddar: 60, quesofresco: 60, paneer: 200,
  chicken: 250, chickthigh: 250, beef: 225, pork: 250, lamb: 200, turkey: 225, salmon: 225, tuna: 200, whitefish: 250, shrimp: 250, tofu: 250, tempeh: 200,
  rice: 3, brownrice: 3, quinoa: 3, couscous: 3, bulgur: 3, wwpasta: 3, ricenoodle: 3, soba: 3, semolina: 0.75, besan: 1, oats: 1.25,
  milk: 2, soymilk: 2, greekyog: 2, yogurt: 1.5, cottage: 1.5, garlic: 3, onion: 0.5,
};

interface Var { meal: number; item: number; food: FoodData; step: number; lo: number; hi: number; dk: number; dp: number }

function roundTo(x: number, step: number) { return Math.round(x / step) * step; }

/** Portion limits for one ingredient. Protein-rich foods may shrink further and starchy or fatty foods may grow
 *  further, so plans can reach low protein shares (e.g. a lean person gaining weight on 1.2–1.6 g/kg). */
export function portionBounds(key: string, food: FoodData, base: number) {
  const step = unitStep(food);
  const share = food.kcal > 0 ? (food.protein * 4) / food.kcal : 0;
  const minScale = share > 0.25 ? 0.34 : MIN_SCALE;
  const maxScale = share < 0.15 ? 3.5 : MAX_SCALE;
  const lo = Math.max(step, roundTo(base * minScale, step));
  const hi = Math.max(lo, Math.min(roundTo(base * maxScale, step), MAX_AMOUNT[key] ?? Infinity));
  return { step, lo, hi };
}

function initialAmounts(meal: MealData, scale: number): number[] {
  return (meal.items as [string, number][]).map(([k, base]) => {
    const f = foodsTyped[k];
    const { step, lo, hi } = portionBounds(k, f, base);
    return Math.min(hi, Math.max(lo, roundTo(base * scale, step)));
  });
}

/** Local search over ±1 household step on each ingredient. Returns true if the day fits. */
function fit(meals: PlanMeal[], req: PlanRequest): boolean {
  const { lo, hi } = calorieBand(req.kcal, req.minKcal);
  const shares = SHARES[req.meals];
  const slotK = shares.map((s) => s * req.kcal);
  const vars: Var[] = [];
  const mealK: number[] = [];
  let K = 0, P = 0;
  meals.forEach((pm, mi) => {
    const meal = MEAL_BY_ID[pm.id];
    let mk = 0;
    (meal.items as [string, number][]).forEach(([k, base], ii) => {
      const f = foodsTyped[k];
      const b = portionBounds(k, f, base);
      const n = itemNutrition(k, pm.amounts[ii]);
      mk += n.kcal; P += n.protein;
      const g1 = gramsOf(f, b.step);
      vars.push({ meal: mi, item: ii, food: f, step: b.step, lo: b.lo, hi: b.hi, dk: (g1 * f.kcal) / 100, dp: (g1 * f.protein) / 100 });
    });
    mealK.push(mk); K += mk;
  });
  // Aim a little inside the limits so the plan is comfortably within range.
  const pLo = req.proteinMin + 1, pHi = req.proteinMax - 1;
  const kLo = lo + 0.2 * (req.kcal * CALORIE_TOLERANCE), kHi = hi - 0.2 * (req.kcal * CALORIE_TOLERANCE);
  const score = (k: number, p: number, mk: number[]) => {
    let s = 0;
    s += 10 * (Math.max(0, kLo - k) + Math.max(0, k - kHi));
    s += 40 * (Math.max(0, pLo - p) + Math.max(0, p - pHi));
    s += 0.02 * Math.abs(k - req.kcal);
    for (let i = 0; i < mk.length; i++) s += 0.5 * Math.max(0, Math.abs(mk[i] - slotK[i]) - 0.35 * slotK[i]);
    return s;
  };
  let cur = score(K, P, mealK);
  for (let iter = 0; iter < 400; iter++) {
    let best = cur, bestV = -1, bestDir = 0;
    for (let vi = 0; vi < vars.length; vi++) {
      const v = vars[vi];
      const a = meals[v.meal].amounts[v.item];
      for (const dir of [1, -1]) {
        const na = a + dir * v.step;
        if (na < v.lo - 1e-9 || na > v.hi + 1e-9) continue;
        mealK[v.meal] += dir * v.dk;
        const s = score(K + dir * v.dk, P + dir * v.dp, mealK);
        mealK[v.meal] -= dir * v.dk;
        if (s < best - 1e-9) { best = s; bestV = vi; bestDir = dir; }
      }
    }
    if (bestV < 0) break;
    const v = vars[bestV];
    meals[v.meal].amounts[v.item] = Math.round((meals[v.meal].amounts[v.item] + bestDir * v.step) * 1000) / 1000;
    K += bestDir * v.dk; P += bestDir * v.dp; mealK[v.meal] += bestDir * v.dk;
    cur = best;
  }
  return checkPlan(meals, req).ok;
}

/** Strict check used by the builder and the tests. */
export function checkPlan(meals: PlanMeal[], req: PlanRequest): { ok: boolean; kcal: number; protein: number; problems: string[] } {
  const problems: string[] = [];
  const { kcal, protein } = planTotals(meals);
  const { lo, hi } = calorieBand(req.kcal, req.minKcal);
  if (kcal < lo - 1e-6) problems.push(`calories ${kcal.toFixed(0)} below ${lo.toFixed(0)}`);
  if (kcal > hi + 1e-6) problems.push(`calories ${kcal.toFixed(0)} above ${hi.toFixed(0)}`);
  if (protein < req.proteinMin - 1e-6) problems.push(`protein ${protein.toFixed(1)} below ${req.proteinMin}`);
  if (protein > req.proteinMax + 1e-6) problems.push(`protein ${protein.toFixed(1)} above ${req.proteinMax}`);
  const slots = SLOTS[req.meals];
  if (meals.length !== slots.length) problems.push('wrong number of meals');
  meals.forEach((pm, i) => {
    const m = MEAL_BY_ID[pm.id];
    if (!m) { problems.push(`unknown meal ${pm.id}`); return; }
    if (pm.slot !== slots[i] || !m.types.includes(SLOT_TYPE[pm.slot])) problems.push(`${m.id} is not a ${pm.slot}`);
    if (req.style !== 'mix' && !m.styles.includes(req.style)) problems.push(`${m.id} is not ${req.style}`);
    if (!mealAllowed(m, req.diet, req.avoid)) problems.push(`${m.id} breaks diet or foods to avoid`);
  });
  return { ok: problems.length === 0, kcal, protein, problems };
}

function animal(m: MealData) { const t = mealTags(m); return t.has('meat') || t.has('fish') || t.has('shellfish'); }

/** Build a day of meals. Returns null when no safe plan fits the choices. */
export function buildPlan(req: PlanRequest): MealPlan | null {
  const slots = SLOTS[req.meals];
  const pools = slots.map((s) => candidates(s, req));
  if (pools.some((p) => p.length === 0)) return null;
  const rand = rng(req.seed ?? 1);
  const needShare = (((req.proteinMin + req.proteinMax) / 2) * 4) / req.kcal;
  const proteinShare = (m: MealData) => {
    const base = (m.items as [string, number][]).map(([, a]) => a);
    const n = mealNutrition(m, base);
    return (n.protein * 4) / n.kcal;
  };
  // Up to 200 tries; almost every day is found in the first few, tight ones (e.g. vegan at 1,200 kcal) need more.
  for (let attempt = 0; attempt < 200; attempt++) {
    const used = new Set<string>();
    const chosen: MealData[] = [];
    for (let si = 0; si < slots.length; si++) {
      let pool = pools[si].filter((m) => !used.has(m.id));
      if (!pool.length) pool = pools[si];
      if (attempt < 20 && req.diet === 'non-veg' && (slots[si] === 'lunch' || slots[si] === 'dinner') && rand() < 0.75) {
        const a = pool.filter(animal);
        if (a.length) pool = a;
      }
      if (attempt >= 20) {
        // Later attempts lean towards meals whose protein share is close to what the day needs.
        const sorted = [...pool].sort((x, y) => Math.abs(proteinShare(x) - needShare) - Math.abs(proteinShare(y) - needShare));
        pool = sorted.slice(0, Math.max(3, Math.ceil(sorted.length / 3)));
      }
      const pick = pool[Math.floor(rand() * pool.length)];
      used.add(pick.id);
      chosen.push(pick);
    }
    const meals: PlanMeal[] = chosen.map((m, i) => {
      const baseK = mealNutrition(m, (m.items as [string, number][]).map(([, a]) => a)).kcal;
      return { slot: slots[i], id: m.id, amounts: initialAmounts(m, (SHARES[req.meals][i] * req.kcal) / baseK) };
    });
    if (fit(meals, req)) {
      const t = planTotals(meals);
      return { v: 2, meals, kcal: t.kcal, protein: t.protein };
    }
  }
  return null;
}

/** Swap one meal for another of the same type that still fits. Tries options in a shuffled order
 *  starting after `turn`; returns null when no other meal fits. */
export function swapMeal(plan: MealPlan, req: PlanRequest, index: number, turn = 0): MealPlan | null {
  const slot = plan.meals[index].slot;
  const others = new Set(plan.meals.map((m) => m.id));
  const pool = shuffle(candidates(slot, req).filter((m) => !others.has(m.id)), rng((req.seed ?? 1) * 31 + index * 7 + turn));
  for (const m of pool) {
    const meals: PlanMeal[] = plan.meals.map((pm) => ({ ...pm, amounts: [...pm.amounts] }));
    const baseK = mealNutrition(m, (m.items as [string, number][]).map(([, a]) => a)).kcal;
    meals[index] = { slot, id: m.id, amounts: initialAmounts(m, (SHARES[req.meals][index] * req.kcal) / baseK) };
    if (fit(meals, req)) {
      const t = planTotals(meals);
      return { v: 2, meals, kcal: t.kcal, protein: t.protein };
    }
  }
  return null;
}

/** Re-check a saved plan against current data and rules (meals may have changed in a later version). */
export function savedPlanStillValid(plan: any, req: PlanRequest): boolean {
  if (!plan || plan.v !== 2 || !Array.isArray(plan.meals)) return false;
  for (const pm of plan.meals) {
    const m = MEAL_BY_ID[pm.id];
    if (!m || !Array.isArray(pm.amounts) || pm.amounts.length !== m.items.length) return false;
  }
  return checkPlan(plan.meals, req).ok;
}

// ---------- display ----------
const FR: Record<number, string> = { 0: '', 0.125: '⅛', 0.25: '¼', 0.375: '⅜', 0.5: '½', 0.625: '⅝', 0.75: '¾', 0.875: '⅞' };
export function fraction(n: number): string {
  let w = Math.floor(n + 1e-9);
  let r = Math.round((n - w) * 8) / 8;
  if (r >= 1) { w += 1; r = 0; }
  const s = (w ? String(w) : '') + (FR[r] ?? '');
  return s || '0';
}
function ozText(g: number) { return fraction(Math.round((g / 28.3495) * 4) / 4); }
/** Cups as a cook would say them: "2 tbsp", "¼ cup + 2 tbsp", "1½ cups". 1 cup = 16 tbsp. */
export function cupText(cups: number): string {
  const tbspTotal = Math.round(cups * 16);
  const quarters = Math.floor(tbspTotal / 4);
  const tbsp = tbspTotal - quarters * 4;
  const parts: string[] = [];
  if (quarters) parts.push(`${fraction(quarters / 4)} ${quarters > 4 ? 'cups' : 'cup'}`);
  if (tbsp || !quarters) parts.push(`${tbsp} tbsp`);
  return parts.join(' + ');
}

/** e.g. "¾ cup (119 g)" or "119 g (¾ cup)", "2 large eggs (100 g)", "4 oz (113 g)". */
export function amountText(foodKey: string, amount: number, units: Units): string {
  const f = foodsTyped[foodKey];
  const u = f.unit as any[];
  const g = Math.round(gramsOf(f, amount));
  switch (u[0]) {
    case 'g': return units === 'imperial' ? `${ozText(g)} oz (${g} g)` : `${g} g`;
    case 'cup': return units === 'imperial' ? `${cupText(amount)} (${g} g)` : `${g} g (${cupText(amount)})`;
    case 'cupl': return units === 'imperial' ? `${cupText(amount)} (${g} g)` : `${Math.round(amount * 240)} ml (${g} g)`;
    case 'tbsp': return `${fraction(amount)} tbsp (${g} g)`;
    case 'tsp': return `${fraction(amount)} tsp (${g} g)`;
    case 'piece': {
      const label = `${fraction(amount)} ${amount <= 1 ? u[2] : u[3]}`;
      // "2 roti (Indian whole-wheat flatbread), 86 g" reads better than two brackets in a row.
      return label.endsWith(')') ? `${label}, ${g} g` : `${label} (${g} g)`;
    }
  }
  return `${g} g`;
}

export function foodName(foodKey: string): string { return foodsTyped[foodKey].name; }
/** Full ingredient line: counted foods name themselves ("2 large eggs (100 g)"), others get the name added. */
export function ingredientLine(foodKey: string, amount: number, units: Units): string {
  const f = foodsTyped[foodKey];
  const a = amountText(foodKey, amount, units);
  return (f.unit as any[])[0] === 'piece' ? a : `${a} ${f.name}`;
}
export function foodData(foodKey: string): FoodData { return foodsTyped[foodKey]; }

// ---------- starting style from the browser (nothing is stored or sent) ----------
const LATIN_TZ = /^America\/(Mexico_City|Cancun|Merida|Monterrey|Chihuahua|Tijuana|Hermosillo|Mazatlan|Bogota|Lima|Santiago|Caracas|La_Paz|Asuncion|Montevideo|Guayaquil|Guatemala|El_Salvador|Tegucigalpa|Managua|Costa_Rica|Panama|Havana|Santo_Domingo|Puerto_Rico|Sao_Paulo|Bahia|Fortaleza|Recife|Belem|Manaus|Cuiaba|Campo_Grande|Argentina\/.*|Buenos_Aires|Cordoba|Punta_Arenas)$/;
const INDIAN_TZ = /^Asia\/(Kolkata|Calcutta|Karachi|Dhaka|Kathmandu|Katmandu|Colombo|Thimphu)$/;
const EA_TZ = /^Asia\/(Tokyo|Seoul|Pyongyang|Shanghai|Chongqing|Harbin|Urumqi|Hong_Kong|Macau|Taipei|Singapore|Kuala_Lumpur|Kuching|Bangkok|Jakarta|Makassar|Jayapura|Pontianak|Manila|Ho_Chi_Minh|Saigon|Hanoi|Phnom_Penh|Vientiane|Yangon|Rangoon|Brunei|Ulaanbaatar|Dili)$/;
const ME_TZ = /^(Asia\/(Dubai|Riyadh|Qatar|Bahrain|Kuwait|Muscat|Baghdad|Tehran|Amman|Beirut|Damascus|Jerusalem|Tel_Aviv|Gaza|Hebron|Nicosia|Famagusta|Aden|Baku|Yerevan|Tbilisi)|Africa\/(Cairo|Tunis|Algiers|Casablanca|Tripoli)|Europe\/(Istanbul|Athens|Rome|Madrid|Lisbon|Malta|Nicosia|Monaco|Vatican|San_Marino|Zagreb|Belgrade|Sarajevo|Podgorica|Tirane|Skopje|Sofia))$/;
const WESTERN_TZ = /^(Europe\/|Australia\/|Pacific\/Auckland|America\/(New_York|Chicago|Denver|Los_Angeles|Phoenix|Anchorage|Detroit|Toronto|Vancouver|Edmonton|Winnipeg|Halifax|St_Johns|Regina|Boise|Indiana\/.*|Kentucky\/.*)|Pacific\/Honolulu)/;

export function suggestStyle(language?: string, timeZone?: string): Style {
  const lang = (language || '').toLowerCase().split('-')[0];
  const tz = timeZone || '';
  const byLang: Partial<Record<string, Style>> = {
    hi: 'indian', mr: 'indian', gu: 'indian', ta: 'indian', te: 'indian', kn: 'indian', ml: 'indian', bn: 'indian', pa: 'indian', or: 'indian', ur: 'indian', ne: 'indian', si: 'indian',
    zh: 'eastasian', ja: 'eastasian', ko: 'eastasian', th: 'eastasian', vi: 'eastasian', id: 'eastasian', ms: 'eastasian', fil: 'eastasian', tl: 'eastasian', my: 'eastasian', km: 'eastasian', lo: 'eastasian',
    ar: 'med', he: 'med', tr: 'med', fa: 'med', el: 'med', it: 'med',
  };
  let fromTz: Style | null = null;
  if (INDIAN_TZ.test(tz)) fromTz = 'indian';
  else if (EA_TZ.test(tz)) fromTz = 'eastasian';
  else if (LATIN_TZ.test(tz)) fromTz = 'latin';
  else if (ME_TZ.test(tz)) fromTz = 'med';
  else if (WESTERN_TZ.test(tz)) fromTz = 'western';
  const fromLang = byLang[lang] ?? null;
  if (fromLang && fromTz) return fromLang === fromTz ? fromLang : (fromLang === 'indian' || fromLang === 'eastasian' ? fromLang : fromTz);
  if (fromTz) return fromTz;
  if (fromLang) return fromLang;
  if ((lang === 'es' || lang === 'pt') && /^America\//.test(tz)) return 'latin';
  return 'mix';
}
