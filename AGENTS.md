# Working in this repository

- Bootstrap the application in `src/main.ts` and wire feature modules in `src/app.module.ts`. RabbitMQ ingestion lives in `src/bets`, scoring and the leaderboard in `src/tournament`, database connections in `src/database`, and worker readiness in `src/health`.
- The test publisher and schema migration entry points live in `src/cli`. Unit tests live in `test/unit` and end-to-end tests in `test/e2e`.
- Run `npm run build` and `npm test` for the build and unit tests. For RabbitMQ, SQL, or API changes, run `npm run test:e2e` against a fresh stack using [README.md](README.md).
- When changing how bets are written, verify duplicate deliveries, rollbacks received before settlement, and acknowledgements after successful writes.
- Use PostgreSQL `numeric` for monetary calculations. Keep `points` a decimal string in the HTTP response.
- Update [README.md](README.md) and [DECISIONS.md](DECISIONS.md) when changing contracts or business rules.
