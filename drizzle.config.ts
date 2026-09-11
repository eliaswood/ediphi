import { defineConfig } from 'drizzle-kit'

// Push-only workflow: `drizzle-kit push` syncs server/schema.ts straight into the
// SQLite file. No migration files, no generate step — just edit the schema and push.
export default defineConfig({
  dialect: 'sqlite',
  schema: './server/schema.ts',
  dbCredentials: {
    url: './app.db',
  },
})
