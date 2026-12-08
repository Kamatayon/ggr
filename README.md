# Betting Tournament

A NestJS service backed by PostgreSQL and RabbitMQ. It awards points on `bet.settled` events, removes them on `bet.rollback`, and returns the top 100 and the requested player's rank.

## Project structure

| Directory | Contents |
| --- | --- |
| `src/bets` | Event contracts, RabbitMQ topology, and the bet consumer |
| `src/tournament` | Scoring, rollbacks, the leaderboard query, and the HTTP controller |
| `src/database` | PostgreSQL connection pool and lifecycle |
| `src/health` | Worker readiness endpoint |
| `src/config`, `src/common` | Environment configuration and shared validators |
| `src/cli`, `db` | Test publisher, migration command, and SQL schema |
| `test/unit`, `test/e2e` | Unit and end-to-end tests |

`src/app.module.ts` wires together the NestJS modules. The application starts in `src/main.ts`.

## Run with Docker Compose

Install Docker with the Compose plugin and make sure ports 3000, 5432, 5672, and 15672 are available.

```bash
cp .env.example .env
docker compose up --build -d
```

The app applies the database schema on startup. `USD_RATES` gives the USD value of one unit of each currency. Configure rates as decimal strings in a JSON object. The sample configuration uses 1.10 USD per EUR. USD has a rate of 1. To change the rates, edit `.env` and run `docker compose up -d app`.

## Try the test publisher

```bash
docker compose exec -T app node dist/cli/publish.js bet.settled \
  '{"betId":"demo-1","playerId":"alice","currency":"EUR","stake":"5.00","winAmount":"12.75","settledAt":"2026-12-08T10:00:00Z"}'

curl -s -H 'X-Player-Id: alice' http://localhost:3000/leaderboard
```

On an empty database, the response after the event is processed looks like this.

```json
{
  "top": [{ "playerId": "alice", "points": "14.025", "rank": 1 }],
  "player": { "playerId": "alice", "points": "14.025", "rank": 1 }
}
```

```bash
docker compose exec -T app node dist/cli/publish.js bet.rollback '{"betId":"demo-1"}'
curl -s -H 'X-Player-Id: alice' http://localhost:3000/leaderboard
```

After the rollback is processed, the response on an otherwise empty database is `{"top":[],"player":null}`. The publisher waits for RabbitMQ to confirm receipt. The worker processes events asynchronously, so repeat the HTTP request if needed. Use a new `betId` each time you repeat the example.

## Event and HTTP contracts

The publisher sends JSON to the durable direct exchange `tournament.bets`. The routing key specifies the event type. The service consumes the queue `tournament.bets.events`.

| Routing key | Required fields |
| --- | --- |
| `bet.settled` | `betId`, `playerId`, `currency`, `stake`, `winAmount`, `settledAt` |
| `bet.rollback` | `betId`. The full original payload is also accepted. |

- Identifiers contain 1 to 128 characters from `A–Z`, `a–z`, `0–9`, and `._:-`. A currency code is three uppercase letters.
- `settledAt` is an ISO 8601 date and time with a time zone, such as `2026-12-08T10:00:00Z`. Numeric offsets range from `-15:59` to `+15:59`.
- `stake` and `winAmount` accept only non-negative decimal strings, such as `"0"` and `"12.75"`, with up to 24 digits before the decimal point and 12 after it.
- Invalid events and events with unknown currencies go to `tournament.bets.dead`. The local RabbitMQ Management UI is at `http://localhost:15672`. The username and password are both `tournament`.

`GET /leaderboard` returns up to 100 players with positive scores. The optional `X-Player-Id` header selects the player returned in the `player` field, including players outside the top 100. A missing header or a player without a positive score yields `player: null`. A malformed header returns HTTP 400. Ranks start at 1, and `points` is always a decimal string.

## Worker readiness

`GET /health/ready` returns HTTP 200 with `{"status":"ready"}` while the RabbitMQ subscription is active. It returns HTTP 503 with `{"status":"not_ready"}` while the subscription is unavailable. Docker Compose uses this endpoint as the app health check. The worker reconnects and restores its subscription after an AMQP channel failure. During a RabbitMQ outage, the leaderboard continues to serve the last scores committed to PostgreSQL.

To verify recovery, run `docker compose stop rabbitmq` and wait for `curl -i http://localhost:3000/health/ready` to return HTTP 503. Run `docker compose start rabbitmq` and wait for the endpoint to return HTTP 200.

## Local development and tests

Running the app outside Docker requires Node.js 22.18 or later and access to PostgreSQL and RabbitMQ at the addresses in `.env`.

```bash
docker compose up -d --wait postgres rabbitmq
npm ci
npm run build
npm run migrate
npm start
```

Run `npm test` for the event and configuration unit tests. After building, run `npm run test:e2e` to publish events through RabbitMQ and verify the leaderboard over HTTP. Use a fresh stack with the EUR rate set to 1.10. The test leaves its records in the database and messages in the dead-letter queue. Set `API_URL` to override the application URL.

`docker compose down` stops the stack and retains its volumes. See [DECISIONS.md](DECISIONS.md) for the rationale behind the design choices.
