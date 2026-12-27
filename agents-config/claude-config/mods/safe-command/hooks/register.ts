import type { Register } from 'claude-code'

type Rule = {
  label: string
  pattern: RegExp
  safer?: (command: string) => string
  // What the safer command does, as the Replace option's label.
  replaceLabel?: string
}

type Dialog = { command: string; safer?: string; replaceLabel?: string; risk: string }

const HEADER = 'safe-command'
const RUN = '🔴 Run anyway'
const CANCEL = '⚪ Cancel'

// $.ui.ask only takes labels: the AskUserQuestion render hook adds each option's description and preview.
const dialogs = new Map<string, Dialog>()

// Start of a shell command: line start, or after ; && || | ( or a newline.
const START = String.raw`(^|[;&|(\n]\s*)`
// rm with a recursive flag: -rf, -fr, -r, -R, --recursive, flags in any order.
const RM_RECURSIVE = new RegExp(
  `${START}(?:sudo\\s+)?rm\\s+((?:-{1,2}[\\w-]+\\s+)*(?:-[a-zA-Z]*[rR][a-zA-Z]*|--recursive)\\s+(?:-{1,2}[\\w-]+\\s+)*)`,
  'g',
)

// Only rm -rf is guarded: everything else runs without a question.
const RULES: Rule[] = [
  {
    label: 'rm -rf',
    replaceLabel: 'Move to Trash instead',
    pattern: RM_RECURSIVE,
    safer: command => command.replace(RM_RECURSIVE, '$1trash '),
  },
]

const HEREDOC = /<<-?\s*(['"]?)(\w+)\1/
const SHELL_BEFORE_HEREDOC = /(^|[\s;&|(])(ba|z|da)?sh(?![\w.])[^<]*<</

// A heredoc's body is data (a script for python, a file for cat), not shell: drop it before matching,
// unless the heredoc feeds a shell.
function shellText(command: string) {
  const kept: string[] = []
  let delimiter: string | undefined
  for (const line of command.split('\n')) {
    if (delimiter) {
      if (line.trim() === delimiter) delimiter = undefined
      continue
    }
    kept.push(line)
    const heredoc = HEREDOC.exec(line)
    if (heredoc && !SHELL_BEFORE_HEREDOC.test(line)) delimiter = heredoc[2]
  }
  return kept.join('\n')
}

function matching(command: string) {
  const text = shellText(command)
  return RULES.filter(rule => {
    rule.pattern.lastIndex = 0
    return rule.pattern.test(text)
  })
}

function saferCommand(command: string, rules: Rule[]) {
  if (!rules.every(rule => rule.safer)) return undefined
  const safer = rules.reduce((current, rule) => rule.safer!(current), command)
  return safer === command ? undefined : safer
}

function replaceLabelOf(rules: Rule[]) {
  const [only] = rules
  return `🟢 ${rules.length === 1 && only?.replaceLabel ? only.replaceLabel : 'Use the safer command'}`
}

function shorten(text: string, max = 300) {
  return text.length > max ? `${text.slice(0, max)}…` : text
}

// First line only, home folder as ~, so the question stays one readable line.
function oneLine(command: string, max = 90) {
  const [first = ''] = command.split('\n')
  const short = first.replace(/\/(Users|home)\/[^/\s]+/g, '~')
  return shorten(short, max) + (command.includes('\n') && short.length <= max ? ' …' : '')
}

function refusal(command: string, labels: string, note?: string) {
  return [
    `safe-command: the user refused this command (${labels}). It did not run.`,
    `Refused command: ${shorten(command)}`,
    note ? `User note: ${note}` : '',
    'You are not allowed to do this. Do not retry it or work around it with an equivalent command: continue the task without it, or ask the user how to proceed.',
  ]
    .filter(Boolean)
    .join('\n')
}

function fence(lang: string, body: string) {
  return `\`\`\`${lang}\n${body}\n\`\`\``
}

// What each option of the safe-command dialog runs: the command in red, its safer twin in green.
function describe(dialog: Dialog, options: { label: string }[]) {
  return options.map(option => {
    if (dialog.safer && option.label === dialog.replaceLabel) {
      return {
        ...option,
        description: `Runs: ${oneLine(dialog.safer, 140)}`,
        preview: fence('diff', `- ${dialog.command}\n+ ${dialog.safer}`),
      }
    }
    if (option.label === RUN) {
      return {
        ...option,
        description: `Runs ${dialog.risk} exactly as written. Cannot be undone.`,
        preview: fence('diff', `- ${dialog.command}`),
      }
    }
    if (option.label === CANCEL) {
      return { ...option, description: 'Runs nothing. Claude is told it is not allowed and moves on.' }
    }
    return { description: '', ...option }
  })
}

export const register: Register = on => {
  on('ui.render', { component: 'AskUserQuestion' }, ($, e, next) => {
    const questions = e.props.questions as { question: string; header: string; options: { label: string }[] }[]
    const [first] = questions
    const dialog = first?.header === HEADER ? dialogs.get(first.question) : undefined
    if (!first || !dialog) return next(e)
    return next({ ...e, props: { ...e.props, questions: [{ ...first, options: describe(dialog, first.options) }] } })
  })

  on('tool.call', { tool: 'Bash' }, async ($, e, next) => {
    const rules = matching(e.command)
    if (rules.length === 0) return next(e)

    const labels = rules.map(rule => rule.label).join(', ')
    const safer = saferCommand(e.command, rules)
    const replaceLabel = safer ? replaceLabelOf(rules) : undefined
    const question = `⚠️ ${labels}: run \`${oneLine(e.command)}\`?`
    dialogs.set(question, { command: shorten(e.command), safer: safer && shorten(safer), replaceLabel, risk: labels })

    let answer: string
    try {
      answer = await $.ui.ask(question, {
        header: HEADER,
        options: replaceLabel ? [replaceLabel, CANCEL, RUN] : [CANCEL, RUN],
      })
    } catch {
      return { deny: refusal(e.command, labels) }
    } finally {
      dialogs.delete(question)
    }

    if (answer === RUN) return next(e)
    if (answer === replaceLabel && safer) {
      $.ui.toast(`Replaced: ${oneLine(safer, 80)}`)
      return next({ ...e, command: safer })
    }
    return { deny: refusal(e.command, labels, answer === CANCEL ? undefined : answer) }
  })
}
