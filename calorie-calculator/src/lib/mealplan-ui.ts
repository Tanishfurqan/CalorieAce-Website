// Browser UI for the meal planner, shared by the weight-loss and weight-gain roadmaps and /progress/.
// Everything is saved only in this browser's localStorage by the calling page.
import {
  DIETS, STYLES, ALLERGENS, SLOT_LABEL, MEAL_BY_ID, mealNutrition, ingredientLine, buildPlan, swapMeal,
  proteinRange, suggestStyle, savedPlanStillValid, mealDisplay, sourcesUsed, JAIN_PRACTICE_NOTE,
  type Prefs, type PlanRequest, type MealPlan, type Units, type Diet, type Style, type Allergen,
} from './mealplan';
import { fmt } from './safety';

export const FDC_URL = 'https://fdc.nal.usda.gov/';
export const COFID_URL = 'https://www.gov.uk/government/publications/composition-of-foods-integrated-dataset-cofid';
export const OGL_URL = 'https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/';
export const ALLERGY_NOTE = 'Always check labels and ask about ingredients if you have a food allergy.';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

/** Starting choices. The food style is only a suggestion from the browser's language and time zone;
 *  neither is stored or sent anywhere. Older saved plans ('veg' / 'non-veg', 3–5 meals) carry over. */
export function startingPrefs(saved?: any, oldTarget?: any): { prefs: Prefs; suggested: boolean } {
  if (saved && DIETS.some((d) => d.id === saved.diet) && STYLES.some((s) => s.id === saved.style)) {
    return { prefs: { diet: saved.diet, style: saved.style, avoid: (saved.avoid || []).filter((a: string) => ALLERGENS.some((x) => x.id === a)), meals: [3, 4, 5].includes(saved.meals) ? saved.meals : 3 }, suggested: false };
  }
  let tz = '';
  try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch { /* ignore */ }
  const style = suggestStyle(typeof navigator !== 'undefined' ? navigator.language : '', tz);
  const oldDiet = oldTarget?.diet;
  const diet: Diet = oldDiet === 'non-veg' ? 'non-veg' : 'vegetarian';
  const meals = [3, 4, 5].includes(Number(oldTarget?.meals)) ? Number(oldTarget.meals) as 3 | 4 | 5 : 3;
  return { prefs: { diet, style, avoid: [], meals }, suggested: true };
}

const PILL = 'flex items-center justify-center text-center min-h-[44px] px-3 py-2 rounded-lg font-semibold text-sm bg-forest-light text-charcoal transition-colors cursor-pointer peer-checked:bg-forest peer-checked:text-cream peer-focus-visible:ring-2 peer-focus-visible:ring-forest peer-focus-visible:ring-offset-2 motion-reduce:transition-none';

function radioGroup(name: string, legend: string, options: { id: string; label: string }[], value: string, cols: string, hint = '') {
  return `<fieldset class="mt-4"><legend class="block text-sm font-medium text-charcoal/80">${esc(legend)}</legend>
    ${hint ? `<p class="mt-0.5 font-body text-xs text-charcoal/60" id="${name}-hint">${hint}</p>` : ''}
    <div class="mt-1.5 grid ${cols} gap-2">${options.map((o) => `<label class="block">
      <input type="radio" class="sr-only peer" name="${name}" value="${o.id}" ${o.id === value ? 'checked' : ''} ${hint ? `aria-describedby="${name}-hint"` : ''} />
      <span class="${PILL}">${esc(o.label)}</span></label>`).join('')}</div></fieldset>`;
}

