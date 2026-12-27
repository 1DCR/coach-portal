import { limits } from '../shared/model.js';
import type { Exercise, ExerciseType, Workout } from '../shared/model.js';
import { icon } from './icons.js';
import type { Icon } from './icons.js';
import { closeDialog, openDialog } from './dialog.js';

const workoutList = document.querySelector<HTMLElement>('#workout-list')!;
const workoutCount = document.querySelector<HTMLElement>('#workout-count')!;
const workoutSearch = document.querySelector<HTMLInputElement>('#workout-search')!;
const heroSummary = document.querySelector<HTMLElement>('#hero-summary')!;
const details = document.querySelector<HTMLElement>('#details')!;
const typesList = document.querySelector<HTMLElement>('#types-list')!;
const loadError = document.querySelector<HTMLElement>('#load-error')!;
const toast = document.querySelector<HTMLElement>('#toast')!;

let workouts: Workout[] = [];
let exerciseTypes = new Map<string, ExerciseType>();
let selectedId: string | undefined;
let loaded = false;
let toastTimer: ReturnType<typeof setTimeout>;

function escapeHtml(value: string): string {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}

function duration(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  if (!hours) return `${remainder} мин`;
  return remainder ? `${hours} ч ${remainder} мин` : `${hours} ч`;
}

const plurals = new Intl.PluralRules('ru');
function counted(count: number, words: { one: string; few: string; many: string }): string {
  const category = plurals.select(count);
  return `${count} ${category === 'one' ? words.one : category === 'few' ? words.few : words.many}`;
}

const exerciseWords = { one: 'упражнение', few: 'упражнения', many: 'упражнений' };
const workoutWords = { one: 'тренировка', few: 'тренировки', many: 'тренировок' };

function renderWorkoutList(): void {
  const query = workoutSearch.value.trim().toLocaleLowerCase('ru');
  const matches = workouts.filter((workout) => workout.description.toLocaleLowerCase('ru').includes(query));
  workoutCount.textContent = String(workouts.length);
  if (!matches.length) {
    const message = query ? 'Тренировки не найдены.' : 'Список пока пуст.';
    workoutList.innerHTML = `<p class="list-empty">${message}</p>`;
    return;
  }

  workoutList.innerHTML = matches.map((workout) => {
    const active = workout.id === selectedId;
    return `
      <button class="workout-item${active ? ' selected' : ''}" data-action="select-workout"
        data-id="${escapeHtml(workout.id)}" aria-pressed="${active}">
        <span class="workout-icon">${icon('dumbbell')}</span>
        <span class="workout-label">
          <strong>${escapeHtml(workout.description)}</strong>
          <span>${duration(workout.durationMinutes)} <span class="separator">·</span> ${counted(workout.exercises.length, exerciseWords)}</span>
        </span>
        <span class="workout-chevron">${icon('chevron')}</span>
      </button>`;
  }).join('');
}

function renderMetric(label: string, symbol: Icon, used: number, total: number, unit: string, style: string): string {
  return `
    <div class="metric ${style}">
      <div class="metric-top">
        <span class="metric-label">${icon(symbol)} ${label}</span>
        <span class="metric-value"><strong>${used}</strong> / ${total} ${unit}</span>
      </div>
      <progress value="${used}" max="${total}" aria-label="${label}"></progress>
      <span class="metric-note">Осталось ${total - used} ${unit}</span>
    </div>`;
}

function actionButton(action: string, symbol: Icon, label: string, id?: string, disabled = false): string {
  const safeLabel = escapeHtml(label);
  return `<button type="button" class="icon-button${symbol === 'trash' ? ' delete-icon' : ''}"
    data-action="${action}" ${id ? `data-id="${escapeHtml(id)}"` : ''}
    title="${safeLabel}" aria-label="${safeLabel}" ${disabled ? 'disabled' : ''}>${icon(symbol)}</button>`;
}

