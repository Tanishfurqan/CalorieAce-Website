// Step-by-step flow for the weight-loss and weight-gain calculators:
// About you > Your goal > Your daily calories > Your plan. Each step replaces the last in the same card.
// Calculations and safety rules are unchanged (see lib/safety.ts); this file only orders them into steps.
import {
  checkInputs, bmi, planLoss, formatRate, MESSAGES, MIN_HEALTHY_BMI, minHealthyWeightKg, calorieFloor, sexWord,
  rateFromDeficit, fmt, KCAL_PER_KG,
} from './safety';
import { mountChoices, startingPrefs, makeRequest, planFor, showMealPlan, newSeed } from './mealplan-ui';
import { proteinRange } from './mealplan';

type StepId = 'about' | 'goal' | 'calories' | 'choices' | 'plan';
const STEP_NUM: Record<StepId, number> = { about: 1, goal: 2, calories: 3, choices: 4, plan: 4 };
const STEP_NAME: Record<StepId, string> = { about: 'About you', goal: 'Your goal', calories: 'Your daily calories', choices: 'Your plan', plan: 'Your plan' };
const STORAGE_KEY = 'weightGoalPlanner';

const reduceMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export function initCalcFlow(card: HTMLElement) {
  const goal: 'lose' | 'gain' = card.dataset.goal === 'gain' ? 'gain' : 'lose';
  const lose = goal === 'lose';
  const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

  // ---------- step chrome ----------
  const backBtn = el<HTMLButtonElement>('step-back');
  const stepCount = el('step-count');
  const stepBar = el('step-bar');
  const progress = el('step-progress');
  const live = el('step-live');
  const safetyBox = el('result-message');
  const sections = [...card.querySelectorAll<HTMLElement>('[data-step]')];
  const planSection = card.querySelector<HTMLElement>('[data-step="plan"]')!;
  const choicesCol = el('plan-choices-col');
  const resultCol = el('plan-result-col');
  const placeholder = el('plan-placeholder');
  const roadmapPanel = el('roadmap-panel');
  let current: StepId = 'about';

  const loadPlanner = () => { try { const raw = localStorage.getItem(STORAGE_KEY); return raw ? JSON.parse(raw) : null; } catch { return null; } };
  const savePlanner = (d: any) => localStorage.setItem(STORAGE_KEY, JSON.stringify(d));

  function keepCardInView() {
    // Only move the page if the top of the card is off screen (or under the sticky header).
    const header = document.querySelector('header');
    const headerBottom = header ? Math.max(0, header.getBoundingClientRect().bottom) : 0;
    const top = card.getBoundingClientRect().top;
    if (top < headerBottom || top > window.innerHeight - 120) {
      card.scrollIntoView({ block: 'start', behavior: reduceMotion() ? 'auto' : 'smooth' });
    }
  }

  function render(step: StepId, focus = true) {
    current = step;
    const visible = step === 'choices' ? 'plan' : step;
    sections.forEach((s) => { s.hidden = s.dataset.step !== visible; });
    planSection.dataset.sub = step === 'plan' ? 'plan' : 'choices';
    // Phones: choices and plan replace each other. Wide screens: choices left, plan right.
    choicesCol.classList.toggle('hidden', step === 'plan');
    choicesCol.classList.toggle('lg:block', step === 'plan');
    resultCol.classList.toggle('hidden', step === 'choices');
    resultCol.classList.toggle('lg:block', step === 'choices');
    placeholder.hidden = step === 'plan';
    roadmapPanel.hidden = step !== 'plan';
    const n = STEP_NUM[step];
    stepCount.textContent = `Step ${n} of 4`;
    stepBar.style.width = `${n * 25}%`;
    progress.setAttribute('aria-valuenow', String(n));
    progress.setAttribute('aria-valuetext', `Step ${n} of 4: ${STEP_NAME[step]}`);
    card.querySelectorAll<HTMLElement>('#step-names [data-n]').forEach((li) => {
      const on = Number(li.dataset.n) === n;
      li.classList.toggle('text-forest', on); li.classList.toggle('font-semibold', on);
      if (on) li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current');
    });
    backBtn.hidden = step === 'about';
    live.textContent = `Step ${n} of 4: ${STEP_NAME[step]}`;
    if (focus) {
      const title = step === 'plan' ? roadmapPanel.querySelector<HTMLElement>('h3') : card.querySelector<HTMLElement>(`[data-step="${visible}"] .step-title`);
      title?.focus({ preventScroll: true });
      keepCardInView();
    }
  }

  function go(step: StepId) {
    history.pushState({ calcFlow: goal, step }, '', location.href);
    render(step);
  }

  history.replaceState({ ...(history.state || {}), calcFlow: goal, step: 'about' }, '', location.href);
  window.addEventListener('popstate', (e) => {
    const s = e.state;
    if (!s || s.calcFlow !== goal) { if (current !== 'about') render('about'); return; }
    // Steps only open if what they need has been worked out (e.g. after a reload).
    let step: StepId = s.step;
    if ((step === 'goal' && !aboutState) || (step === 'calories' && !calcState) || ((step === 'choices' || step === 'plan') && !calcState)) step = 'about';
    if (step === 'plan' && !builtPlan) step = 'choices';
    render(step);
  });
  backBtn.addEventListener('click', () => history.back());
  el('plan-change-btn')?.addEventListener('click', () => history.back());

  // ---------- safety box and field errors ----------
  function showSafety(text: string) {
    safetyBox.textContent = text;
    safetyBox.hidden = false;
    safetyBox.focus({ preventScroll: true });
    keepCardInView();
  }
  function clearSafety() { safetyBox.hidden = true; safetyBox.textContent = ''; }
  function fieldError(input: HTMLInputElement | null, msg: string) {
    if (!input) return;
    const p = el(`${input.dataset.errorId || input.id + '-error'}`);
    if (p) { p.textContent = msg; p.hidden = !msg; }
    if (msg) input.setAttribute('aria-invalid', 'true'); else input.removeAttribute('aria-invalid');
  }

  // ---------- step 1: about you ----------
  let unitSystem: 'metric' | 'imperial' = 'metric';
  const metricBtn = el<HTMLButtonElement>('unit-metric-btn');
  const imperialBtn = el<HTMLButtonElement>('unit-imperial-btn');
  const weightInput = el<HTMLInputElement>('weight');
  const ageInput = el<HTMLInputElement>('age');
  const heightInput = el<HTMLInputElement>('height');
  const feetInput = el<HTMLInputElement>('height-feet');
  const inchInput = el<HTMLInputElement>('height-inches');
  const genderInput = el<HTMLInputElement>('gender');
  const targetInput = el<HTMLInputElement>('roadmap-target-weight');

  function setUnitSystem(system: 'metric' | 'imperial') {
    if (system === unitSystem) return;
    unitSystem = system;
    const on = system === 'metric' ? metricBtn : imperialBtn, off = system === 'metric' ? imperialBtn : metricBtn;
    on.classList.add('bg-forest', 'text-cream'); on.classList.remove('text-gray-soft'); on.setAttribute('aria-pressed', 'true');
    off.classList.remove('bg-forest', 'text-cream'); off.classList.add('text-gray-soft'); off.setAttribute('aria-pressed', 'false');
    el('weight-unit-label').textContent = system === 'metric' ? 'kg' : 'lb';
    el('roadmap-target-weight-unit-label').textContent = system === 'metric' ? 'kg' : 'lb';
    el('height-label').textContent = system === 'metric' ? 'Height (cm)' : 'Height';
    el('height-cm-input').classList.toggle('hidden', system !== 'metric');
    el('height-ftin-input').classList.toggle('hidden', system === 'metric');
    weightInput.value = system === 'metric' ? (lose ? '70' : '60') : (lose ? '154' : '132');
    targetInput.value = '';
    [weightInput, heightInput, feetInput, inchInput, targetInput].forEach((i) => fieldError(i, ''));
  }
  metricBtn.addEventListener('click', () => setUnitSystem('metric'));
  imperialBtn.addEventListener('click', () => setUnitSystem('imperial'));

  const genderBtns = [...card.querySelectorAll<HTMLButtonElement>('.gender-btn')];
  genderBtns.forEach((b) => b.addEventListener('click', () => {
    genderBtns.forEach((x) => { x.classList.remove('bg-forest', 'text-cream'); x.classList.add('bg-forest-light', 'text-charcoal'); x.setAttribute('aria-pressed', 'false'); });
    b.classList.add('bg-forest', 'text-cream'); b.classList.remove('bg-forest-light', 'text-charcoal'); b.setAttribute('aria-pressed', 'true');
    genderInput.value = b.dataset.value || 'male';
  }));

  let aboutState: null | { gender: string; age: number; activity: number; weightKg: number; heightCm: number; maintenance: number; unitSystem: 'metric' | 'imperial' } = null;

  function readAbout(): typeof aboutState {
    const age = Number(ageInput.value);
    const rawWeight = Number(weightInput.value);
    const weightKg = unitSystem === 'imperial' ? rawWeight / 2.20462 : rawWeight;
    let heightCm: number;
    let ok = true;
    const ageOk = ageInput.value.trim() !== '' && Number.isFinite(age) && age > 0 && age <= 120;
    fieldError(ageInput, ageOk ? '' : 'Enter your age in years, for example 35.');
    const wOk = weightInput.value.trim() !== '' && Number.isFinite(weightKg) && weightKg >= 20 && weightKg <= 400;
    fieldError(weightInput, wOk ? '' : unitSystem === 'imperial' ? 'Enter your weight in pounds, between 45 and 880.' : 'Enter your weight in kg, between 20 and 400.');
    if (unitSystem === 'imperial') {
      const ft = Number(feetInput.value), inch = Number(inchInput.value || 0);
      heightCm = (ft * 12 + inch) * 2.54;
      const hOk = feetInput.value.trim() !== '' && Number.isFinite(heightCm) && inch >= 0 && inch < 12 && heightCm >= 100 && heightCm <= 250;
      fieldError(feetInput, hOk ? '' : 'Enter your height in feet and inches, for example 5 ft 7 in.');
      ok = ok && hOk;
    } else {
      heightCm = Number(heightInput.value);
      const hOk = heightInput.value.trim() !== '' && Number.isFinite(heightCm) && heightCm >= 100 && heightCm <= 250;
      fieldError(heightInput, hOk ? '' : 'Enter your height in cm, between 100 and 250.');
      ok = ok && hOk;
    }
    ok = ok && ageOk && wOk;
    if (!ok) {
      (card.querySelector<HTMLInputElement>('[data-step="about"] [aria-invalid="true"]'))?.focus();
      return null;
    }
    const gender = genderInput.value;
    const activity = Number(el<HTMLSelectElement>('activity').value);
    // --- Safety checks: adults only, valid numbers, no weight-loss plan when underweight ---
    const inputCheck = checkInputs(age, weightKg, heightCm);
    if (!inputCheck.ok) { showSafety(inputCheck.reason === 'under-18' ? MESSAGES.under18 : MESSAGES.invalid); return null; }
    if (lose) {
      const currentBmi = bmi(weightKg, heightCm);
      if (currentBmi < MIN_HEALTHY_BMI) { showSafety(MESSAGES.underweight(currentBmi)); return null; }
    }
    const bmr = gender === 'male' ? 10 * weightKg + 6.25 * heightCm - 5 * age + 5 : 10 * weightKg + 6.25 * heightCm - 5 * age - 161;
    const maintenance = Math.round(bmr * activity);
    return { gender, age, activity, weightKg, heightCm, maintenance, unitSystem };
  }

  el<HTMLFormElement>('calorie-form').addEventListener('submit', (e) => {
    e.preventDefault();
    clearSafety(); aboutState = null; calcState = null;
    const s = readAbout();
    if (!s) return;
    aboutState = s;
    // Fill the "Your goal" side panel.
    const toUnit = (kg: number) => unitSystem === 'imperial' ? `${Math.round(kg * 2.20462)} lb` : `${Math.round(kg * 10) / 10} kg`;
    el('goal-maintenance').textContent = `${fmt(s.maintenance)} calories a day`;
    const m = s.heightCm / 100;
    el('goal-healthy-range').textContent = `${toUnit(MIN_HEALTHY_BMI * m * m)} to ${toUnit(24.9 * m * m)}`;
    targetInput.placeholder = `e.g. ${unitSystem === 'imperial' ? Math.round(s.weightKg * 2.20462 + (lose ? -10 : 10)) : Math.round(s.weightKg + (lose ? -5 : 5))}`;
    go('goal');
  });

  // ---------- step 2: your goal -> step 3: your daily calories ----------
  const speedSelect = el<HTMLSelectElement>(lose ? 'deficit' : 'surplus');
  const timeframeInput = el<HTMLInputElement>('roadmap-timeframe');
  const targetError = el('roadmap-target-weight-error');
  const targetDanger = el('roadmap-target-weight-danger');
  const timeframeWarning = el('roadmap-timeframe-warning');
  const floorNote = lose ? el('result-floor-note') : null;

  let calcState: any = null;

  el<HTMLFormElement>('goal-form').addEventListener('submit', (e) => {
    e.preventDefault();
    clearSafety(); calcState = null; builtPlan = null;
    const s = aboutState;
    if (!s) { render('about'); return; }
    const rawTarget = Number(targetInput.value);
    const targetWeightKg = unitSystem === 'imperial' ? rawTarget / 2.20462 : rawTarget;
    targetDanger.hidden = true; targetDanger.textContent = '';
    const badTarget = !targetInput.value.trim() || !rawTarget || (lose ? targetWeightKg >= s.weightKg : targetWeightKg <= s.weightKg);
    targetError.hidden = !badTarget;
    if (badTarget) targetInput.setAttribute('aria-invalid', 'true'); else targetInput.removeAttribute('aria-invalid');
    const weeksRaw = timeframeInput.value.trim();
    const enteredWeeks = Number(weeksRaw);
    const badWeeks = weeksRaw !== '' && (!Number.isInteger(enteredWeeks) || enteredWeeks < 1);
    fieldError(timeframeInput, badWeeks ? 'Enter a whole number of weeks, or leave this blank.' : '');
    if (badTarget || badWeeks) { (badTarget ? targetInput : timeframeInput).focus(); return; }

    if (lose) {
      // Safety check: never plan weight loss to a goal below a BMI of 18.5 (underweight).
      const targetBmi = bmi(targetWeightKg, s.heightCm);
      if (targetBmi < MIN_HEALTHY_BMI) {
        const minKg = minHealthyWeightKg(s.heightCm);
        const minText = unitSystem === 'imperial' ? `${Math.ceil(minKg * 2.20462)} lb` : `${Math.ceil(minKg * 10) / 10} kg`;
        targetDanger.textContent = MESSAGES.goalUnderweight(targetBmi, minText);
        targetDanger.hidden = false; targetInput.setAttribute('aria-invalid', 'true'); targetInput.focus();
        return;
      }
    } else {
      // Safety check: block medically implausible gain targets (BMI over 40).
      if (bmi(targetWeightKg, s.heightCm) > 40) {
        targetDanger.textContent = "This target isn't medically safe to plan for. Please consult a doctor or registered dietitian before pursuing a weight-gain goal this extreme.";
        targetDanger.hidden = false; targetInput.setAttribute('aria-invalid', 'true'); targetInput.focus();
        return;
      }
    }

    const currentWeight = Math.round(s.weightKg * 10) / 10;
    const targetWeight = Math.round(targetWeightKg * 10) / 10;
    const speed = Number(speedSelect.value);
    let targetCalories: number, rateKgPerWeek: number, floored = false, floorText = '';
    if (lose) {
      // Never show a target below the calorie floor (1,200 women / 1,500 men); no plan under 0.1 kg a week.
      const plan = planLoss(s.maintenance, speed, s.gender);
      if (plan.kind === 'no-deficit') {
        showSafety(plan.reason === 'too-small' ? MESSAGES.tooSmall(s.maintenance, plan.floor, s.gender) : MESSAGES.noDeficit(s.maintenance, plan.floor, s.gender));
        return;
      }
      targetCalories = plan.target;
      rateKgPerWeek = plan.rateKgPerWeek;
      if (plan.kind === 'floored') { floored = true; floorText = MESSAGES.floored(plan.requestedTarget, plan.floor, s.gender, formatRate(plan.rateKgPerWeek)); }
    } else {
      targetCalories = s.maintenance + speed;
      rateKgPerWeek = speed / 1000; // 250/500/750 -> 0.25/0.5/0.75 (unchanged)
    }

    // --- Timeframe: user-entered weeks (optional) overrides the speed-based pace ---
    const MAX_SAFE_DAILY_ADJUSTMENT = 1000;
    let weeks: number, dailyCalories: number, warningMessage = '';
    if (lose) {
      const totalToLose = Math.round((currentWeight - targetWeight) * 10) / 10;
      const floor = calorieFloor(s.gender);
      const maxDeficit = Math.min(MAX_SAFE_DAILY_ADJUSTMENT, s.maintenance - floor);
      if (enteredWeeks > 0) {
        weeks = enteredWeeks;
        const totalCaloriesNeeded = totalToLose * KCAL_PER_KG;
        const requestedDailyDeficit = Math.round(totalCaloriesNeeded / (weeks * 7));
        dailyCalories = s.maintenance - Math.min(requestedDailyDeficit, maxDeficit);
        if (requestedDailyDeficit > maxDeficit) {
          weeks = Math.ceil(totalCaloriesNeeded / (maxDeficit * 7));
          warningMessage = maxDeficit < MAX_SAFE_DAILY_ADJUSTMENT
            ? `Reaching your goal in ${enteredWeeks} weeks would mean eating less than the ${fmt(floor)}-calorie minimum that weight-loss guidelines use for ${sexWord(s.gender)}. We've kept you at ${fmt(floor)} calories and stretched the plan to a realistic ${weeks} weeks (${formatRate(rateFromDeficit(maxDeficit))} a week).`
            : `Your timeframe was too short for a safe pace, so we've stretched it to a realistic ${weeks} weeks.`;
        }
      } else {
        weeks = Math.max(1, Math.round(totalToLose / rateKgPerWeek));
        dailyCalories = targetCalories;
        if (floored) warningMessage = `Your chosen speed would go below the ${fmt(floor)}-calorie minimum for ${sexWord(s.gender)}, so this plan uses ${fmt(floor)} calories a day and a slower pace of ${formatRate(rateKgPerWeek)} a week.`;
      }
      dailyCalories = Math.max(dailyCalories, floor); // Final guard: never below the floor.
    } else {
      const totalToGain = Math.round((targetWeight - currentWeight) * 10) / 10;
      if (enteredWeeks > 0) {
        weeks = enteredWeeks;
        const totalCaloriesNeeded = totalToGain * KCAL_PER_KG;
        const requestedDailySurplus = Math.round(totalCaloriesNeeded / (weeks * 7));
        dailyCalories = s.maintenance + Math.min(requestedDailySurplus, MAX_SAFE_DAILY_ADJUSTMENT);
        if (requestedDailySurplus > MAX_SAFE_DAILY_ADJUSTMENT) {
          weeks = Math.ceil(totalCaloriesNeeded / (MAX_SAFE_DAILY_ADJUSTMENT * 7));
          warningMessage = `Your timeframe was too short for a safe pace, so we've stretched it to a realistic, safe schedule.`;
        }
      } else {
        weeks = Math.max(1, Math.round(totalToGain / rateKgPerWeek));
        dailyCalories = targetCalories;
      }
    }

    const pr = proteinRange(currentWeight, dailyCalories);
    calcState = { ...s, currentWeight, targetWeight, weeks, dailyCalories, targetCalories, rateKgPerWeek, floored, warningMessage, protein: pr };

    // Fill step 3.
    el('result-value').textContent = String(dailyCalories);
    el('maintenance-value').textContent = String(s.maintenance);
    if (floorNote) { floorNote.textContent = floorText; floorNote.hidden = !floorText; }
    timeframeWarning.textContent = warningMessage; timeframeWarning.hidden = !warningMessage;
    el('cal-protein').textContent = `${pr.min}–${pr.max} g a day`;
    el('cal-weeks').textContent = `About ${weeks} weeks`;
    const gauge = el('gauge-circle') as unknown as SVGCircleElement;
    gauge.style.strokeDashoffset = '264';
    setTimeout(() => { gauge.style.strokeDashoffset = String(264 - Math.min(dailyCalories / 4000, 1) * 264); }, 50);
    go('calories');
  });

  // ---------- step 4: meal choices, then the plan ----------
  const saved = loadPlanner();
  const start = startingPrefs(saved?.meal?.prefs, saved?.target);
  const choices = mountChoices(el('meal-choices'), start.prefs, { name: `${goal}-meal`, suggested: start.suggested });
  let builtPlan: any = null;

  el('roadmap-cta-btn').addEventListener('click', () => { if (calcState) go('choices'); });

  function renderRoadmap(data: any) {
    el('rm-current').textContent = `${data.profile.currentWeight} kg`;
    el('rm-target').textContent = `${data.target.targetWeight} kg`;
    el('rm-total').textContent = `${lose ? data.target.totalToLose : data.target.totalToGain} kg`;
    el('rm-timeframe').textContent = `~${data.target.weeks} weeks`;
    const rmWarning = el('rm-warning');
    rmWarning.textContent = data.warningMessage || ''; rmWarning.hidden = !data.warningMessage;
    el('rm-calories').textContent = `${data.target.dailyCalories} cal`;
    el('rm-protein').textContent = `${data.target.proteinMin}–${data.target.proteinMax} g`;
    const ms = el('rm-milestones'); ms.innerHTML = '';
    let prev = data.profile.currentWeight;
    data.milestones.forEach((m: number) => { const li = document.createElement('li'); li.textContent = `${prev} kg → ${m} kg`; ms.appendChild(li); prev = m; });
    const req = makeRequest(data.meal.prefs, data.target.dailyCalories, lose ? calorieFloor(data.profile.gender) : 0, data.profile.currentWeight, data.meal.seed);
    showMealPlan(el('rm-mealplan'), {
      plan: data.meal.plan, req, units: data.units,
      onChange: (plan) => { const d = loadPlanner(); if (d?.meal) { d.meal.plan = plan; savePlanner(d); } },
    });
  }

  el('roadmap-generate-btn').addEventListener('click', () => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    const c = calcState;
    if (!c) { render('about'); return; }
    const prefs = choices.get();
    const seed = newSeed();
    const req = makeRequest(prefs, c.dailyCalories, lose ? calorieFloor(c.gender) : 0, c.currentWeight, seed);
    const mealPlan = planFor(req);
    const steps = 4, diff = c.targetWeight - c.currentWeight, milestones: number[] = [];
    for (let i = 1; i <= steps; i++) milestones.push(Math.round((c.currentWeight + (diff * i) / steps) * 10) / 10);
    const total = Math.round(Math.abs(c.targetWeight - c.currentWeight) * 10) / 10;
    const data = {
      goal,
      profile: { gender: c.gender, age: c.age, activity: c.activity, currentWeight: c.currentWeight, heightCm: Math.round(c.heightCm) },
      target: { targetWeight: c.targetWeight, ...(lose ? { totalToLose: total } : { totalToGain: total }), weeks: c.weeks, dailyCalories: c.dailyCalories, proteinMin: req.proteinMin, proteinMax: req.proteinMax, diet: prefs.diet, meals: prefs.meals },
      milestones,
      meal: { prefs, seed, plan: mealPlan },
      units: c.unitSystem,
      warningMessage: c.warningMessage,
      weightHistory: [{ date: new Date().toISOString().split('T')[0], weight: c.currentWeight }],
    };
    savePlanner(data);
    builtPlan = data;
    renderRoadmap(data);
    selectTab('summary', false);
    if (current === 'plan') render('plan'); else go('plan');
  });

  // ---------- tabs: Summary, Meals, Milestones ----------
  const tabs = [...card.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
  function selectTab(name: string, focus = true) {
    tabs.forEach((t) => {
      const on = t.dataset.tab === name;
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
      t.classList.toggle('bg-forest', on); t.classList.toggle('text-cream', on);
      t.classList.toggle('bg-forest-light', !on); t.classList.toggle('text-charcoal', !on);
      el(t.getAttribute('aria-controls')!).hidden = !on;
      if (on && focus) t.focus();
    });
  }
  tabs.forEach((t, i) => {
    t.addEventListener('click', () => selectTab(t.dataset.tab!));
    t.addEventListener('keydown', (e) => {
      const k = e.key;
      let j = -1;
      if (k === 'ArrowRight') j = (i + 1) % tabs.length;
      else if (k === 'ArrowLeft') j = (i - 1 + tabs.length) % tabs.length;
      else if (k === 'Home') j = 0;
      else if (k === 'End') j = tabs.length - 1;
      if (j >= 0) { e.preventDefault(); selectTab(tabs[j].dataset.tab!); }
    });
  });

  render('about', false);
}
