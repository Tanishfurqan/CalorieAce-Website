// Types for the meal-plan data generated from USDA FoodData Central (see data/meal-plan-data.ts).

/** Household unit for a food.
 *  ['cup', gramsPerCup] solids, ['cupl', gramsPerCup] liquids, ['tbsp', g], ['tsp', g],
 *  ['piece', gramsEach, singular, plural, step?], ['g', stepGrams] (amount is in grams). */
export type FoodUnit =
  | ['cup' | 'cupl' | 'tbsp' | 'tsp', number]
  | ['piece', number, string, string]
  | ['piece', number, string, string, number]
  | ['g', number];

export interface FoodData {
  name: string;
  fdcId: number;
  dataset: string;
  desc: string;
  /** Per 100 g. */
  kcal: number;
  protein: number;
  fat: number;
  carbs: number;
  unit: FoodUnit | (string | number)[];
  tags: string[];
}

export interface MealData {
  id: string;
  name: string;
  /** B breakfast, L lunch, D dinner, S snack */
  types: string[];
  styles: string[];
  /** [foodKey, amount in the food's unit] */
  items: [string, number][] | (string | number)[][];
}