function renderExercises(workout: Workout): string {
  if (!workout.exercises.length) return '<p class="empty exercise-empty">В этой тренировке пока нет упражнений.</p>';

  const rows = workout.exercises.map((exercise) => {
    const type = exerciseTypes.get(exercise.typeId);
    const rowActions = [
      actionButton('edit-exercise', 'edit', 'Редактировать упражнение', exercise.id),
      actionButton('move-exercise', 'move', workouts.length > 1 ? 'Перенести упражнение' : 'Для переноса нужна другая тренировка', exercise.id, workouts.length < 2),
      actionButton('delete-exercise', 'trash', 'Удалить упражнение', exercise.id),
    ].join('');
    return `
      <tr>
        <th scope="row" class="exercise-description">${escapeHtml(exercise.description)}</th>
        <td class="exercise-type"><span class="type-tag" data-difficulty="${type?.difficulty ?? 0}">${escapeHtml(type?.name ?? '—')}</span></td>
        <td class="exercise-time">${exercise.minutes} мин</td>
        <td class="exercise-difficulty">${type?.difficulty ?? '—'}</td>
        <td class="exercise-actions"><div class="row-actions">${rowActions}</div></td>
      </tr>`;
  }).join('');
  return `
    <div class="table-shell">
      <table class="exercise-table" aria-label="Упражнения тренировки">
        <thead><tr><th scope="col">Упражнение</th><th scope="col">Тип</th><th scope="col">Время</th><th scope="col" class="exercise-difficulty">Баллы</th><th scope="col"><span class="visually-hidden">Действия</span></th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </div>`;
}

function renderDetails(): void {
  const workout = workouts.find(({ id }) => id === selectedId);
  if (!workout) {
    details.innerHTML = '<div class="empty detail-empty"><p>Создайте тренировку, чтобы добавить упражнения.</p></div>';
    return;
  }

  const usedMinutes = workout.exercises.reduce((total, exercise) => total + exercise.minutes, 0);
  const usedDifficulty = workout.exercises.reduce((total, exercise) => total + (exerciseTypes.get(exercise.typeId)?.difficulty ?? 0), 0);
  details.innerHTML = `
    <div class="detail-heading">
      <div>
        <h2 tabindex="-1">${escapeHtml(workout.description)}</h2>
        <p class="record-id">ID <code>${escapeHtml(workout.id)}</code></p>
      </div>
      <div class="heading-actions">
        ${actionButton('edit-workout', 'edit', 'Редактировать тренировку')}
        ${actionButton('delete-workout', 'trash', 'Удалить тренировку')}
      </div>
    </div>
    <div class="metrics">
      ${renderMetric('Время', 'clock', usedMinutes, workout.durationMinutes, 'мин', 'metric-time')}
      ${renderMetric('Сложность', 'zap', usedDifficulty, limits.workoutDifficulty, 'балл.', 'metric-load')}
    </div>
    <div class="exercise-heading">
      <h3>Упражнения <span class="count">${workout.exercises.length}</span></h3>
      <button class="button secondary add-exercise" data-action="new-exercise">${icon('plus')}<span>Добавить упражнение</span></button>
    </div>
    ${renderExercises(workout)}`;
}

function renderTypes(): void {
  const rows = Array.from(exerciseTypes.values(), (type) => `
    <tr>
      <th scope="row"><span class="type-tag" data-difficulty="${type.difficulty}">${escapeHtml(type.name)}</span></th>
      <td>
        <div class="type-score">
          <progress value="${type.difficulty}" max="${limits.typeDifficulty}" aria-label="Сложность"></progress>
          <span>${type.difficulty} из ${limits.typeDifficulty}</span>
        </div>
      </td>
    </tr>`).join('');
  typesList.innerHTML = `
    <div class="table-shell">
      <table aria-label="Типы упражнений">
        <thead><tr><th scope="col">Название</th><th scope="col">Сложность</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </div>`;
}

async function request<T>(path: string, method = 'GET', data?: object): Promise<T> {
  const response = await fetch(`/api${path}`, {
    method,
    headers: data ? { 'Content-Type': 'application/json' } : undefined,
    body: data ? JSON.stringify(data) : undefined,
    cache: 'no-store',
  });
  if (!response.ok) {
    const error = await response.json().catch(() => null);
    throw new Error(error?.message ?? 'Сервер не смог выполнить запрос.');
  }
  if (response.status === 204) return undefined as T;
  return response.json();
}

