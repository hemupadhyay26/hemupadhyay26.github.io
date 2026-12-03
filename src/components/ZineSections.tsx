import { useEffect, useRef, useSyncExternalStore } from 'react'
import { experienceCards, education, emailAddress, socialLinks, resumeFile } from '../data'
import { AnimateIcon } from './animate-ui/icons/icon'
import { ArrowUp } from './animate-ui/icons/arrow-up'
import { ZineGlobe } from './ZineGlobe'
import { Activity, Waypoints } from 'lucide-react'
import { LOGOS } from '../data/stackLogos'
import Scanner from './reactbits/Scanner'
import { PageMascot } from './PageMascot'
const ABOUT_TAGS = ['DevOps', 'AWS', 'ECS / EC2', 'Terraform', 'Sentry', 'CI/CD', 'Cost Optimization', 'Monitoring']

// How long (seconds) the marquee takes to cross one loop-width at rest — matches the pace of
// the CSS animation this replaced.
const MARQUEE_LOOP_SECONDS = 40
// A drag's px/sec velocity is added straight on top of the resting speed, capped here so a wild
// flick doesn't send the text flying off-screen.
const MARQUEE_MAX_BOOST = 1400
// Exponential decay rate (per second) applied to that boost once the drag ends, so it eases
// back to resting speed over roughly a second instead of snapping back.
const MARQUEE_BOOST_DECAY_RATE = 2.2

// The same tools as before. Tools with a logo get a badge; practices are text pills.
// `logo` is a key in LOGOS (Simple Icons), a key in ICONS (Lucide stand-ins for logos Simple Icons lacks),
// or 'aws', which shows as a text badge.
type StackTool = { name: string; logo: string }
const STACK: { name: string; desc: string; tools: StackTool[]; pills?: string[] }[] = [
  {
    name: 'Cloud & Infrastructure',
    desc: 'Running production on AWS, with infrastructure written as code and services shipped in containers.',
    tools: [{ name: 'AWS', logo: 'aws' }, { name: 'Terraform', logo: 'terraform' }, { name: 'Docker', logo: 'docker' }],
    pills: ['Cost optimization'],
  },
  {
    name: 'CI/CD & Delivery',
    desc: 'Pipelines that test, scan and ship on their own, from the first commit to production.',
    tools: [{ name: 'GitHub Actions', logo: 'githubactions' }, { name: 'Gitea', logo: 'gitea' }],
    pills: ['CI/CD', 'DevSecOps'],
  },
  {
    name: 'Observability',
    desc: 'Metrics, dashboards, alerts and LLM traces that flag trouble before users notice it.',
    tools: [
      { name: 'CloudWatch', logo: 'cloudwatch' }, { name: 'Prometheus', logo: 'prometheus' },
      { name: 'Grafana', logo: 'grafana' }, { name: 'Sentry', logo: 'sentry' }, { name: 'Langfuse', logo: 'langfuse' },
    ],
  },
  {
    name: 'Databases & Messaging',
    desc: 'The databases, search, caching and queueing layers that keep services fast and decoupled.',
    tools: [
      { name: 'PostgreSQL', logo: 'postgresql' }, { name: 'MongoDB', logo: 'mongodb' },
      { name: 'Elasticsearch', logo: 'elasticsearch' }, { name: 'RabbitMQ', logo: 'rabbitmq' }, { name: 'Redis', logo: 'redis' },
    ],
  },
  {
    name: 'Version Control',
    desc: 'Clean history, reviewed changes and branches that keep everyone shipping together.',
    tools: [{ name: 'Git', logo: 'git' }, { name: 'GitHub', logo: 'github' }],
  },
  {
    name: 'Web Development',
    desc: 'Building the web side too, from markup and styling to React front ends and Node.js or FastAPI services.',
    tools: [
      { name: 'HTML', logo: 'html5' }, { name: 'CSS', logo: 'css' }, { name: 'JavaScript', logo: 'javascript' },
      { name: 'React', logo: 'react' }, { name: 'Node.js', logo: 'nodedotjs' }, { name: 'FastAPI', logo: 'fastapi' },
    ],
  },
  {
    name: 'Scripting & Automation',
    desc: 'Python and shell scripts that take repetitive ops work off the table.',
    tools: [{ name: 'Python', logo: 'python' }, { name: 'Bash', logo: 'gnubash' }],
  },
]

// Simple Icons has no CloudWatch or Langfuse logo, so these use a fitting Lucide icon.
const ICONS = {
  cloudwatch: { Icon: Activity, color: '#ff9f40' },
  langfuse: { Icon: Waypoints, color: '#e05fd0' },
} as const

