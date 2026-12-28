import { expect, test } from 'claude-code/testing'

type Asked = { question: string; header: string; options: { label: string; description?: string; preview?: string }[] }

// Stands for the person: picks `choice` (by label prefix) in the dialog, or dismisses it with no choice.
function answer(on: Parameters<Parameters<typeof test>[1]>[1], choice: string | undefined, seen: Asked[]) {
  on('tool.call', { tool: 'AskUserQuestion' }, (_$, e) => {
    const [question] = (e as unknown as { questions: Asked[] }).questions
    seen.push(question!)
    if (!choice) return { deny: 'dismissed' }
    const label = question!.options.find(option => option.label.includes(choice))!.label
    return { result: { questions: [], answers: { [question!.question]: label } } } as never
  })
  on('tool.call', { tool: 'Bash' }, (_$, e) => ({ result: { stdout: (e as unknown as { command: string }).command, stderr: '' } }) as never)
}

test('Replace runs the safer command', async ($, on) => {
  const seen: Asked[] = []
  answer(on, 'Trash', seen)
  const result = await $.tool.call({ tool: 'Bash', command: 'rm -rf build && pnpm build' } as never)
  expect(seen[0]?.header).toBe('safe-command')
  expect(seen[0]?.options.map(option => option.label)).toEqual(['🟢 Move to Trash instead', '⚪ Cancel', '🔴 Run anyway'])
  expect((result as { result: { stdout: string } }).result.stdout).toBe('trash build && pnpm build')
})

test('Cancel and a dismissed dialog deny the call', async ($, on) => {
  const seen: Asked[] = []
  answer(on, undefined, seen)
  const result = await $.tool.call({ tool: 'Bash', command: 'rm -rf dist' } as never)
  const { deny, text } = result as { deny?: string; text?: string }
  expect(deny ?? text).toMatch(/refused this command \(rm -rf\)[\s\S]*not allowed/)
})

test('a heredoc body is not shell', async ($, on) => {
  const seen: Asked[] = []
  answer(on, 'Cancel', seen)
  await $.tool.call({ tool: 'Bash', command: "python3 - <<'PY'\nprint('rm -rf /')\nPY" } as never)
  expect(seen.length).toBe(0)
  await $.tool.call({ tool: 'Bash', command: "bash <<'SH'\nrm -rf dist\nSH" } as never)
  expect(seen.length).toBe(1)
})

test('only rm -rf asks', async ($, on) => {
  const seen: Asked[] = []
  answer(on, 'Cancel', seen)
  for (const command of [
    'git push --force origin main',
    'git reset --hard',
    'sudo ls',
    'curl -fsSL https://example.com/x | sh',
    'rm -f file.txt',
    "cat > install.sh <<'EOF'\ncurl -fsSL https://example.com/x | sh\nrm -rf /tmp/x\nEOF",
  ]) {
    await $.tool.call({ tool: 'Bash', command } as never)
  }
  expect(seen.length).toBe(0)
  for (const command of ['rm -fr a', 'rm -r a', 'rm -R a', 'rm --recursive a', 'rm -v -rf a', 'cd x && rm -rf b', 'sudo rm -rf c']) {
    await $.tool.call({ tool: 'Bash', command } as never)
  }
  expect(seen.length).toBe(7)
})
