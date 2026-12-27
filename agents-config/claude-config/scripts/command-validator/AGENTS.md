# Command validator

The Claude Code PreToolUse hook checks shell commands before execution. Use Bun exclusively, strict TypeScript, ESM and Biome.

- Run `bun test` before changes and after every edit. Add a failing case in `src/__tests__/validator.test.ts`, fix one case at a time and require the entire suite to pass before committing.
- Keep policy in `src/lib/security-rules.ts` and matching logic in `src/lib/validator.ts`. Cover ordinary commands, dangerous operations, protected paths, command chains and malicious patterns. Preserve existing safeguards.
- Use `bun install`, `bun run lint`, `bun run format` and `bunx tsc --noEmit`. The entry point is `bun src/cli.ts`.
