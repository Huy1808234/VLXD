# Supabase Rules

- Expected project ref: `YOUR_PROJECT_REF`.
- Environment: `development`.
- Automatically deploy safe changes; require approval for destructive changes.
- Store schema changes in `supabase/migrations/`.
- Create forward migrations; never edit an applied migration.
- Never make untracked remote schema changes.
- Keep Supabase access in services or repositories, not UI components.
- New API-accessible tables require appropriate RLS and policies.
- Never expose passwords, tokens, user data, or `service_role` keys.
- Verify the linked project matches the expected project ref before remote operations.

When migrations change:

1. Inspect the migration and affected queries.
2. Run relevant local checks.
3. Run `npx supabase db push --dry-run`.
4. If safe and the target matches, run `npx supabase db push`.
5. Verify and report the result.

When an Edge Function changes, test it and deploy only that function.

Require approval for `DROP`, `TRUNCATE`, destructive data updates, unsafe type changes, `NOT NULL` without backfill, weakened RLS, irreversible transformations, or large locking migrations.

Never run remote reset, production seed push, migration repair, resource deletion, or commands targeting another project without explicit approval.