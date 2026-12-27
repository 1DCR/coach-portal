INSERT INTO exercise_types (id, name, difficulty) VALUES
    ('type-mobility', 'Мобильность', 1),
    ('type-warmup', 'Разминка', 2),
    ('type-core', 'Кор', 3),
    ('type-strength', 'Силовое', 4),
    ('type-cardio', 'Кардио', 5);

INSERT INTO workouts (id, description, duration_minutes, created_at) VALUES
    ('workout-strength', 'Силовая на всё тело', 60, now()),
    ('workout-cardio', 'Кардио и корпус', 45, now() - interval '1 second'),
    ('workout-mobility', 'Мобильность и восстановление', 35, now() - interval '2 seconds');

INSERT INTO exercises (id, workout_id, description, type_id, minutes) VALUES
    ('exercise-01', 'workout-strength', 'Динамическая разминка', 'type-warmup', 8),
    ('exercise-02', 'workout-strength', 'Приседания со штангой', 'type-strength', 15),
    ('exercise-03', 'workout-strength', 'Тяга гантелей в наклоне', 'type-strength', 12),
    ('exercise-04', 'workout-strength', 'Планка и боковая планка', 'type-core', 10),
    ('exercise-05', 'workout-cardio', 'Интервалы на велотренажёре', 'type-cardio', 20),
    ('exercise-06', 'workout-cardio', 'Скручивания и «мёртвый жук»', 'type-core', 10),
    ('exercise-07', 'workout-mobility', 'Мобилизация тазобедренных суставов', 'type-mobility', 12),
    ('exercise-08', 'workout-mobility', 'Растяжка грудного отдела', 'type-mobility', 8);