// A round badge with the tool's logo; the tool name is its alt text and pops up as a bubble.
function ToolBadge({ tool }: { tool: StackTool }) {
  const logo = LOGOS[tool.logo]
  const icon = ICONS[tool.logo as keyof typeof ICONS]
  return (
    <span className="tool-badge" tabIndex={0}>
      <span className="tool-bubble" aria-hidden="true">{tool.name}</span>
      {logo ? (
        <svg viewBox="0 0 24 24" role="img" aria-label={tool.name} style={{ color: logo.color }}>
          <title>{tool.name}</title>
          <path d={logo.path} fill="currentColor" />
        </svg>
      ) : icon ? (
        <icon.Icon role="img" aria-label={tool.name} size={24} strokeWidth={2} style={{ color: icon.color }} />
      ) : (
        <span role="img" aria-label={tool.name} className="tool-badge-text">{tool.name.toLowerCase()}</span>
      )}
    </span>
  )
}
// const NOW_ITEMS = [
//   { tag: 'Build', d: 'Devsecops cicd pipeline',t: 'In progress' },
// ]

export function ZineMarquee() {
  const items = [
    'DevOps',
    'AWS',
    'Terraform',
    'Docker',
    'Sentry',
    'CI/CD',
    'GitHub Actions',
    'SonarQube',
    'Python',
    'Scripting',
    'Cost Optimization',
    'Monitoring',
    'Automation',
  ]
  const text = items.map(i => `${i} <span>◇</span>`).join(' ')

  const trackRef = useRef<HTMLDivElement>(null)
  const firstItemRef = useRef<HTMLDivElement>(null)

  // Mutable drag/animation state that shouldn't trigger re-renders — the loop below drives the
  // DOM directly via a ref instead.
  const stateRef = useRef({
    offset: 0,
    loopWidth: 0,
    baseSpeed: 0,
    boost: 0,
    dragging: false,
    lastX: 0,
    lastT: 0,
  })

  useEffect(() => {
    const track = trackRef.current
    const firstItem = firstItemRef.current
    if (!track || !firstItem) return

    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
    const measure = () => {
      const gap = parseFloat(getComputedStyle(track).columnGap || '0')
      const loopWidth = firstItem.offsetWidth + gap
      stateRef.current.loopWidth = loopWidth
      stateRef.current.baseSpeed = loopWidth / MARQUEE_LOOP_SECONDS
    }
    measure()

    const ro = new ResizeObserver(measure)
    ro.observe(firstItem)

    let raf = 0
    let last = performance.now()

    const tick = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.05)
      last = now

      // Skip while the preload overlay's backdrop-filter is active — see the matching note
      // in App.tsx's cursor loop for why anything moving underneath it is expensive.
      if (document.documentElement.classList.contains('preloading') || motionQuery.matches) {
        raf = requestAnimationFrame(tick)
        return
      }

      const s = stateRef.current

      if (!s.dragging && Math.abs(s.boost) > 0.5) {
        s.boost *= Math.exp(-MARQUEE_BOOST_DECAY_RATE * dt)
      } else if (!s.dragging) {
        s.boost = 0
      }

      if (!s.dragging) s.offset += (-s.baseSpeed + s.boost) * dt
      if (s.loopWidth > 0 && s.offset <= -s.loopWidth) {
        s.offset += s.loopWidth
      }
      if (s.loopWidth > 0) s.offset = ((s.offset % s.loopWidth) - s.loopWidth) % s.loopWidth
      track.style.transform = `translateX(${s.offset}px)`

      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)

    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
    }
  }, [])

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const s = stateRef.current
    s.dragging = true
    s.lastX = e.clientX
    s.lastT = performance.now()
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const s = stateRef.current
    if (!s.dragging) return
    const now = performance.now()
    const dt = Math.max((now - s.lastT) / 1000, 1 / 120)
    const delta = e.clientX - s.lastX
    const velocity = delta / dt
    s.offset += delta
    if (s.loopWidth > 0) s.offset = ((s.offset % s.loopWidth) - s.loopWidth) % s.loopWidth
    if (trackRef.current) trackRef.current.style.transform = `translateX(${s.offset}px)`
    s.lastX = e.clientX
    s.lastT = now
    s.boost = Math.max(-MARQUEE_MAX_BOOST, Math.min(velocity, MARQUEE_MAX_BOOST))
  }

  const endDrag = () => {
    stateRef.current.dragging = false
  }

  return (
    <div
      className="marq3"
      aria-hidden="true"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
    >
      <div className="marquee" ref={trackRef}>
        {[0, 1].map(k => (
          <div
            key={k}
            className="m"
            ref={k === 0 ? firstItemRef : undefined}
            dangerouslySetInnerHTML={{ __html: text }}
          />
        ))}
      </div>
    </div>
  )
}

