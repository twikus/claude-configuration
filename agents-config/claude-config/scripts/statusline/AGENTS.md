# Claude Code status line

Use Bun for runtime, installation, scripts and tests. Prefer Bun APIs, verify any extra dependency, and follow strict TypeScript, camelCase and Biome.

- Keep `statusline.config.json`, `statusline.config.ts` and `src/commands/interactive-config.ts` in sync. After config edits run `bun run config` and verify the demo.
- Add metrics through `lib/types.ts` and a fetcher in `lib/`. Wire them in `index.ts`. Keep colors and formatting in `lib/formatters.ts` and layout in `buildFirstLine()` and `buildSecondLine()`.
- For context, use the latest valid main-chain transcript entry, skipping sidechains and API errors. Sum input, cache-read and cache-creation tokens. Preserve staged and unstaged Git changes, five-hour usage and reset time.
- Use Claude Code OAuth from Keychain on macOS for usage limits. Keep the status line under 500 ms in normal operation. Missing transcripts yield zero usage, Git failures show `no-git` and OAuth or API failures hide limits without interrupting Claude.

## Development

### Testing

```bash
# Run test with fixture
bun run test

# Use custom fixture
bun run test fixtures/custom.json

# Manual test
echo '{ ... }' | bun run start
```
