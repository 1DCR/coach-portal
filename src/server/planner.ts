import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { limits } from '../shared/model.js';
import type { Exercise, ExerciseType, Workout } from '../shared/model.js';
import { pool, transaction } from './db.js';

export class RequestError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
  }
}

type WorkoutInput = Pick<Workout, 'description' | 'durationMinutes'>;
type ExerciseInput = Pick<Exercise, 'description' | 'typeId' | 'minutes'>;
type ExercisePatch = Partial<ExerciseInput & { workoutId: string }>;
type WorkoutRow = Omit<Workout, 'exercises'>;

export async function listWorkouts(): Promise<Workout[]> {
  const result = await pool.query<Workout>(`
    SELECT w.id, w.description, w.duration_minutes AS "durationMinutes",
      COALESCE(jsonb_agg(jsonb_build_object(
        'id', e.id, 'workoutId', e.workout_id, 'description', e.description,
        'typeId', e.type_id, 'minutes', e.minutes
      ) ORDER BY e.created_at, e.id) FILTER (WHERE e.id IS NOT NULL), '[]'::jsonb) AS exercises
    FROM workouts w
    LEFT JOIN exercises e ON e.workout_id = w.id
    GROUP BY w.id
    ORDER BY w.created_at DESC, w.id
  `);
  return result.rows;
}

export async function listTypes(): Promise<ExerciseType[]> {
  const result = await pool.query<ExerciseType>(`
    SELECT id, name, difficulty FROM exercise_types ORDER BY difficulty, name, id
  `);
  return result.rows;
}

export async function createType(name: string, difficulty: number): Promise<ExerciseType> {
  const result = await pool.query<ExerciseType>(`
    INSERT INTO exercise_types (id, name, difficulty) VALUES ($1, $2, $3)
    ON CONFLICT DO NOTHING RETURNING id, name, difficulty
  `, [randomUUID(), name, difficulty]);
  const type = result.rows[0];
  if (!type) throw new RequestError(409, 'Тип с таким названием уже есть.');
  return type;
}

export async function createWorkout(input: WorkoutInput): Promise<Workout> {
  const result = await pool.query<WorkoutRow>(`
    INSERT INTO workouts (id, description, duration_minutes) VALUES ($1, $2, $3)
    RETURNING id, description, duration_minutes AS "durationMinutes"
  `, [randomUUID(), input.description, input.durationMinutes]);
  return { ...result.rows[0], exercises: [] };
}

async function lockWorkouts(client: PoolClient, ids: string[]): Promise<Map<string, WorkoutRow>> {
  // Все изменения упражнений сначала блокируют исходную и целевую тренировки в одном порядке.
  const result = await client.query<WorkoutRow>(`
    SELECT id, description, duration_minutes AS "durationMinutes"
    FROM workouts WHERE id = ANY($1::text[]) ORDER BY id FOR UPDATE
  `, [ids]);
  const workouts = new Map(result.rows.map((workout) => [workout.id, workout]));
  if (ids.some((id) => !workouts.has(id))) {
    throw new RequestError(404, 'Тренировка не найдена.');
  }
  return workouts;
}

export async function updateWorkout(id: string, input: WorkoutInput): Promise<WorkoutRow> {
  return transaction(async (client) => {
    await lockWorkouts(client, [id]);
    const used = await totals(client, id);
    if (used.minutes > input.durationMinutes) {
      throw new RequestError(409, `Упражнения уже занимают ${used.minutes} мин. Укажите длительность от ${used.minutes} мин.`);
    }
    const result = await client.query<WorkoutRow>(`
      UPDATE workouts SET description = $2, duration_minutes = $3 WHERE id = $1
      RETURNING id, description, duration_minutes AS "durationMinutes"
    `, [id, input.description, input.durationMinutes]);
    return result.rows[0];
  });
}

export async function deleteWorkout(id: string): Promise<void> {
  const result = await pool.query('DELETE FROM workouts WHERE id = $1', [id]);
  if (!result.rowCount) throw new RequestError(404, 'Тренировка не найдена.');
}

