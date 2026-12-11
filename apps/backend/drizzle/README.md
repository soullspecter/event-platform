# Drizzle schema

`schema/index.ts` mirrors the existing `updated_dump_database.sql` structure (29 tables).
It is a code representation of the current database, not a migration. Do not run `drizzle-kit push`
against the existing Supabase database as part of this setup.

Use `DATABASE_URL` for Drizzle Kit introspection and migration commands. Keep credentials out of source control.

The schema is an initial baseline generated from the supplied dump. Before creating migrations, compare it with a fresh dump of the actual database, especially defaults, partial indexes, check constraints and foreign keys.
