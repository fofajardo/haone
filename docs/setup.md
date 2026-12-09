# Local Development Setup

## Prerequisites

- [Node.js](https://nodejs.org/)
- [pnpm](https://pnpm.io/)
- [Docker](https://www.docker.com/) (for running Supabase locally)

## Application Setup

1. Clone the repository and install dependencies:
   ```bash
   git clone https://github.com/fofajardo/haone.git
   cd haone
   pnpm install
   ```
2. Copy `.env.example` to `.env` and fill in the required keys.
3. For private configuration and custom modules, see [`src-private-example/`](../src-private-example).
4. Start the dev server:
   ```bash
   pnpm dev
   ```

## Local Supabase Setup

1. Make sure Docker is running.
2. In `supabase/`, copy `seed_sample.sql` to `seed.sql` and replace `<REPLACE THIS WITH EMAIL>` with the Google account email you will sign in with. Never commit `seed.sql`.
3. Start the local Supabase stack from the `supabase/` directory:
   ```bash
   cd supabase
   pnpm supabase start
   ```
4. Copy the local Supabase URL and anon key printed by `supabase start` into your `.env` file.

## Working with Migrations

- Create a new migration when changing tables, views, functions, or RLS policies:
  ```bash
  pnpm supabase migration new <name>
  ```
- Apply pending migrations and re-run `seed.sql` cleanly:
  ```bash
  pnpm supabase db reset
  ```

## Useful Scripts

- `pnpm dev` — start the local dev server.
- `pnpm check` — run `svelte-kit sync` and `svelte-check`.
- `pnpm lint` — check formatting with Prettier.
- `pnpm format` — format files with Prettier.
