import type { ReactNode } from 'react'
import { Badge } from './ui'

function renderInline(text: string): ReactNode[] {
  // Handle <br> / <br/> / <br /> tags safely as real line breaks alongside inline markdown tokens
  const tokenRegex = /(\*\*[^*]+\*\*|`[^`]+`|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|\[(CRITICAL|HIGH|MEDIUM|LOW|VIP)\]|<br\s*\/?>)/gi
  const nodes: ReactNode[] = []
  let lastIndex = 0
  let match: RegExpExecArray | null

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index))
    }
    const token = match[0]
    if (/^<br\s*\/?>$/i.test(token)) {
      nodes.push(<br key={`br_${match.index}`} />)
    } else if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push(
        <strong key={`b_${match.index}`} style={{ fontWeight: 600, color: 'var(--text)' }}>
          {token.slice(2, -2)}
        </strong>,
      )
    } else if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push(
        <code
          key={`c_${match.index}`}
          style={{
            fontFamily: 'var(--font-mono)',
            fontSize: '0.86em',
            padding: '1px 5px',
            borderRadius: 4,
            background: 'var(--bg-subtle)',
            border: '1px solid var(--line)',
            color: 'var(--text)',
          }}
        >
          {token.slice(1, -1)}
        </code>,
      )
    } else if (match[2] && match[3]) {
      nodes.push(
        <a
          key={`a_${match.index}`}
          href={match[3]}
          target="_blank"
          rel="noreferrer"
          style={{
            color: 'var(--cb-primary-ink, var(--text))',
            textDecoration: 'underline',
            textUnderlineOffset: '2px',
          }}
        >
          {match[2]}
        </a>,
      )
    } else if (match[4]) {
      const level = match[4].toLowerCase()
      const tone =
        level === 'critical'
          ? 'danger'
          : level === 'high' || level === 'vip'
            ? 'warning'
            : level === 'medium'
              ? 'accent'
              : 'neutral'
      nodes.push(
        <Badge key={`p_${match.index}`} tone={tone} className="mr-1">
          {match[4].toUpperCase()}
        </Badge>,
      )
    }
    lastIndex = match.index + token.length
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex))
  }
  return nodes
}

function isTableSeparator(line: string): boolean {
  return /^\|?(\s*:?-{2,}:?\s*\|)+\s*:?-{2,}:?\s*\|?$/.test(line.trim())
}

function splitTableRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((c) => c.trim())
}

export function FormattedMarkdown({ text }: { text: string }) {
  const lines = text.split('\n')
  const blocks: ReactNode[] = []
  let i = 0

  while (i < lines.length) {
    const line = lines[i]
    const trimmed = line.trim()

    if (!trimmed) {
      i++
      continue
    }

    if (/^(-{3,}|\*{3,})$/.test(trimmed)) {
      blocks.push(<hr key={`hr_${i}`} style={{ border: 'none', borderTop: '1px solid var(--line)', margin: '10px 0' }} />)
      i++
      continue
    }

    if (trimmed.includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      const headers = splitTableRow(trimmed)
      const rows: string[][] = []
      i += 2
      while (i < lines.length && lines[i].trim().includes('|') && lines[i].trim() !== '') {
        rows.push(splitTableRow(lines[i]))
        i++
      }
      blocks.push(
        <div
          key={`tbl_${i}`}
          style={{
            overflowX: 'auto',
            borderRadius: 10,
            border: '1px solid var(--line)',
            margin: '8px 0 10px',
            background: 'var(--bg-subtle)',
          }}
        >
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5, textAlign: 'left' }}>
            <thead>
              <tr style={{ borderBottom: '1px solid var(--line)', background: 'var(--surface)' }}>
                {headers.map((h, hi) => (
                  <th
                    key={hi}
                    style={{
                      padding: '8px 12px',
                      fontWeight: 600,
                      color: 'var(--text-muted)',
                      fontSize: 11.5,
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {renderInline(h)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, ri) => (
                <tr key={ri} style={{ borderBottom: ri === rows.length - 1 ? 'none' : '1px solid var(--line)' }}>
                  {headers.map((_, ci) => (
                    <td key={ci} style={{ padding: '8px 12px', color: 'var(--text-secondary)', verticalAlign: 'top', lineHeight: 1.5 }}>
                      {renderInline(row[ci] ?? '')}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      )
      continue
    }

    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/)
    if (headingMatch) {
      const level = headingMatch[1].length
      const content = headingMatch[2]
      blocks.push(
        <div
          key={`h_${i}`}
          style={{
            fontFamily: 'var(--font-display)',
            fontSize: level <= 2 ? 14.5 : 13.5,
            fontWeight: 600,
            color: 'var(--text)',
            marginTop: blocks.length === 0 ? 0 : 12,
            marginBottom: 6,
            paddingBottom: level <= 2 ? 4 : 0,
            borderBottom: level <= 2 ? '1px solid var(--line)' : 'none',
            letterSpacing: '-0.01em',
          }}
        >
          {renderInline(content)}
        </div>,
      )
      i++
      continue
    }

    if (trimmed.startsWith('> ')) {
      const quoteLines: string[] = []
      while (i < lines.length && lines[i].trim().startsWith('> ')) {
        quoteLines.push(lines[i].trim().slice(2))
        i++
      }
      blocks.push(
        <div
          key={`q_${i}`}
          style={{
            borderLeft: '2px solid var(--line-strong)',
            paddingLeft: 10,
            margin: '6px 0',
            color: 'var(--text-muted)',
            fontSize: 12.5,
          }}
        >
          {quoteLines.map((ql, qi) => (
            <div key={qi}>{renderInline(ql)}</div>
          ))}
        </div>,
      )
      continue
    }

    if (/^[-*•]\s+/.test(trimmed)) {
      const items: string[] = []
      while (i < lines.length && /^[-*•]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*•]\s+/, ''))
        i++
      }
      blocks.push(
        <ul
          key={`ul_${i}`}
          style={{
            margin: '4px 0 8px',
            padding: 0,
            listStyle: 'none',
            display: 'flex',
            flexDirection: 'column',
            gap: 5,
          }}
        >
          {items.map((item, idx) => (
            <li key={idx} style={{ display: 'flex', alignItems: 'flex-start', gap: 8, lineHeight: 1.55 }}>
              <span style={{ color: 'var(--text-faint)', marginTop: 1, flexShrink: 0 }}>•</span>
              <span style={{ flex: 1, color: 'var(--text-secondary)' }}>{renderInline(item)}</span>
            </li>
          ))}
        </ul>,
      )
      continue
    }

    if (/^\d+\.\s+/.test(trimmed)) {
      const items: { num: string; text: string }[] = []
      while (i < lines.length) {
        const m = lines[i].trim().match(/^(\d+)\.\s+(.+)$/)
        if (!m) break
        items.push({ num: m[1], text: m[2] })
        i++
      }
      blocks.push(
        <ol
          key={`ol_${i}`}
          style={{
            margin: '4px 0 8px',
            padding: 0,
            listStyle: 'none',
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
          }}
        >
          {items.map((item, idx) => (
            <li key={idx} style={{ display: 'flex', alignItems: 'flex-start', gap: 8, lineHeight: 1.55 }}>
              <span
                style={{
                  fontFamily: 'var(--font-mono)',
                  fontSize: 11.5,
                  color: 'var(--text-muted)',
                  minWidth: 18,
                  paddingTop: 2,
                }}
              >
                {item.num}.
              </span>
              <span style={{ flex: 1, color: 'var(--text-secondary)' }}>{renderInline(item.text)}</span>
            </li>
          ))}
        </ol>,
      )
      continue
    }

    const paraLines: string[] = []
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !/^(#{1,4}\s+|[-*•]\s+|\d+\.\s+|>\s+|---|\*\*\*)/.test(lines[i].trim()) &&
      !(lines[i].trim().includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1]))
    ) {
      paraLines.push(lines[i].trim())
      i++
    }
    blocks.push(
      <p key={`p_${i}`} style={{ margin: '0 0 8px', lineHeight: 1.58, color: 'var(--text-secondary)' }}>
        {renderInline(paraLines.join(' '))}
      </p>,
    )
  }

  return <div style={{ display: 'flex', flexDirection: 'column' }}>{blocks}</div>
}
