// Types for the meal-plan data generated from USDA FoodData Central and CoFID (see data/meal-plan-data.ts).

/** Household unit for a food.
 *  ['cup', gramsPerCup] solids, ['cupl', gramsPerCup] liquids, ['tbsp', g], ['tsp', g],
 *  ['piece', gramsEach, singular, plural, step?], ['g', stepGrams] (amount is in grams). */
export type FoodUnit =
  | ['cup' | 'cupl' | 'tbsp' | 'tsp', number]
  | ['piece', number, string, string]
  | ['piece', number, string, string, number]
  | ['g', number];

/** [condition, text]. Conditions are checked against the visitor's choices in lib/mealplan.ts (noteApplies). */
export type Note = [string, string] | string[];

export interface FoodData {
  name: string;
  /** 'USDA FoodData Central' or 'CoFID 2021'. */
  source: string;
  /** FDC ID or CoFID food code. */
  sourceId: string;
  fdcId?: number;
  dataset: string;
  desc: string;
  /** Per 100 g. */
  kcal: number;
  protein: number;
  fat: number;
  carbs: number;
  unit: FoodUnit | (string | number)[];
  tags: string[];
  /** Shown on every meal that uses this food, when the condition holds. */
  notes?: Note[];
}

export interface MealData {
  id: string;
  name: string;
  /** B breakfast, L lunch, D dinner, S snack */
  types: string[];
  styles: string[];
  /** [foodKey, amount in the food's unit] */
  items: [string, number][] | (string | number)[][];
  /** Shown under the meal name when the condition holds. */
  notes?: Note[];
  /** Name used instead when the condition holds, e.g. miso soup made without fish stock. */
  alt?: Note[];
}
