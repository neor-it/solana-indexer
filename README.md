# Universal Solana Anchor IDL Indexer

Production-oriented Solana indexer that adapts to any Anchor IDL, builds its read model dynamically, indexes both instructions and account state, and exposes a query API over Postgres.

This repository includes:

- dynamic schema generation from Anchor IDL
- instruction decoding
- account state decoding
- batch indexing by slot range or explicit signatures
- realtime indexing with cold start from the last checkpoint
- retry logic with exponential backoff
- graceful shutdown
- advanced query API with filters, aggregations, and statistics
- Docker Compose bootstrap
- configuration via environment variables
- structured logging

The runtime is designed to work with any compatible Anchor IDL passed through `PROGRAM_IDL_PATH`.

## Architecture Overview

The system is split into two runtimes built from the same NestJS codebase:

- `APP_MODE=api`: starts the HTTP API only
- `APP_MODE=indexer`: starts the indexing runtime only

Core modules:

- `ConfigModule`: validates environment variables with Zod
- `ProgramModule`: loads the Anchor IDL, derives program metadata, discriminators, and coder state
- `SchemaModule`: generates instruction and account tables directly from the IDL
- `PersistenceModule`: owns Postgres access, migrations, checkpoints, and stored program definitions
- `IndexerModule`: backfill, realtime subscription, transaction fetch, instruction decode, account snapshots, and checkpoint advancement
- `QueryModule`: dynamic SQL for filtered lists, aggregations, latest account snapshots, and program statistics
- `ApiModule`: REST controllers for health, stats, instructions, and accounts
- `LoggingModule`: structured application logging with Pino

### Runtime Flow

```text
IDL -> Program metadata -> Dynamic SQL schema -> Solana RPC/WebSocket ingestion
    -> Instruction decode + writable account snapshot decode
    -> Postgres transaction (rows + checkpoint)
    -> REST API queries
```

### Storage Model

Base tables created by migrations:

- `program_definitions`: stores the indexed program ID and raw IDL JSON
- `indexer_checkpoints`: stores `last_processed_slot` per program

Dynamic read-model tables created from the IDL at runtime:

- `instructions_<instruction_name>`
- `accounts_<account_name>`

Instruction tables always include:

- `slot`
- `tx_signature`
- `signer`
- decoded instruction args as SQL columns

Account tables always include:

- `pubkey`
- `slot`
- decoded account fields as SQL columns

Column types are inferred from Anchor IDL types through the schema mapper.

## How It Meets The Task Requirements

### 1. Dynamic Schema And Decoding

- The indexer reads the Anchor IDL at startup and generates Postgres tables for every instruction and every account type.
- No manual per-program table definitions are required.
- Instruction data is decoded using Anchor coder discriminators.
- Writable program-owned accounts touched by a transaction are fetched, decoded, and stored as account snapshots.

Relevant files:

- `src/modules/schema/services/schema.service.ts`
- `src/modules/indexer/services/instruction-decode.service.ts`
- `src/modules/indexer/services/account-snapshot.service.ts`

### 2. Indexing Modes

- `INDEXER_MODE=realtime`
  - loads the last processed slot from Postgres
  - backfills from checkpoint to current RPC tip
  - then subscribes to new logs over WebSocket
- `INDEXER_MODE=backfill` with slot range
  - uses `BACKFILL_SLOT_FROM` and `BACKFILL_SLOT_TO`
- `INDEXER_MODE=backfill` with explicit signatures
  - uses `BACKFILL_SIGNATURES`

Cold start behavior is implemented in realtime mode by calling backfill before opening the live subscription loop.

Relevant files:

- `src/modules/indexer/services/indexer-runtime.service.ts`
- `src/modules/indexer/services/realtime.service.ts`
- `src/modules/indexer/services/backfill.service.ts`

### 3. Reliability

- Exponential backoff is implemented for RPC calls in the Solana adapter.
- Failed RPC calls are retried up to the configured attempt limit.
- The indexer writes decoded instructions, decoded accounts, and checkpoint updates in a single DB transaction.
- Nest shutdown hooks abort the running indexer loop and close subscriptions/DB resources cleanly.

Relevant files:

- `src/infrastructure/solana/web3js/solana-client.adapter.ts`
- `src/modules/indexer/services/transaction-processor.service.ts`
- `src/modules/persistence/services/persistence.service.ts`

### 4. Advanced API

The API supports:

- multi-parameter filtering
- slot range filters
- signer and transaction filters for instructions
- latest-per-account queries
- aggregation metrics: `count`, `sum`, `avg`, `min`, `max`
- grouped aggregation by signer
- basic program statistics over indexed instructions and accounts