/** Renders the four meal choices into `root`. Returns a getter for the current choices. */
export function mountChoices(root: HTMLElement, prefs: Prefs, opts: { name: string; suggested?: boolean; onChange?: (p: Prefs) => void }) {
  const n = opts.name;
  const dietNote = (d: string) => DIETS.find((x) => x.id === d)?.note ?? '';
  root.innerHTML = `
    ${radioGroup(`${n}-diet`, 'Diet', DIETS, prefs.diet, 'grid-cols-2 sm:grid-cols-3')}
    <p class="mt-1 font-body text-xs text-charcoal/60" id="${n}-diet-note" aria-live="polite">${esc(dietNote(prefs.diet))}</p>
    ${radioGroup(`${n}-style`, 'Food style', STYLES, prefs.style, 'grid-cols-1 sm:grid-cols-2',
      opts.suggested ? 'We suggested this from your browser\'s language and time zone. Nothing about your location is saved. Change it any time.' : '')}
    <fieldset class="mt-4"><legend class="block text-sm font-medium text-charcoal/80">Foods to avoid <span class="font-normal text-charcoal/50">(choose any)</span></legend>
      <div class="mt-1.5 grid grid-cols-2 sm:grid-cols-4 gap-2">${ALLERGENS.map((a) => `<label class="block">
        <input type="checkbox" class="sr-only peer" name="${n}-avoid" value="${a.id}" ${prefs.avoid.includes(a.id) ? 'checked' : ''} />
        <span class="${PILL}">${esc(a.label)}</span></label>`).join('')}</div>
      <p class="mt-1 font-body text-xs text-charcoal/60">${esc(ALLERGY_NOTE)}</p>
    </fieldset>
    ${radioGroup(`${n}-meals`, 'Meals per day', [{ id: '3', label: '3 meals' }, { id: '4', label: '4 meals' }, { id: '5', label: '5 meals' }], String(prefs.meals), 'grid-cols-3',
      '4 meals adds a snack; 5 meals adds two.')}`;
  const get = (): Prefs => ({
    diet: (root.querySelector(`input[name="${n}-diet"]:checked`) as HTMLInputElement)?.value as Diet ?? 'vegetarian',
    style: (root.querySelector(`input[name="${n}-style"]:checked`) as HTMLInputElement)?.value as Style ?? 'mix',
    avoid: [...root.querySelectorAll(`input[name="${n}-avoid"]:checked`)].map((i) => (i as HTMLInputElement).value as Allergen),
    meals: Number((root.querySelector(`input[name="${n}-meals"]:checked`) as HTMLInputElement)?.value ?? 3) as 3 | 4 | 5,
  });
  root.onchange = () => {
    const p = get();
    const note = root.querySelector(`#${n}-diet-note`);
    if (note) note.textContent = dietNote(p.diet);
    opts.onChange?.(p);
  };
  return { get };
}

export function makeRequest(prefs: Prefs, kcal: number, minKcal: number, weightKg: number, seed: number): PlanRequest {
  const pr = proteinRange(weightKg, kcal);
  return { ...prefs, kcal, minKcal, proteinMin: pr.min, proteinMax: pr.max, seed };
}

export function proteinText(weightKg: number, kcal: number): string {
  const pr = proteinRange(weightKg, kcal);
  return `${pr.min}–${pr.max} g`;
}

export function newSeed() { return 1 + Math.floor(Math.random() * 1e9); }

/** Builds a plan, or reuses a saved one if it still passes every rule. */
export function planFor(req: PlanRequest, saved?: any): MealPlan | null {
  if (saved && savedPlanStillValid(saved, req)) return saved as MealPlan;
  return buildPlan(req);
}

function describeChoices(req: PlanRequest) {
  const parts = [DIETS.find((d) => d.id === req.diet)?.label, STYLES.find((s) => s.id === req.style)?.label, `${req.meals} meals a day`];
  if (req.avoid.length) parts.push('avoiding ' + req.avoid.map((a) => ALLERGENS.find((x) => x.id === a)?.label.toLowerCase()).join(', '));
  return parts.join(' · ');
}

