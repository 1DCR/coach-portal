import express from 'express';
import type { ErrorRequestHandler } from 'express';
import { fileURLToPath } from 'node:url';
import { limits } from '../shared/model.js';
import { initializeDatabase, pool } from './db.js';
import * as planner from './planner.js';

const app = express();
const api = express.Router();
const { RequestError } = planner;

function body(value: unknown, fields: string[]): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new RequestError(400, 'Ожидается объект JSON.');
  }
  if (Object.keys(value).some((key) => !fields.includes(key))) {
    throw new RequestError(400, 'В запросе есть неизвестные или неизменяемые поля.');
  }
  return value as Record<string, unknown>;
}

function str(value: unknown, label: string, max: number): string {
  const trimmed = typeof value === 'string' ? value.trim() : '';
  if (!trimmed || trimmed.length > max) {
    throw new RequestError(400, `${label} должно содержать от 1 до ${max} символов.`);
  }
  return trimmed;
}

function integer(value: unknown, label: string, max: number): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > max) {
    throw new RequestError(400, `${label} — целое число от 1 до ${max}.`);
  }
  return value;
}

function workoutInput(value: unknown) {
  const data = body(value, ['description', 'durationMinutes']);
  return {
    description: str(data.description, 'Описание', limits.descriptionLength),
    durationMinutes: integer(data.durationMinutes, 'Длительность тренировки в минутах', limits.exerciseMinutes),
  };
}

function exerciseInput(value: unknown) {
  const data = body(value, ['description', 'typeId', 'minutes']);
  return {
    description: str(data.description, 'Описание', limits.descriptionLength),
    typeId: str(data.typeId, 'Поле typeId', 80),
    minutes: integer(data.minutes, 'Время упражнения в минутах', limits.exerciseMinutes),
  };
}

api.use(express.json({ limit: '16kb' }));

api.get('/workouts', async (_req, res) => {
  res.json(await planner.listWorkouts());
});

api.post('/workouts', async (req, res) => {
  res.status(201).json(await planner.createWorkout(workoutInput(req.body)));
});

api.put('/workouts/:id', async (req, res) => {
  res.json(await planner.updateWorkout(req.params.id, workoutInput(req.body)));
});

api.delete('/workouts/:id', async (req, res) => {
  await planner.deleteWorkout(req.params.id);
  res.sendStatus(204);
});

api.get('/exercise-types', async (_req, res) => {
  res.json(await planner.listTypes());
});

api.post('/exercise-types', async (req, res) => {
  const data = body(req.body, ['name', 'difficulty']);
  const name = str(data.name, 'Название', limits.typeNameLength);
  const difficulty = integer(data.difficulty, 'Сложность типа', limits.typeDifficulty);
  res.status(201).json(await planner.createType(name, difficulty));
});

api.post('/workouts/:id/exercises', async (req, res) => {
  res.status(201).json(await planner.createExercise(req.params.id, exerciseInput(req.body)));
});

api.patch('/exercises/:id', async (req, res) => {
  const data = body(req.body, ['description', 'typeId', 'minutes', 'workoutId']);
  if (!Object.keys(data).length) throw new RequestError(400, 'Укажите хотя бы одно изменяемое поле.');

  const patch: Parameters<typeof planner.updateExercise>[1] = {};
  if ('description' in data) patch.description = str(data.description, 'Описание', limits.descriptionLength);
  if ('typeId' in data) patch.typeId = str(data.typeId, 'Поле typeId', 80);
  if ('minutes' in data) patch.minutes = integer(data.minutes, 'Время упражнения в минутах', limits.exerciseMinutes);
  if ('workoutId' in data) patch.workoutId = str(data.workoutId, 'Поле workoutId', 80);
  res.json(await planner.updateExercise(req.params.id, patch));
});

api.delete('/exercises/:id', async (req, res) => {
  await planner.deleteExercise(req.params.id);
  res.sendStatus(204);
});

api.use((_req, res) => res.status(404).json({ message: 'Маршрут API не найден.' }));

const handleErrors: ErrorRequestHandler = (error, _req, res, next) => {
  if (res.headersSent) return next(error);
  if (error instanceof RequestError) {
    res.status(error.status).json({ message: error.message });
  } else if (error.type === 'entity.parse.failed') {
    res.status(400).json({ message: 'Некорректный JSON.' });
  } else if (error.type === 'entity.too.large') {
    res.status(413).json({ message: 'Слишком большой запрос.' });
  } else {
    console.error(error);
    res.status(500).json({ message: 'Не удалось обработать запрос. Попробуйте ещё раз.' });
  }
};

app.disable('x-powered-by');
app.use('/api', api, handleErrors);
app.use('/client', express.static(fileURLToPath(new URL('../client', import.meta.url))));
app.use('/shared', express.static(fileURLToPath(new URL('../shared', import.meta.url))));
app.use(express.static(fileURLToPath(new URL('../../public', import.meta.url))));

const port = Number(process.env.PORT ?? 3000);
const host = process.env.HOST ?? '127.0.0.1';

try {
  await initializeDatabase();
  const server = app.listen(port, host, (error) => {
    if (error) {
      console.error(`Не удалось запустить HTTP-сервер: ${error.message}`);
      process.exitCode = 1;
      void pool.end();
      return;
    }
    console.log(`Тренерская доступна по адресу http://${host}:${port}`);
  });
  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.once(signal, () => server.close(() => void pool.end()));
  }
} catch (error) {
  console.error('Не удалось подготовить PostgreSQL:', error instanceof Error ? error.message : error);
  process.exitCode = 1;
  await pool.end();
}
