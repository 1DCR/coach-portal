# Coach Portal

Coach Portal is a workout planner built for the TRVP-017 coursework assignment. Coaches can manage workouts, add and move exercises, and create exercise types. The server checks each workout’s time and difficulty limits before saving changes.

## Stack

- HTML, CSS, and TypeScript for the frontend
- Node.js, Express, and TypeScript for the backend
- PostgreSQL 17 with the `pg` driver

## Requirements

- Docker with Docker Compose for the container setup
- Node.js 22.18 or later with npm for the optional host setup

## Run with Docker

1. Copy `.env.example` to `.env` and set `POSTGRES_PASSWORD`.
2. With Docker running, run this command from the project directory.

   ```sh
   docker compose up --build -d --wait
   ```

3. Open [http://127.0.0.1:3000](http://127.0.0.1:3000).

Compose builds the application image and starts both the application and PostgreSQL. The application initializes the database and loads demo data on its first run. If you already have a PostgreSQL volume, keep its existing credentials in `.env`.

`docker compose down` stops both services and preserves the database volume. Set `PORT` in `.env` to use a different local web port.

## Run the application on the host

Prepare `.env` as above and start just PostgreSQL with `docker compose up -d --wait db`. To connect to an existing PostgreSQL instance, set `DATABASE_URL` in `.env`.

```sh
npm ci
npm run build
npm start
```

## REST API

| Method | Path | Description | JSON body |
| --- | --- | --- | --- |
| `GET` | `/api/workouts` | List workouts with their exercises | — |
| `POST` | `/api/workouts` | Create a workout | `description`, `durationMinutes` |
| `PUT` | `/api/workouts/:id` | Update a workout | `description`, `durationMinutes` |
| `DELETE` | `/api/workouts/:id` | Delete a workout and its exercises | — |
| `GET` | `/api/exercise-types` | List exercise types | — |
| `POST` | `/api/exercise-types` | Create an exercise type | `name`, `difficulty` |
| `POST` | `/api/workouts/:id/exercises` | Add an exercise | `description`, `typeId`, `minutes` |
| `PATCH` | `/api/exercises/:id` | Edit or move an exercise | One or more of `description`, `typeId`, `minutes`, `workoutId` |
| `DELETE` | `/api/exercises/:id` | Delete an exercise | — |

Durations use whole minutes. Set `workoutId` in a `PATCH` request to move an exercise. The API returns `409 Conflict` if a change exceeds a workout’s time or difficulty limit.
