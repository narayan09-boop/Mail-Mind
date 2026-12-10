export type Priority = 'critical' | 'high' | 'medium' | 'low'

export type Mail = {
  id: string
  gmailMessageId?: string
  gmailThreadId?: string
  sender: string
  senderEmail: string
  initials: string
  subject: string
  preview: string
  body: string[]
  bodyRaw: string
  bodyHtml?: string
  time: string
  receivedAt: string
  category: string
  priority: Priority
  unread: boolean
  starred: boolean
  archived: boolean
  summary: string
  keyInfo: string[]
  entities?: Record<string, any>
  priorityReason?: string
}

export type Task = {
  id: string
  title: string
  description?: string
  source: string
  sourceId: string
  sourceThreadId?: string
  due: string
  isInferredDue?: boolean
  priority: Priority
  status: string
  completed: boolean
  confidence?: number
}

export type CalendarEvent = {
  id: string
  google_event_id?: string
  title: string
  description?: string
  start: string
  end: string
  location?: string
  hangoutLink?: string
  attendees?: string[]
  status?: string
  htmlLink?: string
  source?: string
  sync_warning?: string
}

export type Draft = {
  id: string
  email_id: string
  recipient: string
  subject: string
  content: string
  style: string
  is_sent?: boolean
  gmail_draft_id?: string
  created_at?: string
  updated_at?: string
}

export type UserProfile = {
  id: string
  email: string
  full_name: string
  avatar_url?: string
}

export type AnalyticsData = {
  total_emails_processed: number
  unread_count: number
  starred_count: number
  archived_count: number
  emails_by_category: Record<string, number>
  emails_by_priority: Record<string, number>
  emails_over_time: { date: string; count: number }[]
  top_senders: { sender: string; count: number; unread: number }[]
  tasks_completion_rate: number
  total_tasks_created: number
  total_tasks_completed: number
  tasks_by_priority: Record<string, number>
  upcoming_events_count: number
  avg_ai_latency_ms: number
  total_tokens_used: number
  model_breakdown: Record<string, number>
  estimated_time_saved_minutes: number
}

export type WorkspaceSettings = {
  user: UserProfile
  integrations: {
    gmail_connected: boolean
    is_demo: boolean
    connected_email?: string | null
    last_synced_at?: string | null
    read_only: boolean
    modify_enabled: boolean
    compose_enabled: boolean
    send_enabled: boolean
    calendar_enabled: boolean
  }
  preferences: {
    sync_window_days: number
    max_batch_size: number
    ai_model: string
    notifications_enabled: boolean
    auto_sync_enabled: boolean
    confirm_before_send: boolean
    include_source_links: boolean
    heuristic_fallback: boolean
    draft_mode_default: boolean
    theme: 'light' | 'dark'
  }
}

export type AgentToolCall = {
  name: string
  args: Record<string, any>
  status: 'ok' | 'error'
}

export type AgentPendingAction = {
  /** Server-side id of the stored action; the only thing sent back on Confirm. */
  id?: string
  expires_at?: string
  type: string
  label: string
  draft_id?: string
  email_id?: string
  email_ids?: string[]
  to?: string
  cc?: string[]
  bcc?: string[]
  note?: string
  subject?: string
  body?: string
  thread_id?: string
}

export type AgentStatus = {
  gemini_connected: boolean
  api_key_configured: boolean
  model: string
  last_error?: string | null
  degraded?: boolean
  tools_count: number
  tools: string[]
  query_segregation?: boolean
  tiers?: string[]
}

export type AgentRoutingInfo = {
  tier: 'instant_chat' | 'direct_fast_path' | 'scoped_fast_agent' | 'deep_agentic'
  reason: string
  domains: string[]
  tools_loaded: number
  thinking_budget: number
  latency_ms: number
}

export type AgentMemoryItem = {
  id: string
  category: string
  fact: string
  importance: number
  source: string
  access_count: number
  updated_at?: string | null
}

export type AgentMemoryResponse = {
  memories: AgentMemoryItem[]
  session_state: {
    session_id: string
    last_topic: string
    rolling_summary: string
    pending_offer: string
  }
}

export type AgentMemoryMeta = {
  recalled_count: number
  saved_facts: string[]
  has_rolling_summary: boolean
  pending_offer?: string
}

export type AgentChatMessage = {
  id: string
  role: 'user' | 'assistant'
  content: string
  tool_calls?: AgentToolCall[]
  mutated_resources?: string[]
  pending_actions?: AgentPendingAction[]
  memory_meta?: AgentMemoryMeta
  routing?: AgentRoutingInfo
  created_at?: string
}

export type AgentSession = {
  session_id: string
  title: string
  last_message: string
  message_count: number
  updated_at?: string
}

export type EmailRule = {
  id: string
  name: string
  match_field: 'sender' | 'domain' | 'subject' | 'body'
  match_value: string
  action_category?: string | null
  action_priority?: string | null
  action_archive: boolean
  action_star: boolean
  action_mark_read: boolean
  is_active: boolean
  matches_count: number
  created_at?: string
}

export type ContactEntry = {
  email: string
  name: string
  email_count: number
  unread_count: number
  critical_count: number
  last_received_at?: string | null
  is_vip: boolean
  vip_priority: string
  notes?: string
}