export function ZineAbout() {
  return (
    <section className="about3">
      <div className="left">
        <div className="meta" style={{ marginBottom: '24px' }}>§ 01 / The person</div>
        <h2>Engineers reliable <em>pipelines</em> for chaotic workloads.</h2>
        <div className="tags">
          {ABOUT_TAGS.map(tag => <span key={tag}>{tag}</span>)}
        </div>
      </div>
      <div className="right">
        <p>
          Three years in production — hosting containerised services on <em>AWS ECS and EC2</em>,
          provisioning infrastructure with <em>Terraform</em>, and wiring GitHub Actions
          so deployments ship themselves instead of waiting on someone.
        </p>

        <p>
          The focus is on what comes after “it works” — <em>scaling services under load, trimming
            cloud spend, and keeping everything as infrastructure&nbsp;as&nbsp;code</em> so environments
          stay predictable, observable, and easy to maintain. Same instinct throughout: find what’s
          fragile, repetitive, or slow, and replace it with systems that hold up.
        </p>

      </div>
      <div className="about3-globe">
        <ZineGlobe />
      </div>
      <div className="about3-caption meta">
        <span className="dot pulse" />
        Based in Uttarakhand, India
      </div>
    </section>
  )
}

export function ZineNow() {
  return (
    <>
      {/* <section className="now3" id="now">
       <div className="lcol">
        <div className="meta" style={{ marginBottom: '24px' }}>§ 02 / On the desk</div>
        <h2>Right <em>now.</em></h2>
        <div className="sub">A log of things in flight · updated weekly</div>
      </div>
      <div className="rcol">
        {NOW_ITEMS.map((item, i) => (
          <div key={i} className="it">
            <span className="tag">{item.tag}</span>
            <span className="d">{item.d}</span>
            <span className="t">{item.t}</span>
          </div>
        ))}
      </div> 
     </section> */}
    </>
  )
}

// "Nov 2025 – Present" -> "1 yr 2 mos" (months counted inclusively, like LinkedIn).
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
function tenure(period: string) {
  const [from, to] = period.split(/\s*[–-]\s*/)
  const parse = (part: string) => {
    if (/present/i.test(part)) { const d = new Date(); return d.getFullYear() * 12 + d.getMonth() }
    const [m, y] = part.trim().split(/\s+/)
    const mi = MONTHS.indexOf(m.slice(0, 3).toLowerCase())
    return mi < 0 || !y ? NaN : Number(y) * 12 + mi
  }
  const total = parse(to ?? '') - parse(from) + 1
  if (!Number.isFinite(total) || total <= 0) return null
  const y = Math.floor(total / 12), m = total % 12
  return [y && `${y} yr${y > 1 ? 's' : ''}`, m && `${m} mo${m > 1 ? 's' : ''}`].filter(Boolean).join(' ')
}

// Masonry with real column boxes. CSS multi-column split anything that stuck out
// past a column's top edge (the logo name bubbles) into the next column.
const COLUMN_QUERIES = ['(min-width: 901px)', '(min-width: 641px)']
const subscribeColumns = (cb: () => void) => {
  const lists = COLUMN_QUERIES.map(q => window.matchMedia(q))
  lists.forEach(l => l.addEventListener('change', cb))
  return () => lists.forEach(l => l.removeEventListener('change', cb))
}
const columnCount = () => (window.matchMedia(COLUMN_QUERIES[0]).matches ? 3 : window.matchMedia(COLUMN_QUERIES[1]).matches ? 2 : 1)

// Fill columns in order, always into the currently shortest one (by a rough card height).
function toColumns<T extends { tools: unknown[]; pills?: unknown[]; desc: string }>(items: T[], count: number) {
  const cols: T[][] = Array.from({ length: count }, () => [])
  const heights = new Array(count).fill(0)
  for (const item of items) {
    const i = heights.indexOf(Math.min(...heights))
    cols[i].push(item)
    heights[i] += 3 + Math.ceil(item.tools.length / 5) + (item.pills ? 1 : 0) + item.desc.length / 70
  }
  return cols
}

