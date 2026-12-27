export const limits = {
  typeDifficulty: 5,
  workoutDifficulty: 15,
  descriptionLength: 160,
  typeNameLength: 48,
  workoutHours: 99,
  exerciseMinutes: 99 * 60 + 59,
} as const;

export interface Workout {
  id: string;
  description: string;
  durationMinutes: number;
  exercises: Exercise[];
}

export interface Exercise {
  id: string;
  workoutId: string;
  description: string;
  typeId: string;
  minutes: number;
}

export interface ExerciseType {
  id: string;
  name: string;
  difficulty: number;
}
