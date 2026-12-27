CREATE TABLE IF NOT EXISTS app_seeds (
    name text PRIMARY KEY
);

CREATE TABLE IF NOT EXISTS workouts (
    id text PRIMARY KEY,
    description text NOT NULL CHECK (btrim(description) <> ''),
    duration_minutes integer NOT NULL CHECK (duration_minutes > 0),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS exercise_types (
    id text PRIMARY KEY,
    name text NOT NULL CHECK (btrim(name) <> ''),
    difficulty integer NOT NULL CHECK (difficulty > 0)
);

CREATE UNIQUE INDEX IF NOT EXISTS exercise_types_unique_name ON exercise_types (lower(name));

CREATE TABLE IF NOT EXISTS exercises (
    id text PRIMARY KEY,
    workout_id text NOT NULL REFERENCES workouts(id) ON DELETE CASCADE,
    description text NOT NULL CHECK (btrim(description) <> ''),
    type_id text NOT NULL REFERENCES exercise_types(id),
    minutes integer NOT NULL CHECK (minutes > 0),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS exercises_by_workout ON exercises (workout_id, created_at, id);