async function refresh(): Promise<void> {
  try {
    const [nextTypes, nextWorkouts] = await Promise.all([
      request<ExerciseType[]>('/exercise-types'), request<Workout[]>('/workouts'),
    ]);
    workouts = nextWorkouts;
    exerciseTypes = new Map(nextTypes.map((type) => [type.id, type]));
    if (!workouts.some(({ id }) => id === selectedId)) selectedId = workouts[0]?.id;
    const exerciseCount = workouts.reduce((total, workout) => total + workout.exercises.length, 0);
    heroSummary.textContent = `${counted(workouts.length, workoutWords)} · ${counted(exerciseCount, exerciseWords)}`;
    loadError.hidden = true;
    loaded = true;
    renderWorkoutList();
    renderDetails();
    renderTypes();
  } catch (error) {
    loadError.querySelector<HTMLElement>('#load-error-text')!.textContent = 'Не удалось загрузить данные. Проверьте соединение и повторите запрос.';
    loadError.hidden = false;
    if (!loaded) details.innerHTML = '<p class="empty">Данные тренировок пока недоступны.</p>';
    console.error(error);
  }
}

function notify(message: string): void {
  clearTimeout(toastTimer);
  toast.textContent = message;
  toastTimer = setTimeout(() => { toast.textContent = ''; }, 4500);
}

async function saved(message: string): Promise<void> {
  await refresh();
  notify(message);
}

function workoutDialog(workout?: Workout): void {
  const minutes = workout?.durationMinutes ?? 60;
  openDialog({
    title: workout ? 'Редактировать тренировку' : 'Новая тренировка',
    label: workout ? 'Сохранить' : 'Создать тренировку',
    html: `
      <label>Описание<input name="description" maxlength="${limits.descriptionLength}" value="${escapeHtml(workout?.description ?? '')}" placeholder="Например, Силовая на всё тело" required></label>
      <fieldset><legend>Продолжительность</legend>
        <div class="form-grid">
          <label>Часы<input type="number" name="hours" min="0" max="${limits.workoutHours}" step="1" value="${Math.floor(minutes / 60)}" required></label>
          <label>Минуты<input type="number" name="minutes" min="0" max="59" step="1" value="${minutes % 60}" required></label>
        </div>
      </fieldset>`,
    async submit(values) {
      const input = {
        description: values.get('description'),
        durationMinutes: Number(values.get('hours')) * 60 + Number(values.get('minutes')),
      };
      if (!input.durationMinutes) throw new Error('Продолжительность тренировки должна быть не меньше минуты.');
      if (workout) {
        await request(`/workouts/${encodeURIComponent(workout.id)}`, 'PUT', input);
      } else {
        const created = await request<Workout>('/workouts', 'POST', input);
        selectedId = created.id;
        workoutSearch.value = '';
      }
      await saved(workout ? 'Тренировка обновлена' : 'Тренировка создана');
    },
  });
}

function exerciseDialog(workout: Workout, exercise?: Exercise): void {
  const options = Array.from(exerciseTypes.values(), (type) =>
    `<option value="${escapeHtml(type.id)}" ${type.id === exercise?.typeId ? 'selected' : ''}>${escapeHtml(type.name)} · ${type.difficulty} балл.</option>`,
  ).join('');
  openDialog({
    title: exercise ? 'Редактировать упражнение' : 'Новое упражнение',
    label: exercise ? 'Сохранить' : 'Добавить упражнение',
    html: `
      <label>Описание<input name="description" maxlength="${limits.descriptionLength}" value="${escapeHtml(exercise?.description ?? '')}" placeholder="Например, Динамическая разминка" required></label>
      <label>Тип упражнения<select name="typeId" required><option value="" disabled ${exercise ? '' : 'selected'}>Выберите тип</option>${options}</select></label>
      <label>Время выполнения, мин<input name="minutes" type="number" min="1" max="${limits.exerciseMinutes}" step="1" value="${exercise?.minutes ?? ''}" required></label>
      ${exercise ? `<p class="record-id">ID <code>${escapeHtml(exercise.id)}</code></p>` : ''}`,
    async submit(values) {
      const input = { description: values.get('description'), typeId: values.get('typeId'), minutes: Number(values.get('minutes')) };
      const path = exercise ? `/exercises/${encodeURIComponent(exercise.id)}` : `/workouts/${encodeURIComponent(workout.id)}/exercises`;
      await request(path, exercise ? 'PATCH' : 'POST', input);
      await saved(exercise ? 'Упражнение обновлено' : 'Упражнение добавлено');
    },
  });
}

