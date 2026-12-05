import type { AnalyticsData } from '../types'
import { Badge, Button, EmptyState, UiIcon } from './ui'

interface AnalyticsViewProps {
  analytics: AnalyticsData | null
  onAskAgent: (prompt: string) => void
}

function downloadFile(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

const PRIORITY_COLORS: Record<string, string> = {
  critical: 'var(--critical)',
  high: 'var(--high)',
  medium: 'var(--medium)',
  low: 'var(--low)',
}

export function AnalyticsView({ analytics, onAskAgent }: AnalyticsViewProps) {
  if (!analytics) {
    return (
      <div className="page-container">
        <EmptyState
          icon={<UiIcon name="analytics" size={20} />}
          title="No analytics available yet"
          detail="Sync your Gmail inbox to generate workspace metrics."
        />
      </div>
    )
  }

  const categoryEntries = Object.entries(analytics.emails_by_category || {}).sort((a, b) => b[1] - a[1])
  const maxCat = Math.max(1, ...categoryEntries.map(([, c]) => c))

  const priorityEntries = ['critical', 'high', 'medium', 'low'].map((p) => [
    p,
    analytics.emails_by_priority?.[p] || 0,
  ] as [string, number])
  const maxPri = Math.max(1, ...priorityEntries.map(([, c]) => c))

  const timeline = analytics.emails_over_time || []
  const maxDay = Math.max(1, ...timeline.map((d) => d.count))

  const modelEntries = Object.entries(analytics.model_breakdown || {})

  const handleExportCsv = () => {
    const rows = [
      ['Metric', 'Value'],
      ['Total Emails Processed', String(analytics.total_emails_processed)],
      ['Unread Emails', String(analytics.unread_count)],
      ['Starred Emails', String(analytics.starred_count)],
      ['Archived Emails', String(analytics.archived_count)],
      ['Total Tasks Created', String(analytics.total_tasks_created)],
      ['Total Tasks Completed', String(analytics.total_tasks_completed)],
      ['Task Completion Rate (%)', String(analytics.tasks_completion_rate)],
      ['Avg AI Latency (ms)', String(analytics.avg_ai_latency_ms)],
      ['Total Tokens Used', String(analytics.total_tokens_used)],
      ['Estimated Time Saved (min)', String(analytics.estimated_time_saved_minutes)],
      ['', ''],
      ['Top Sender', 'Total Emails (Unread)'],
      ...(analytics.top_senders || []).map((s) => [s.sender, `${s.count} (${s.unread} unread)`]),
    ]
    const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n')
    downloadFile(`mailmind-analytics-${new Date().toISOString().slice(0, 10)}.csv`, csv, 'text/csv;charset=utf-8;')
  }

  const handleExportJson = () => {
    downloadFile(
      `mailmind-analytics-${new Date().toISOString().slice(0, 10)}.json`,
      JSON.stringify(analytics, null, 2),
      'application/json',
    )
  }

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1>Analytics</h1>
          <p>Live mailbox throughput, task completion, and processing telemetry.</p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <Button variant="default" onClick={handleExportCsv}>
            <UiIcon name="download" size={14} /> Export CSV
          </Button>
          <Button variant="default" onClick={handleExportJson}>
            <UiIcon name="download" size={14} /> Export JSON
          </Button>
          <Button
            variant="primary"
            onClick={() => onAskAgent('Give me an executive breakdown of my email volume, top senders, unread backlog, and task velocity.')}
          >
            <UiIcon name="agent" size={14} /> Analyze with Assistant
          </Button>
        </div>
      </div>

      {/* Top KPI Grid */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
          gap: 12,
          marginBottom: 20,
        }}
      >
        {[
          {
            label: 'Emails Indexed',
            value: analytics.total_emails_processed,
            sub: `${analytics.unread_count} unread · ${analytics.starred_count} starred`,
            icon: 'mail' as const,
          },
          {
            label: 'Task Completion',
            value: `${analytics.tasks_completion_rate}%`,
            sub: `${analytics.total_tasks_completed} of ${analytics.total_tasks_created} completed`,
            icon: 'tasks' as const,
          },
          {
            label: 'Avg Processing Latency',
            value: analytics.avg_ai_latency_ms > 0 ? `${Math.round(analytics.avg_ai_latency_ms)} ms` : 'Ready',
            sub: `${analytics.total_tokens_used.toLocaleString()} total tokens`,
            icon: 'analytics' as const,
          },
          {
            label: 'Estimated Time Saved',
            value: `${analytics.estimated_time_saved_minutes} min`,
            sub: `${analytics.upcoming_events_count} calendar events`,
            icon: 'clock' as const,
          },
        ].map((kpi) => (
          <div key={kpi.label} className="mm-kpi-card" style={{ cursor: 'default' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', color: 'var(--text-muted)', fontSize: 12.5, fontWeight: 500 }}>
              <span>{kpi.label}</span>
              <UiIcon name={kpi.icon} size={14} color="var(--text-faint)" />
            </div>
            <div style={{ fontFamily: 'var(--font-display)', fontSize: 28, fontWeight: 600, letterSpacing: '-0.025em', fontVariantNumeric: 'tabular-nums', margin: '8px 0 4px' }}>
              {kpi.value}
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{kpi.sub}</div>
          </div>
        ))}
      </div>

      {/* Charts Row */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
          gap: 16,
          marginBottom: 16,
        }}
      >
        <section className="card" style={{ padding: 20 }}>
          <h2 style={{ fontFamily: 'var(--font-display)', fontSize: 14.5, fontWeight: 600, marginBottom: 14 }}>
            Emails by Category
          </h2>
          {categoryEntries.length > 0 ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 11 }}>
              {categoryEntries.map(([cat, count]) => (
                <div key={cat}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 4 }}>
                    <span style={{ fontWeight: 500 }}>{cat}</span>
                    <span style={{ fontFamily: 'var(--font-mono)', fontSize: 12, color: 'var(--text-muted)' }}>{count}</span>
                  </div>
                  <div style={{ height: 6, borderRadius: 999, background: 'var(--bg-subtle)', overflow: 'hidden' }}>
                    <div
                      style={{
                        height: '100%',
                        width: `${Math.round((count / maxCat) * 100)}%`,
                        background: 'var(--text)',
                        borderRadius: 999,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div style={{ color: 'var(--text-muted)', fontSize: 13 }}>No category data yet.</div>
          )}
        </section>

        <section className="card" style={{ padding: 20 }}>
          <h2 style={{ fontFamily: 'var(--font-display)', fontSize: 14.5, fontWeight: 600, marginBottom: 14 }}>
            Priority Distribution
          </h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 11 }}>
            {priorityEntries.map(([pri, count]) => (
              <div key={pri}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 4 }}>
                  <span style={{ textTransform: 'capitalize', fontWeight: 500 }}>{pri}</span>
                  <span style={{ fontFamily: 'var(--font-mono)', fontSize: 12, color: 'var(--text-muted)' }}>{count}</span>
                </div>
                <div style={{ height: 6, borderRadius: 999, background: 'var(--bg-subtle)', overflow: 'hidden' }}>
                  <div
                    style={{
                      height: '100%',
                      width: `${Math.round((count / maxPri) * 100)}%`,
                      background: PRIORITY_COLORS[pri] || 'var(--text)',
                      borderRadius: 999,
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Volume Over Time + Top Senders */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
          gap: 16,
        }}
      >
        <section className="card" style={{ padding: 20 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
            <h2 style={{ fontFamily: 'var(--font-display)', fontSize: 14.5, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 7 }}>
              <UiIcon name="users" size={14} color="var(--text-muted)" /> Top Senders
            </h2>
            <Badge>{analytics.top_senders.length} senders</Badge>
          </div>
          {analytics.top_senders.length > 0 ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {analytics.top_senders.map((s) => (
                <div
                  key={s.sender}
                  className="mm-row-hover"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '8px 10px',
                    borderRadius: 6,
                    border: '1px solid var(--line)',
                    background: 'var(--bg-subtle)',
                    fontSize: 12.5,
                  }}
                >
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '65%', fontWeight: 500 }}>
                    {s.sender}
                  </span>
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                    {s.unread > 0 && <Badge tone="warning">{s.unread} unread</Badge>}
                    <Badge>{s.count} total</Badge>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div style={{ color: 'var(--text-muted)', fontSize: 13 }}>No sender metrics yet.</div>
          )}
        </section>

        <section className="card" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div>
            <h2 style={{ fontFamily: 'var(--font-display)', fontSize: 14.5, fontWeight: 600, marginBottom: 12 }}>
              Recent Daily Volume
            </h2>
            {timeline.length > 0 ? (
              <div style={{ display: 'flex', alignItems: 'flex-end', gap: 8, height: 110, paddingTop: 10 }}>
                {timeline.map((pt) => (
                  <div key={pt.date} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, height: '100%', justifyContent: 'flex-end' }}>
                    <span style={{ fontSize: 10.5, fontFamily: 'var(--font-mono)', color: 'var(--text-muted)' }}>{pt.count}</span>
                    <div
                      style={{
                        width: '100%',
                        maxWidth: 28,
                        height: `${Math.max(10, Math.round((pt.count / maxDay) * 68))}px`,
                        background: 'var(--text-secondary)',
                        borderRadius: '3px 3px 0 0',
                      }}
                    />
                    <span style={{ fontSize: 10, color: 'var(--text-faint)', fontFamily: 'var(--font-mono)' }}>
                      {pt.date.slice(5)}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div style={{ color: 'var(--text-muted)', fontSize: 13 }}>No recent daily email volume in the last 14 days.</div>
            )}
          </div>

          <div style={{ borderTop: '1px solid var(--line)', paddingTop: 14 }}>
            <h3 style={{ fontFamily: 'var(--font-display)', fontSize: 13.5, fontWeight: 600, marginBottom: 10 }}>
              Processing Breakdown
            </h3>
            {modelEntries.length > 0 ? (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {modelEntries.map(([model, count]) => (
                  <Badge key={model}>
                    {model}: {count}
                  </Badge>
                ))}
              </div>
            ) : (
              <div style={{ color: 'var(--text-muted)', fontSize: 12.5 }}>No processing logs recorded yet.</div>
            )}
          </div>
        </section>
      </div>
    </div>
  )
}