Relevant files:

- `src/modules/api/controllers/instructions.controller.ts`
- `src/modules/api/controllers/accounts.controller.ts`
- `src/modules/api/controllers/stats.controller.ts`
- `src/modules/query/services/query.service.ts`

## Setup

### Prerequisites

- Node.js 20+
- pnpm 10+
- Docker and Docker Compose
- a Solana RPC URL
- a Solana WebSocket URL

### Environment

Create `.env` from the example:

```bash
cp .env.example .env
```

Current example variables:

```env
SOLANA_RPC_URL=https://api.mainnet-beta.solana.com
SOLANA_WEBSOCKET_URL=wss://api.mainnet-beta.solana.com
APP_PORT=3000
INDEXER_MODE=realtime
PROGRAM_IDL_PATH=/app/idl.json
```

The app also uses:

- `APP_MODE=api|indexer`
- `DATABASE_URL=postgres://postgres:postgres@localhost:5432/indexer`
- `BACKFILL_SLOT_FROM=<slot>`
- `BACKFILL_SLOT_TO=<slot>`
- `BACKFILL_SIGNATURES=<sig1,sig2,...>`
- `LOG_LEVEL=info`

Notes:

- `PROGRAM_IDL_PATH` must point to an Anchor IDL JSON file.
- `BACKFILL_SIGNATURES` cannot be combined with slot-range backfill variables.
- when `INDEXER_MODE=realtime`, backfill-only variables must not be set.

## Running

### Option 1: Docker Compose

Start Postgres and the application container:

```bash
docker compose up --build
```

This boots:

- Postgres 16
- the application container

By default the container runs `APP_MODE=api`, so for a full local setup you usually run two app processes:

1. one API runtime
2. one indexer runtime

Example:

```bash
docker compose up -d postgres
pnpm install
DATABASE_URL=postgres://postgres:postgres@localhost:5432/indexer APP_MODE=indexer pnpm start:indexer
DATABASE_URL=postgres://postgres:postgres@localhost:5432/indexer APP_MODE=api pnpm start:api
```

### Option 2: Local Development

Install dependencies:

```bash
pnpm install
```

Run migrations manually if needed:

```bash
DATABASE_URL=postgres://postgres:postgres@localhost:5432/indexer pnpm db:migrate
```

Start the API:

```bash
APP_MODE=api \
DATABASE_URL=postgres://postgres:postgres@localhost:5432/indexer \
PROGRAM_IDL_PATH=./idl.json \
SOLANA_RPC_URL=https://api.mainnet-beta.solana.com \
SOLANA_WEBSOCKET_URL=wss://api.mainnet-beta.solana.com \
pnpm start:api
```

Start the indexer in realtime mode:

```bash
APP_MODE=indexer \
INDEXER_MODE=realtime \
DATABASE_URL=postgres://postgres:postgres@localhost:5432/indexer \
PROGRAM_IDL_PATH=./idl.json \
SOLANA_RPC_URL=https://api.mainnet-beta.solana.com \
SOLANA_WEBSOCKET_URL=wss://api.mainnet-beta.solana.com \
pnpm start:indexer
```

Start the indexer in slot-range backfill mode:

```bash
APP_MODE=indexer \
INDEXER_MODE=backfill \
BACKFILL_SLOT_FROM=330000000 \
BACKFILL_SLOT_TO=330000500 \
DATABASE_URL=postgres://postgres:postgres@localhost:5432/indexer \
PROGRAM_IDL_PATH=./idl.json \
SOLANA_RPC_URL=https://api.mainnet-beta.solana.com \
SOLANA_WEBSOCKET_URL=wss://api.mainnet-beta.solana.com \
pnpm start:indexer
```

Start the indexer from explicit signatures:

```bash
APP_MODE=indexer \
INDEXER_MODE=backfill \
BACKFILL_SIGNATURES=<sig1>,<sig2> \
DATABASE_URL=postgres://postgres:postgres@localhost:5432/indexer \
PROGRAM_IDL_PATH=./idl.json \
SOLANA_RPC_URL=https://api.mainnet-beta.solana.com \
SOLANA_WEBSOCKET_URL=wss://api.mainnet-beta.solana.com \
pnpm start:indexer
```

## API

Base URL:

```text
http://localhost:3000
```

Basic endpoints:

- `GET /`
- `GET /health`
- `GET /api/v1/stats`
- `GET /api/v1/instructions/:name`
- `GET /api/v1/instructions/:name/aggregate`
- `GET /api/v1/accounts/:name`
- `GET /api/v1/accounts/:name/latest`

### Query Parameters

Instruction list endpoint supports:

