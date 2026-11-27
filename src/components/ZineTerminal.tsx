import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import {
  emailAddress,
  resumeFile,
  myWork,
  experienceCards,
  education,
  socialLinks,
} from '../data'
import WebThreads from './reactbits/WebThreads'

type TermLine = {
  type: 'cmd' | 'out'
  text: ReactNode
}

const link = (href: string, label: string) => (
  <a href={href} target="_blank" rel="noopener noreferrer" className="term-link">
    {label}
  </a>
)

/* ---------------- COMMANDS ---------------- */

type Command = {
  command: string
  description: string
  aliases?: string[]
  hidden?: boolean
  run: (args: string[], history: string[]) => ReactNode[]
}

const COMMANDS: Command[] = [
  {
    command: 'help',
    description: 'list commands',
    run: () => [
      'Available commands:',
      ...COMMANDS.filter(c => !c.hidden).map(c =>
        `  ${c.command.padEnd(11)} ${c.description}${c.aliases ? ` (also: ${c.aliases.join(', ')})` : ''}`
      ),
      '',
      'tip: ↑/↓ for history, Tab to complete',
    ],
  },
  {
    command: 'about',
    description: 'a short intro',
    run: () => [
      'Hem Upadhyay — DevOps / Cloud Engineer based in India.',
      `${experienceCards.length} roles so far, currently ${experienceCards[0].role} at ${experienceCards[0].company}.`,
      'I build CI/CD pipelines, run AWS infra with Terraform, wire up',
      'Prometheus + Grafana monitoring, and automate the boring bits in Python.',
      '',
      'try `experience`, `projects` or `skills`',
    ],
  },
  {
    command: 'whoami',
    description: 'who is this',
    run: () => ['Hem Upadhyay · DevOps Engineer · Hyderabad, IN'],
  },
  {
    command: 'skills',
    description: 'tech stack',
    aliases: ['stack'],
    run: () => [
      'cloud    · aws (ec2, ecs, lambda, s3, iam, vpc, cloudwatch, dynamodb)',
      'iac      · terraform',
      'ci/cd    · github actions, devsecops pipelines',
      'devops   · docker, linux, bash, nginx',
      'observe  · prometheus, grafana, cloudwatch alerts',
      'code     · python, fastapi',
    ],
  },
  {
    command: 'experience',
    description: 'where I have worked',
    aliases: ['exp', 'work'],
    run: () =>
      experienceCards.flatMap((e, i) => [
        ...(i ? [''] : []),
        <><span className="term-c">{e.role}</span> @ {e.company} · {e.period}</>,
        <span className="term-muted">{e.location}</span>,
        ...e.bullets.map(b => `  - ${b}`),
      ]),
  },
  {
    command: 'projects',
    description: 'things I have built',
    run: () =>
      myWork.flatMap((p, i) => [
        ...(i ? [''] : []),
        <><span className="term-c">{p.title}</span>{p.url && <> → {link(p.url, p.url.replace(/^https?:\/\//, ''))}</>}</>,
        `  ${p.description}`,
      ]),
  },
  {
    command: 'education',
    description: 'degree',
    run: () =>
      education.flatMap(e => [
        <><span className="term-c">{e.title}</span></>,
        `${e.institution} · ${e.period} · ${e.loc}`,
        `  ${e.description}`,
      ]),
  },
  {
    command: 'contact',
    description: 'how to reach me',
    aliases: ['socials'],
    run: () => [
      <>{'email'.padEnd(9)}· {link(`mailto:${emailAddress}`, emailAddress)}</>,
      ...socialLinks.map(s => <>{s.label.toLowerCase().padEnd(9)}· {link(s.href, s.href.replace(/^https?:\/\//, ''))}</>),
    ],
  },
  {
    command: 'resume',
    description: 'open my resume (pdf)',
    aliases: ['cv'],
    run: () => [link(resumeFile, 'open resume.pdf ↗')],
  },
  {
    command: 'neofetch',
    description: 'system summary',
    run: () => {
      const info: [string, string][] = [
        ['os', 'HemOS (portfolio edition)'],
        ['host', 'hemupadhyay26.github.io'],
        ['role', `${experienceCards[0].role} @ ${experienceCards[0].company}`],
        ['uptime', '3+ yrs in devops'],
        ['shell', 'zsh · bash · python'],
        ['cloud', 'aws + terraform'],
        ['ci/cd', 'github actions'],
        ['monitor', 'prometheus · grafana'],
        ['projects', `${myWork.length} shipped`],
      ]
      const art = ['  _   _ ', ' | | | |', ' | |_| |', ' |  _  |', ' |_| |_|', '        ']
      return info.map(([k, v], i) => (
        <><span className="term-p">{(art[i] ?? '').padEnd(10)}</span><span className="term-c">{k.padEnd(9)}</span>{v}</>
      ))
    },
  },
  {
    command: 'ls',
    description: 'list files',
    run: () => ['about.txt  experience/  projects/  skills.md  education.txt  contact.txt  resume.pdf'],
  },
  {
    command: 'pwd',
    description: 'where am i',
    run: () => ['/home/ubuntu/hemupadhyay'],
  },
  {
    command: 'echo',
    description: 'print text',
    run: args => [args.join(' ')],
  },
  {
    command: 'date',
    description: 'current date',
    run: () => [new Date().toString()],
  },
  {
    command: 'history',
    description: 'past commands',
    run: (_, history) => [...history].reverse().map((h, i) => `${String(i + 1).padStart(4)}  ${h}`),
  },
  {
    command: 'clear',
    description: 'clear terminal',
    run: () => [],
  },
  {
    command: 'sudo',
    description: '',
    hidden: true,
    run: () => ['hem is not in the sudoers file. This incident will be reported. 🚨'],
  },
  {
    command: 'rm',
    description: '',
    hidden: true,
    run: args => [args.includes('-rf') ? 'nice try. prod is safe. 🙂' : 'rm: permission denied'],
  },
  {
    command: 'exit',
    description: '',
    hidden: true,
    run: () => ['there is no escape. try `help` instead.'],
  },
]

const ALL_NAMES = COMMANDS.flatMap(c => [c.command, ...(c.aliases ?? [])])

/* ---------------- INIT ---------------- */

const INIT_LINES: TermLine[] = [
  { type: 'cmd', text: 'whoami' },
  { type: 'out', text: 'Hem Upadhyay · DevOps Engineer · 3+ yrs' },
  { type: 'out', text: 'type `help` to see what this shell can do' },
]

/* ---------------- COMMAND ENGINE ---------------- */

function runCmd(cmd: string, history: string[]): TermLine[] {
  const [rawBase = '', ...args] = cmd.trim().split(/\s+/)
  const base = rawBase.toLowerCase()
  const echo: TermLine = { type: 'cmd', text: cmd }

  if (!base) return [echo]

  const found = COMMANDS.find(c => c.command === base || c.aliases?.includes(base))
  const out = found
    ? found.run(args, history)
    : [`command not found: ${base}. try \`help\``]

  return [echo, ...out.map(text => ({ type: 'out' as const, text }))]
}

const isClear = (cmd: string) => cmd.trim().toLowerCase() === 'clear'

/* ---------------- COMPONENT ---------------- */

export function ZineTerminal() {
  const [lines, setLines] = useState<TermLine[]>(INIT_LINES)
  const [buffer, setBuffer] = useState('')
  const [focused, setFocused] = useState(false)

  const [cmdHistory, setCmdHistory] = useState<string[]>([])
  const [cmdIndex, setCmdIndex] = useState(-1)

  const bodyRef = useRef<HTMLDivElement>(null)
  const mobileInputRef = useRef<HTMLInputElement>(null)

  /* scroll */
  useEffect(() => {
    if (bodyRef.current) {
      bodyRef.current.scrollTop = bodyRef.current.scrollHeight
    }
  }, [lines])

  /* focus */
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const inside = (e.target as Element).closest('.term')
      setFocused(!!inside)
    }
    document.addEventListener('click', onClick)
    return () => document.removeEventListener('click', onClick)
  }, [])

  /* keyboard handler */
  useEffect(() => {
    if (!focused) return

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter') {
        e.preventDefault()

        const result = runCmd(buffer, cmdHistory)

        if (isClear(buffer)) {
          setLines([])
          setBuffer('')
          return
        }

        setLines(prev => [...prev, ...result])

        if (buffer.trim()) {
          setCmdHistory(prev => [buffer, ...prev])
        }

        setCmdIndex(-1)
        setBuffer('')
      }

      else if (e.key === 'Backspace') {
        e.preventDefault()
        setBuffer(b => b.slice(0, -1))
      }

      else if (e.key === 'ArrowUp') {
        e.preventDefault()
        const next = Math.min(cmdIndex + 1, cmdHistory.length - 1)
        setCmdIndex(next)
        setBuffer(cmdHistory[next] ?? '')
      }

      else if (e.key === 'ArrowDown') {
        e.preventDefault()
        const next = Math.max(cmdIndex - 1, -1)
        setCmdIndex(next)
        setBuffer(next === -1 ? '' : cmdHistory[next])
      }

      else if (e.key === 'Tab') {
        e.preventDefault()

        const partial = buffer.toLowerCase()
        const matches = partial ? ALL_NAMES.filter(c => c.startsWith(partial)) : []

        if (matches.length === 1) {
          setBuffer(matches[0])
        } else if (matches.length > 1) {
          setLines(prev => [
            ...prev,
            { type: 'out', text: matches.join('  ') },
          ])
        }
      }

      else if (e.key.length === 1 && !e.metaKey && !e.ctrlKey) {
        e.preventDefault()
        setBuffer(b => b + e.key)
      }
    }

    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [focused, buffer, cmdHistory, cmdIndex])

  /* mobile submit */
  function submitMobile(val: string) {
    const result = runCmd(val, cmdHistory)

    if (isClear(val)) {
      setLines([])
      setBuffer('')
      return
    }

    setLines(prev => [...prev, ...result])

    if (val.trim()) {
      setCmdHistory(prev => [val, ...prev])
    }

    setCmdIndex(-1)
    setBuffer('')
    if (mobileInputRef.current) mobileInputRef.current.value = ''
  }

  return (
    <section className="term-sec" id="terminal">
      <div className="term-sec-bg" aria-hidden="true">
        <WebThreads
          color1="#1f0f0f"
          color2="#ff3c28"
          color3="#f5efe8"
          threadCount={5}
          frequency={4}
          spread={0.14}
          thickness={1.2}
          brightness={0.65}
          opacity={0.45}
          fanMode="center"
          grain={false}
          mouseInteraction={false}
        />
      </div>

      <div className="term-head">
        <h2>Talk to the <em>shell.</em></h2>
        <div className="meta">try `help`</div>
      </div>

      <div className="term" style={{ maxWidth: '900px', margin: '0 auto' }}>
        <div className="bar">
          <span className="d" /><span className="d" /><span className="d" />
          <span className="ti">hem@portfolio ~ — zsh</span>
        </div>

        <div className="term-body" ref={bodyRef}>
          {lines.map((line, i) =>
            line.type === 'cmd' ? (
              <span key={i} className="term-line">
                <span className="term-p">hem@portfolio</span>{' '}
                <span className="term-k">~</span> ${' '}
                <span className="term-c">{line.text}</span>
              </span>
            ) : (
              <span key={i} className="term-line">{line.text || '\u00a0'}</span>
            )
          )}

          <span className="term-line term-muted term-live">
            — {focused ? 'type a command' : 'click to focus, then type `help`'} —
          </span>

          <span className="term-line term-live">
            <span className="term-p">hem@portfolio</span>{' '}
            <span className="term-k">~</span> ${' '}
            <span className="term-c">{buffer}</span>
            <span className="term-caret" />
          </span>
        </div>

        {/* Mobile */}
        <div className="term-mobile-input">
          <span className="term-p">hem@portfolio</span>
          <span className="term-k">~</span>
          <span>$</span>
          <input
            ref={mobileInputRef}
            type="text"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            placeholder="type a command…"
            onChange={e => setBuffer(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter') {
                e.preventDefault()
                submitMobile(buffer)
              }
            }}
          />
          <button onClick={() => submitMobile(buffer)}>↵</button>
        </div>
      </div>
    </section>
  )
}