async function totals(client: PoolClient, workoutId: string, omitId?: string) {
  const result = await client.query<{ minutes: number; difficulty: number }>(`
    SELECT COALESCE(sum(e.minutes), 0)::integer AS minutes,
           COALESCE(sum(t.difficulty), 0)::integer AS difficulty
    FROM exercises e JOIN exercise_types t ON t.id = e.type_id
    WHERE e.workout_id = $1 AND ($2::text IS NULL OR e.id <> $2)
  `, [workoutId, omitId ?? null]);
  return result.rows[0];
}

async function checkCapacity(client: PoolClient, workout: WorkoutRow, input: ExerciseInput, omitId?: string) {
  const result = await client.query<Pick<ExerciseType, 'difficulty'>>(`
    SELECT difficulty FROM exercise_types WHERE id = $1
  `, [input.typeId]);
  const type = result.rows[0];
  if (!type) throw new RequestError(400, 'Выберите существующий тип упражнения.');

  const used = await totals(client, workout.id, omitId);
  const minutes = used.minutes + input.minutes;
  const difficulty = used.difficulty + type.difficulty;
  const reasons = [];
  if (minutes > workout.durationMinutes) {
    reasons.push(`время ${minutes} из ${workout.durationMinutes} мин`);
  }
  if (difficulty > limits.workoutDifficulty) {
    reasons.push(`сложность ${difficulty} из ${limits.workoutDifficulty} баллов`);
  }
  if (reasons.length) {
    throw new RequestError(409, `Упражнение не помещается в тренировку «${workout.description}» (${reasons.join(', ')}).`);
  }
}

const exerciseColumns = 'id, workout_id AS "workoutId", description, type_id AS "typeId", minutes';

async function getExercise(client: PoolClient, id: string): Promise<Exercise> {
  const result = await client.query<Exercise>(`SELECT ${exerciseColumns} FROM exercises WHERE id = $1`, [id]);
  const exercise = result.rows[0];
  if (!exercise) throw new RequestError(404, 'Упражнение не найдено.');
  return exercise;
}

export async function createExercise(workoutId: string, input: ExerciseInput): Promise<Exercise> {
  return transaction(async (client) => {
    const workouts = await lockWorkouts(client, [workoutId]);
    await checkCapacity(client, workouts.get(workoutId)!, input);
    const result = await client.query<Exercise>(`
      INSERT INTO exercises (id, workout_id, description, type_id, minutes) VALUES ($1, $2, $3, $4, $5)
      RETURNING ${exerciseColumns}
    `, [randomUUID(), workoutId, input.description, input.typeId, input.minutes]);
    return result.rows[0];
  });
}

async function lockExerciseWorkouts(client: PoolClient, id: string, targetId?: string) {
  const before = await getExercise(client, id);
  const workouts = await lockWorkouts(client, [before.workoutId, targetId ?? before.workoutId]);
  const exercise = await getExercise(client, id);
  if (exercise.workoutId !== before.workoutId) {
    throw new RequestError(409, 'Упражнение уже перенесено. Обновите список и повторите действие.');
  }
  return { exercise, workouts };
}

export async function updateExercise(id: string, patch: ExercisePatch): Promise<Exercise> {
  return transaction(async (client) => {
    const { exercise, workouts } = await lockExerciseWorkouts(client, id, patch.workoutId);
    const updated = { ...exercise, ...patch };
    await checkCapacity(client, workouts.get(updated.workoutId)!, updated, id);
    const result = await client.query<Exercise>(`
      UPDATE exercises SET workout_id = $2, description = $3, type_id = $4, minutes = $5
      WHERE id = $1 RETURNING ${exerciseColumns}
    `, [id, updated.workoutId, updated.description, updated.typeId, updated.minutes]);
    return result.rows[0];
  });
}

export async function deleteExercise(id: string): Promise<void> {
  await transaction(async (client) => {
    await lockExerciseWorkouts(client, id);
    await client.query('DELETE FROM exercises WHERE id = $1', [id]);
  });
}
