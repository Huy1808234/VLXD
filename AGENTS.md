# Project Rules

- Follow existing architecture, conventions, scripts, and dependencies.
- Keep modules focused; do not combine UI, business logic, and data access in one large file.
- Avoid unrelated refactoring and unnecessary abstractions.
- No fake implementations, unfinished TODOs, debug logs, hardcoded secrets, ignored errors, unsafe `any`, or weakened security.
- Validate external input and preserve existing behavior unless the task requires a change.
- Before completion, run the smallest relevant checks and inspect the final diff.
- Never claim a check or deployment passed unless it actually ran.

## Scoped Rules

- For React, Next.js, or Ant Design work, read `.agent/frontend.md`.
- For database, migration, Supabase, or Edge Function work, read `.agent/supabase.md`.
- If a task touches both scopes, read both files.
- Otherwise, do not read unrelated scoped rules.