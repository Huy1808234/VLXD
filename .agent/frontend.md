# Frontend Rules

- Browser warnings, hydration errors, deprecated APIs, and uncaught console errors are defects.
- Exercise the affected frontend flow and inspect the browser console when possible.
- Keep pages focused on composition. Put reusable UI in components, stateful behavior in hooks, API access in services, and shared types in type files.
- Split components containing independent sections, unrelated state, multiple workflows, or testable business logic.
- Do not create meaningless wrapper files merely to reduce file length.
- List keys must be unique and stable; never use indexes or generated values for dynamic lists.
- Pass `key` directly; never spread an object containing `key`.
- For `Form.List`, destructure `{ key, name, ...rest }`, use `key` on the row and `name` for field paths. Never use `<Form.Item {...field}>`.
- Every `Form.useForm()` instance must connect to a mounted `<Form form={form}>`.
- Use APIs supported by the installed version; use `Space.orientation`, not deprecated `direction`.
- Never suppress console warnings, disable Strict Mode, or add random keys to hide problems.