/** Shows a plan with a Swap button on each meal. Swaps re-check every rule; `onChange` saves the new plan. */
export function showMealPlan(root: HTMLElement, opts: { plan: MealPlan | null; req: PlanRequest; units: Units; onChange?: (plan: MealPlan) => void }) {
  let plan = opts.plan;
  const req = opts.req;
  const turns: number[] = [];
  const draw = (focusIndex = -1, message = '') => {
    if (!plan) {
      root.innerHTML = `<div class="p-4 rounded-lg bg-cream border border-forest-light" role="status">
        <p class="font-semibold text-charcoal">We couldn't build a safe meal plan for these choices</p>
        <p class="mt-1 text-charcoal/80">With ${esc(describeChoices(req))}, none of our meals add up to within 5% of ${fmt(req.kcal)} calories and ${req.proteinMin}–${req.proteinMax} g of protein. We never break a diet or allergy choice to make a plan fit.</p>
        <p class="mt-1 text-charcoal/80">You could try "Mix of everything", a different number of meals, or fewer foods to avoid if some are only preferences. A registered dietitian can also help you plan meals around allergies.</p></div>`;
      return;
    }
    const totals = plan.meals.reduce((t, pm) => { const n = mealNutrition(MEAL_BY_ID[pm.id], pm.amounts); return { k: t.k + n.kcal, p: t.p + n.protein }; }, { k: 0, p: 0 });
    root.innerHTML = `
      <p class="text-charcoal"><span class="font-semibold">Day total: ${fmt(Math.round(totals.k))} calories · ${Math.round(totals.p)} g protein</span>
        <span class="text-charcoal/70">(target ${fmt(req.kcal)} calories, protein ${req.proteinMin}–${req.proteinMax} g)</span></p>
      <p class="mt-1 text-xs text-charcoal/60">${esc(describeChoices(req))}</p>
      <ol class="mt-3 space-y-3" aria-label="Meals for one day">${plan.meals.map((pm, i) => {
        const meal = MEAL_BY_ID[pm.id];
        const shown = mealDisplay(meal, req);
        const n = mealNutrition(meal, pm.amounts);
        const items = (meal.items as [string, number][]).map(([k], j) => `<li>${esc(ingredientLine(k, pm.amounts[j], opts.units))}</li>`).join('');
        return `<li class="p-3 rounded-lg bg-cream/60 border border-forest-light" data-meal-index="${i}">
          <div class="flex items-start justify-between gap-3">
            <div><h5 class="font-heading font-semibold text-charcoal">${SLOT_LABEL[pm.slot]}</h5>
              <p class="text-charcoal">${esc(shown.name)}</p>
              <p class="text-xs text-charcoal/60">${fmt(Math.round(n.kcal))} calories · ${Math.round(n.protein)} g protein</p></div>
            <button type="button" class="mp-swap touch-manipulation shrink-0 min-h-[44px] px-4 rounded-lg bg-forest-light text-forest-dark font-semibold text-sm hover:bg-forest hover:text-cream focus-visible:outline-2 focus-visible:outline-forest motion-reduce:transition-none transition-colors" data-index="${i}" aria-label="Swap ${SLOT_LABEL[pm.slot].toLowerCase()}: ${esc(shown.name)}">Swap</button>
          </div>
          <ul class="mt-2 list-disc pl-5 text-charcoal/75 space-y-0.5">${items}</ul>
          ${shown.notes.length ? `<ul class="mp-notes mt-2 space-y-0.5 text-xs text-charcoal/80" aria-label="Notes">${shown.notes.map((t) => `<li>Note: ${esc(t)}</li>`).join('')}</ul>` : ''}
          <p class="mp-swap-msg mt-1 text-xs text-charcoal/80" aria-live="polite">${i === focusIndex ? esc(message) : ''}</p>
        </li>`;
      }).join('')}</ol>
      <p class="mt-3 p-3 rounded-lg bg-white border border-amber-600/40 text-sm font-semibold text-charcoal" role="note">${esc(ALLERGY_NOTE)}</p>
      <p class="mt-2 text-xs text-charcoal/60">Salt, herbs and spices are not listed or counted. Some spice mixes contain gluten, nuts or other allergens, so check them too. Packaged breads, tofu, milks and sauces vary by brand; when we weren't sure an ingredient was free of an allergen, we treated it as containing it.</p>
      ${req.diet === 'jain' ? `<p class="mt-2 text-xs text-charcoal/80">${esc(JAIN_PRACTICE_NOTE)}</p>` : ''}
      <p class="mt-1 text-xs text-charcoal/60">Nutrition values come from <a href="${FDC_URL}" target="_blank" rel="noopener noreferrer" class="underline hover:text-forest">USDA FoodData Central</a> (public domain)${sourcesUsed(plan.meals.map((pm) => MEAL_BY_ID[pm.id])).has('CoFID 2021') ? `. Paneer values come from <a href="${COFID_URL}" target="_blank" rel="noopener noreferrer" class="underline hover:text-forest">McCance and Widdowson's Composition of Foods Integrated Dataset 2021</a> (Public Health England), which contains public sector information licensed under the <a href="${OGL_URL}" target="_blank" rel="noopener noreferrer" class="underline hover:text-forest">Open Government Licence v3.0</a>` : ''}. Meat and fish weights are cooked weights. All numbers are estimates.</p>`;
    root.querySelectorAll<HTMLButtonElement>('.mp-swap').forEach((b) => b.addEventListener('click', () => swap(Number(b.dataset.index))));
    if (focusIndex >= 0) root.querySelector<HTMLButtonElement>(`.mp-swap[data-index="${focusIndex}"]`)?.focus({ preventScroll: true });
  };
  const swap = (i: number) => {
    if (!plan) return;
    const turn = turns[i] ?? 0;
    turns[i] = turn + 1;
    const next = swapMeal(plan, req, i, turn);
    if (!next) { draw(i, 'No other meal fits all your choices for this slot, so we kept this one.'); return; }
    plan = next;
    opts.onChange?.(plan);
    draw(i, `Swapped to ${mealDisplay(MEAL_BY_ID[plan.meals[i].id], req).name}. Portions in the other meals may have changed slightly to keep the day on target.`);
  };
  draw();
}