- `limit`
- `order=asc|desc`
- `fromSlot`
- `toSlot`
- `signer`
- `txSignature`
- dynamic field filters in the form `<field>_<op>=<value>`

Supported filter operators:

- `_eq`
- `_gte`
- `_lte`

Account list endpoint supports:

- `limit`
- `order=asc|desc`
- `fromSlot`
- `toSlot`
- `pubkey`
- dynamic field filters in the form `<field>_<op>=<value>`

Aggregate endpoint supports:

- `metric=count|sum|avg|min|max`
- `field=<numeric_field>` for non-count aggregations
- `groupBy=signer`
- the same slot/signer/signature/dynamic filters as list queries

## Example API Queries

Examples below use generic entity names. Replace them with actual instruction and account names from the IDL you load at runtime.

### Health

```bash
curl http://localhost:3000/health
```

### Program Statistics

```bash
curl http://localhost:3000/api/v1/stats
```

Returns counts and latest indexed slot for every generated instruction/account table.

### List Instruction Rows

Fetch recent instruction rows:

```bash
curl "http://localhost:3000/api/v1/instructions/transfer?limit=20&order=desc"
```

Filter by multiple parameters at once:

```bash
curl "http://localhost:3000/api/v1/instructions/transfer?fromSlot=330000000&toSlot=330100000&signer=Fh8...Example&amount_gte=1000000"
```

Filter by transaction signature:

```bash
curl "http://localhost:3000/api/v1/instructions/transfer?txSignature=5Sx...Example"
```

### Aggregate Instruction Rows

Count instruction calls:

```bash
curl "http://localhost:3000/api/v1/instructions/transfer/aggregate?metric=count"
```

Sum a numeric argument over a slot range:

```bash
curl "http://localhost:3000/api/v1/instructions/transfer/aggregate?metric=sum&field=amount&fromSlot=330000000&toSlot=330100000"
```

Group by signer:

```bash
curl "http://localhost:3000/api/v1/instructions/transfer/aggregate?metric=count&groupBy=signer"
```

### List Account Snapshots

Fetch all decoded snapshots for one account type:

```bash
curl "http://localhost:3000/api/v1/accounts/Position?limit=20&order=desc"
```

Filter account snapshots by pubkey and decoded fields:

```bash
curl "http://localhost:3000/api/v1/accounts/Config?pubkey=7abc...Example&fee_rate_gte=1000"
```

### Latest Snapshot Per Account

Fetch only the newest row per account pubkey:

```bash
curl "http://localhost:3000/api/v1/accounts/Position/latest?limit=50"
```

## Key Architectural Decisions And Trade-Offs

### Dynamic SQL Tables Instead Of JSON Blobs

Decision:

- store decoded instruction args and account fields in generated relational tables

Why:

- makes filtering and aggregation straightforward
- keeps the API generic without per-program custom code
- gives better ergonomics for SQL consumers

Trade-off:

- IDL changes can imply schema drift and more operational complexity than storing raw JSON only

### Single-Program Runtime Per Process

Decision:

- each runtime instance loads one IDL and indexes one program

Why:

- simplifies metadata, discriminator maps, dynamic schema generation, and checkpointing
- keeps the runtime scope clean and predictable

Trade-off:

- multi-program indexing would require orchestration across multiple runtime instances or a higher-level scheduler

### Decode Writable Accounts Touched By Program Instructions

Decision:

- when a program instruction is processed, the runtime fetches writable program-owned accounts and stores decoded snapshots

Why:

- satisfies the requirement to index account state without scanning the entire account space
- ties state snapshots directly to transaction processing

Trade-off:

- captures accounts touched by processed transactions, not a full historical snapshot of every account at every slot

### Checkpoint In The Same Transaction As Writes

Decision:

- checkpoint advancement happens in the same database transaction as instruction/account inserts

Why:

- prevents the indexer from acknowledging progress without persisting the corresponding decoded rows

Trade-off:

- transaction scope is broader, so a write failure forces the whole unit of work to retry on the next run

### Poll-Then-Subscribe Realtime Flow

Decision:

- realtime mode backfills to tip first, then opens the live WebSocket log subscription

Why:

- gives deterministic cold-start recovery
- avoids missing transactions after downtime

Trade-off:

- there is extra complexity around duplicate prevention and subscription lifecycle management

## Logging And Operations

- logging is structured through Pino
- RPC retries are logged with delay and attempt count
- shutdown hooks are enabled in Nest
- the Solana adapter unregisters log subscriptions on teardown

## Validation

The repository includes a test suite under `test/`, including integration and component coverage.

Useful commands:

```bash
pnpm build
pnpm test
```
