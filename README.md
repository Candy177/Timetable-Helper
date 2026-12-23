# UniSchedule

UniSchedule is a university timetable management application. It manages cohorts, courses, instructors, rooms and teaching sessions, and generates a timetable using the available resources and instructor preferences. The interface supports English and Arabic.

## Project requirements

### Functional requirements

| ID | Requirement |
| --- | --- |
| FR01 | Administrators can manage departments, academic titles, cohorts and student groups. |
| FR02 | Administrators can manage courses and assign instructors to lectures and section groups. |
| FR03 | Administrators can manage rooms, capacities and the rooms allowed for each session. |
| FR04 | Administrators can configure teaching days and periods. |
| FR05 | Instructors can record their availability and preferences, view their timetable and submit change requests. |
| FR06 | The scheduler can assign sessions to periods and suitable rooms while checking instructor, student and room conflicts. |
| FR07 | Unavailable periods must be excluded from automatic placement. Preferred and avoided periods influence the scheduling score. |
| FR08 | Administrators can review unassigned sessions, adjust the timetable and publish it. |
| FR09 | Administrators can review change requests and manage user accounts. |
| FR10 | Users can switch between English and Arabic. |

### Quality requirements

- Scheduling should respect room capacity, room use, instructor availability and weekly teaching limits.
- The scheduler should prefer sections after lectures, fewer attendance days and fewer gaps where feasible.
- Scheduling calculations should be usable independently of the interface and covered by unit tests.
- The interface should support desktop and mobile screens and both language directions.
- Data should persist in SQL Server between application restarts.

## Software prerequisites

- Node.js 20.19+ or 22.12+ and npm, compatible with Vite 8.
- Microsoft SQL Server.
- SQL Server Management Studio (SSMS) or another SQL Server client for running the database scripts.
- VS Code is optional.

## Database setup

1. For a new database, open [database/Database.sql](database/Database.sql) in SSMS and run it to create `TimetableHelper` and its sample data.
2. For an existing database, take a backup and review the applicable migration scripts in `database/` before applying them. The complete setup script is intended for a new database.
3. The timetable import scripts in `database/` contain data extracted from a timetable PDF. Review the imported names, student counts, room capacities and assignments before scheduling.

## Run locally

From the project directory:

```powershell
npm install
Copy-Item .env.example .env
```

Set the database connection values in `.env` to match your SQL Server instance. The default database name is `TimetableHelper`. Keep `.env` local.

Initialize the first administrator account using the existing setup command:

```powershell
npm run create:admin
```

Start the API in one terminal:

```powershell
npm run dev:server
```

Start the web application in a second terminal:

```powershell
npm run dev
```

Open the URL printed by Vite, usually `http://localhost:5173`.

## Unit tests

Run the scheduling and data tests with Node's built-in test runner:

```powershell
npm test
```

The tests cover group sizes, session generation, room suitability, clashes, instructor availability and timetable review. They use in-memory examples and do not require SQL Server.

## Build

```powershell
npm run build
```

After building, `npm run server` starts the API and serves the built application.

## Project structure

| Path | Purpose |
| --- | --- |
| `src/` | React interface and shared scheduling logic |
| `src/solver.js` | Scheduling constraints, scoring and placement |
| `src/data.js` | Session generation and group sizes |
| `server/` | Express API and SQL Server access |
| `database/` | Database setup, migrations and import scripts |
| `tests/` | Unit tests for the scheduling logic |
| `scripts/` | Import helpers and scheduling checks |