export function ZineStack() {
  const count = useSyncExternalStore(subscribeColumns, columnCount)
  return (
    <section className="stack3">
      <div className="meta" style={{ marginBottom: '24px', color: 'var(--accent-2)' }}>§ 03 / Toolbox</div>
      <h2>The <em>stack.</em></h2>
      <div className="stack3-grid" style={{ gridTemplateColumns: `repeat(${count}, 1fr)` }}>
        {toColumns(STACK, count).map((col, c) => (
          <div key={c} className="stack-col">
            {col.map(cat => (
              <article key={cat.name} className="stack-card">
                <div className="stack-badges">
                  {cat.tools.map(tool => <ToolBadge key={tool.name} tool={tool} />)}
                </div>
                {cat.pills && (
                  <ul className="stack-pills">
                    {cat.pills.map(p => <li key={p}>{p}</li>)}
                  </ul>
                )}
                <h3>{cat.name}</h3>
                <p className="stack-desc">{cat.desc}</p>
              </article>
            ))}
          </div>
        ))}
      </div>
    </section>
  )
}
export function ZineExp() {
  return (
    <section className="exp3">
      <div className="meta" style={{ marginBottom: '24px' }}>
        § 04 / A short résumé
      </div>

      <h2>Where I've <em>been.</em></h2>

      <div className="exp-list">
        {experienceCards.map(exp => {
          const current = /present/i.test(exp.period)
          const [from, to] = exp.period.split(/\s*[–-]\s*/)
          const length = tenure(exp.period)
          return (
            <article key={`${exp.company}-${exp.period}`} className={`exp-entry reveal${current ? ' exp-entry--now' : ''}`}>
              <div className="exp-year" aria-hidden="true">
                <span className="exp-year-num">{from.match(/\d{4}/)?.[0]}</span>
                <span className="exp-year-to">→ {current ? 'Now' : to?.match(/\d{4}/)?.[0]}</span>
              </div>
              <div className="exp-body">
                <h3>{exp.role} <em>{exp.company}</em></h3>
                <p className="exp-meta">
                  {current && <span className="exp-live"><i aria-hidden="true" />Current</span>}
                  <span>{exp.period}</span>
                  {length && <span>{length}</span>}
                  <span>{exp.location}</span>
                </p>
                {exp.bullets.length > 0 ? (
                  <ol className="exp-points">
                    {exp.bullets.map((b, i) => <li key={i}>{b}</li>)}
                  </ol>
                ) : (
                  <p className="exp-text">{exp.role} at {exp.company}.</p>
                )}
              </div>
            </article>
          )
        })}

        {education.map(edu => {
          // Pull the honours and CGPA out of the description into the meta line.
          const cgpa = edu.description.match(/CGPA of ([\d.]+\/\d+)/)?.[1]
          const honours = /first class/i.test(edu.description)
          const text = edu.description.replace(/\s*Graduated.*$/, '') // that last sentence is shown in the meta line
          const [from, to] = edu.period.split(/\s*[–-]\s*/)
          return (
            <article key={edu.title} className="exp-entry reveal">
              <div className="exp-year" aria-hidden="true">
                <span className="exp-year-num">{from}</span>
                <span className="exp-year-to">→ {to}</span>
              </div>
              <div className="exp-body">
                <h3>B.Tech, CSE <em>{edu.institution}</em></h3>
                <p className="exp-meta">
                  <span>Education</span>
                  {honours && <span>First Class Honours</span>}
                  {cgpa && <span>CGPA {cgpa}</span>}
                  <span>{edu.loc}</span>
                </p>
                <p className="exp-text">{text}</p>
              </div>
            </article>
          )
        })}
      </div>
    </section>
  )
}

export function ZineContact() {
  const links: { label: string; href: string; external?: boolean }[] = [
    ...socialLinks
      .filter(l => l.id !== 'email')
      .map(l => ({ label: l.label, href: l.href, external: true })),
    { label: 'Résumé', href: resumeFile, external: true },
  ]

  return (
    <>
      <section className="cta3" id="contact">
        <div className="cta3-bg" aria-hidden="true">
          <Scanner
            color1="#f5efe8"
            color2="#1f0f0f"
            color3="#ff3c28"
            speed={0.4}
            sweepSpeed={0.2}
            scale={1.8}
            glow={0.18}
            opacity={0.45}
            grain={false}
            scanline={false}
          />
        </div>
        <div className="eyebrow">§ 05 · Correspondence</div>
        <h2><span className="say-hi-wrap">Say <em>hi.</em><span className="cta-mascot"><PageMascot /></span></span></h2>
        <a className="mail" href={`mailto:${emailAddress}`}>{emailAddress}</a>
        <div className="slinks">
          {links.map((link, i) => (
            <>
              {i > 0 && <span key={`sep-${i}`} className="sep">·</span>}
              <a
                key={link.label}
                href={link.href}
                target={link.external ? '_blank' : undefined}
                rel="noopener noreferrer"
              >
                {link.label}
              </a>
            </>
          ))}
        </div>
      </section>

      <div className="foot3">
        <div>© Hem Upadhyay</div>
        <AnimateIcon asChild animateOnHover>
          <a
            className="to-top"
            href="#"
            onClick={(e) => { e.preventDefault(); window.scrollTo({ top: 0, behavior: 'smooth' }) }}
          >
            <ArrowUp size={13} /> Back to top
          </a>
        </AnimateIcon>
      </div>
    </>
  )
}