function moveDialog(workout: Workout, exercise: Exercise): void {
  const choices = workouts.filter(({ id }) => id !== workout.id);
  const options = choices.map(({ id, description }) =>
    `<option value="${escapeHtml(id)}">${escapeHtml(description)}</option>`,
  ).join('');
  openDialog({
    title: 'Перенести упражнение',
    label: 'Перенести',
    html: `
      <p class="modal-description">${escapeHtml(exercise.description)}</p>
      <label>В какую тренировку<select name="workoutId" required><option value="" disabled selected>Выберите тренировку</option>${options}</select></label>`,
    async submit(values) {
      const workoutId = values.get('workoutId');
      await request(`/exercises/${encodeURIComponent(exercise.id)}`, 'PATCH', { workoutId });
      const destination = choices.find(({ id }) => id === workoutId);
      await saved(destination ? `Перенесено в «${destination.description}»` : 'Упражнение перенесено');
    },
  });
}

function deleteDialog(workout: Workout, exercise?: Exercise): void {
  const description = escapeHtml(exercise?.description ?? workout.description);
  openDialog({
    title: exercise ? 'Удалить упражнение?' : 'Удалить тренировку?',
    label: 'Удалить',
    destructive: true,
    html: exercise
      ? `<p>«${description}» будет удалено из тренировки.</p>`
      : `<p>«${description}» и все её упражнения будут удалены.</p>`,
    async submit() {
      const path = exercise ? `/exercises/${encodeURIComponent(exercise.id)}` : `/workouts/${encodeURIComponent(workout.id)}`;
      await request(path, 'DELETE');
      await saved(exercise ? 'Упражнение удалено' : 'Тренировка удалена');
    },
  });
}

function typeDialog(): void {
  openDialog({
    title: 'Новый тип упражнения',
    label: 'Добавить тип',
    html: `
      <label>Название<input name="name" maxlength="${limits.typeNameLength}" placeholder="Например, Баланс" required></label>
      <label>Сложность, от 1 до ${limits.typeDifficulty}<input name="difficulty" type="number" min="1" max="${limits.typeDifficulty}" step="1" value="1" required></label>`,
    async submit(values) {
      await request('/exercise-types', 'POST', { name: values.get('name'), difficulty: Number(values.get('difficulty')) });
      await saved('Тип упражнения добавлен');
    },
  });
}

function showView(view: 'types' | 'workouts'): void {
  for (const section of ['types', 'workouts']) {
    document.querySelector<HTMLElement>(`#${section}-view`)!.hidden = view !== section;
    const tab = document.querySelector(`.tabs [data-action="${section}"]`)!;
    if (view === section) tab.setAttribute('aria-current', 'page');
    else tab.removeAttribute('aria-current');
  }
}

document.addEventListener('click', (event) => {
  if (!(event.target instanceof Element)) return;
  const button = event.target.closest<HTMLButtonElement>('button[data-action]');
  if (!button || button.disabled) return;

  const workout = workouts.find(({ id }) => id === selectedId);
  const exercise = workout?.exercises.find(({ id }) => id === button.dataset.id);

  switch (button.dataset.action) {
    case 'workouts': showView('workouts'); break;
    case 'types': showView('types'); break;
    case 'reload': void refresh(); break;
    case 'close-modal': closeDialog(); break;
    case 'select-workout':
      selectedId = button.dataset.id;
      renderWorkoutList();
      renderDetails();
      details.querySelector('h2')?.focus();
      break;
    case 'new-workout': workoutDialog(); break;
    case 'new-type': typeDialog(); break;
    case 'edit-workout': if (workout) workoutDialog(workout); break;
    case 'delete-workout': if (workout) deleteDialog(workout); break;
    case 'new-exercise': if (workout) exerciseDialog(workout); break;
    case 'edit-exercise': if (workout && exercise) exerciseDialog(workout, exercise); break;
    case 'move-exercise': if (workout && exercise) moveDialog(workout, exercise); break;
    case 'delete-exercise': if (workout && exercise) deleteDialog(workout, exercise); break;
  }
});

document.querySelectorAll<HTMLElement>('[data-icon]').forEach((element) => {
  element.innerHTML = icon(element.dataset.icon as Icon);
});
document.querySelector<HTMLElement>('#type-limit')!.textContent = `Сложность каждого типа — от 1 до ${limits.typeDifficulty} баллов.`;
workoutSearch.addEventListener('input', renderWorkoutList);
void refresh();
