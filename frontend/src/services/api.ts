import type {
  AgentChatMessage,
  AgentPendingAction,
  AgentSession,
  AgentStatus,
  AnalyticsData,
  CalendarEvent,
  ContactEntry,
  Draft,
  EmailRule,
  Priority,
  UserProfile,
  WorkspaceSettings,
} from '../types'

const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:8000/api'

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message)
  }
}

export function getToken(): string | null {
  return localStorage.getItem('mailmind_token')
}

export function setToken(token: string): void {
  localStorage.setItem('mailmind_token', token)
}

export function clearToken(): void {
  localStorage.removeItem('mailmind_token')
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getToken()
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  }
  if (token) {
    headers['Authorization'] = `Bearer ${token}`
  }

  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  })

  if (response.status === 401) {
    clearToken()
    throw new ApiError(401, 'Your session has expired. Please sign in again.')
  }
  if (!response.ok) {
    const errorBody = await response.json().catch(() => ({}))
    throw new ApiError(response.status, errorMessageFrom(errorBody, response.status))
  }
  return response.json() as Promise<T>
}

function errorMessageFrom(body: any, status: number): string {
  if (typeof body?.message === 'string' && body.message) return body.message
  const detail = body?.detail
  if (typeof detail === 'string' && detail) return detail
  // FastAPI validation errors (422) come as a list of { loc, msg } objects.
  if (Array.isArray(detail) && detail.length > 0) {
    return detail
      .map((d: any) => String(d?.msg || '').replace(/^Value error, /, ''))
      .filter(Boolean)
      .join(' ')
  }
  if (status === 429) return 'Too many requests. Please wait a moment and try again.'
  return 'Request failed.'
}

export const api = {
  // Auth & Accounts
  /** URL the browser must navigate to (not fetch) so the anti-CSRF login cookie is set. */
  getLoginUrl: () => `${API_BASE}/auth/google/start?origin=${encodeURIComponent(window.location.origin)}`,
  exchangeLoginCode: (code: string) =>
    request<{ access_token: string; token_type: string; expires_in: number }>('/auth/exchange', {
      method: 'POST',
      body: JSON.stringify({ code }),
    }),
  getMe: () => request<UserProfile>('/auth/me'),
  getAccounts: () => request<any[]>('/auth/accounts'),
  logout: () => request<{ message: string }>('/auth/logout', { method: 'POST' }),

  // Emails
  getEmails: (params?: {
    page?: number
    page_size?: number
    category?: string
    priority?: string
    unread_only?: boolean
    starred_only?: boolean
    archived_only?: boolean
    include_archived?: boolean
    search?: string
  }) => {
    const query = new URLSearchParams()
    if (params?.page) query.append('page', String(params.page))
    if (params?.page_size) query.append('page_size', String(params.page_size))
    if (params?.category && params.category !== 'All') query.append('category', params.category)
    if (params?.priority && params.priority !== 'all') query.append('priority', params.priority)
    if (params?.unread_only) query.append('unread_only', 'true')
    if (params?.starred_only) query.append('starred_only', 'true')
    if (params?.archived_only) query.append('archived_only', 'true')
    if (params?.include_archived) query.append('include_archived', 'true')
    if (params?.search) query.append('search', params.search)
    return request<{ items: any[]; total: number; total_pages: number; has_more: boolean }>(`/emails?${query.toString()}`)
  },
  getEmail: (emailId: string) => request<any>(`/emails/${emailId}`),
  updateEmail: (
    emailId: string,
    patch: {
      is_unread?: boolean
      is_starred?: boolean
      is_archived?: boolean
      category?: string
      priority?: string
    },
  ) => request<any>(`/emails/${emailId}`, { method: 'PATCH', body: JSON.stringify(patch) }),
  deleteEmail: (emailId: string, permanent = false) =>
    request<{ status: string; id: string }>(`/emails/${emailId}?permanent=${permanent}`, { method: 'DELETE' }),
  bulkEmails: (emailIds: string[], action: string, category?: string, priority?: string) =>
    request<{ status: string; affected_count: number }>('/emails/bulk', {
      method: 'POST',
      body: JSON.stringify({ email_ids: emailIds, action, category, priority }),
    }),
  composeEmail: (payload: { to: string; subject: string; body: string; cc?: string[]; thread_id?: string }) =>
    request<{ status: string; message: string }>('/emails/compose', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  reanalyzeEmail: (emailId: string) =>
    request<any>(`/emails/${emailId}/reanalyze`, { method: 'POST' }),
  getEmailThread: (emailId: string) => request<any>(`/emails/${emailId}/thread`),
  syncEmails: (maxEmails = 50, fullSync = false) =>
    request<{ status: string; synced_count: number; new_emails_count: number; message: string }>('/emails/sync', {
      method: 'POST',
      body: JSON.stringify({ max_emails: maxEmails, full_sync: fullSync }),
    }),

  // Tasks
  getTasks: (status?: string, priority?: string) => {
    const query = new URLSearchParams()
    if (status) query.append('status', status)
    if (priority) query.append('priority', priority)
    return request<any[]>(`/tasks?${query.toString()}`)
  },
  createTask: (task: { title: string; due_date_str?: string; priority?: Priority; description?: string; source_email_id?: string }) =>
    request<any>('/tasks', { method: 'POST', body: JSON.stringify(task) }),
  updateTask: (
    taskId: string,
    patch: Partial<{ completed: boolean; title: string; description: string; due_date_str: string; priority: Priority; status: string }>,
  ) => request<any>(`/tasks/${taskId}`, { method: 'PATCH', body: JSON.stringify(patch) }),
  deleteTask: (taskId: string) => request<any>(`/tasks/${taskId}`, { method: 'DELETE' }),

  // Intelligence
  generateReply: (emailId: string, style = 'professional', customInstructions?: string) =>
    request<{ email_id: string; content: string; style: string; draft_id?: string }>(`/emails/${emailId}/generate-reply`, {
      method: 'POST',
      body: JSON.stringify({ style, custom_instructions: customInstructions }),
    }),
  summarizeThread: (emailId: string) => request<any>(`/emails/${emailId}/summarize`, { method: 'POST' }),

  // Drafts
  getDrafts: () => request<Draft[]>('/drafts'),
  createDraft: (draft: { email_id: string; recipient: string; subject: string; content: string; style?: string }) =>
    request<Draft>('/drafts', { method: 'POST', body: JSON.stringify(draft) }),
  updateDraft: (draftId: string, patch: { content?: string; subject?: string }) =>
    request<Draft>(`/drafts/${draftId}`, { method: 'PATCH', body: JSON.stringify(patch) }),
  deleteDraft: (draftId: string) => request<{ status: string; id: string }>(`/drafts/${draftId}`, { method: 'DELETE' }),
  sendDraft: (draftId: string, saveOnly = false) =>
    request<{ status: string; mode: string; message: string }>(`/drafts/${draftId}/send`, {
      method: 'POST',
      body: JSON.stringify({ save_only: saveOnly }),
    }),
  polishText: (text: string, instruction: string) =>
    request<{ content: string }>('/drafts/polish', {
      method: 'POST',
      body: JSON.stringify({ text, instruction }),
    }),

  // Rules & Contacts
  getRules: () => request<EmailRule[]>('/rules'),
  createRule: (rule: Omit<EmailRule, 'id' | 'matches_count' | 'created_at'>) =>
    request<EmailRule>('/rules', { method: 'POST', body: JSON.stringify(rule) }),
  updateRule: (ruleId: string, patch: Partial<EmailRule>) =>
    request<EmailRule>(`/rules/${ruleId}`, { method: 'PATCH', body: JSON.stringify(patch) }),
  deleteRule: (ruleId: string) => request<{ status: string; id: string }>(`/rules/${ruleId}`, { method: 'DELETE' }),
  runRules: () => request<{ status: string; rules_evaluated: number; emails_matched: number }>('/rules/run', { method: 'POST' }),
  getContacts: () => request<ContactEntry[]>('/contacts'),
  setVipContact: (payload: { email: string; name?: string; notes?: string; auto_priority?: string }) =>
    request<{ status: string; email: string; is_vip: boolean }>('/contacts/vip', { method: 'POST', body: JSON.stringify(payload) }),
  removeVipContact: (email: string) =>
    request<{ status: string; email: string; is_vip: boolean }>(`/contacts/vip?email=${encodeURIComponent(email)}`, { method: 'DELETE' }),

  // Calendar
  getCalendarEvents: (daysAhead = 14) =>
    request<{ events: CalendarEvent[]; count: number; synced_at: string }>(`/calendar/events?days_ahead=${daysAhead}`),
  createCalendarEvent: (event: { title: string; start_time: string; end_time: string; description?: string; location?: string; attendees?: string[] }) =>
    request<{ status: string; event: CalendarEvent }>('/calendar/events', { method: 'POST', body: JSON.stringify(event) }),
  updateCalendarEvent: (
    eventId: string,
    patch: Partial<{ title: string; start_time: string; end_time: string; description: string; location: string; attendees: string[] }>
  ) =>
    request<{ status: string; event: CalendarEvent }>(`/calendar/events/${eventId}`, { method: 'PATCH', body: JSON.stringify(patch) }),
  deleteCalendarEvent: (eventId: string) =>
    request<{ status: string; id: string }>(`/calendar/events/${eventId}`, { method: 'DELETE' }),
  syncCalendar: () => request<{ status: string; synced_count: number; events: CalendarEvent[] }>('/calendar/sync', { method: 'POST' }),
  getCalendarStatus: () => request<{ connected: boolean; email?: string; calendar_scope_active: boolean; is_demo?: boolean }>('/calendar/status'),

  // Dashboard, Briefings, Analytics & Settings
  getDashboardOverview: () => request<any>('/dashboard/overview'),
  getDailyBriefing: () =>
    request<{
      id: string
      date: string
      title: string
      executive_summary: string
      critical_items: any[]
      action_items: any[]
      upcoming_deadlines: any[]
      waiting_on_responses: any[]
      metrics: { label: string; value: string; note: string; tone: string }[]
      created_at: string
    }>('/dashboard/briefing'),
  refreshDailyBriefing: () => request<any>('/dashboard/briefing/refresh', { method: 'POST' }),
  getAnalytics: () => request<AnalyticsData>('/analytics'),
  getSettings: () => request<WorkspaceSettings>('/settings'),
  updateSettings: (patch: Partial<WorkspaceSettings['preferences']>) =>
    request<{ status: string; preferences: WorkspaceSettings['preferences'] }>('/settings', {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),
  disconnectGmail: () => request<{ status: string; message: string }>('/integrations/gmail', { method: 'DELETE' }),

  // AI Copilot Agent
  getAgentStatus: () => request<AgentStatus>('/agent/status'),
  agentChat: (message: string, sessionId = 'default') =>
    request<AgentChatMessage>('/agent/chat', {
      method: 'POST',
      body: JSON.stringify({ message, session_id: sessionId }),
    }),
  getAgentSessions: () => request<{ sessions: AgentSession[] }>('/agent/sessions'),
  getAgentHistory: (sessionId = 'default') =>
    request<{ messages: AgentChatMessage[]; session_id: string }>(`/agent/history?session_id=${sessionId}`),
  clearAgentHistory: (sessionId = 'default') =>
    request<{ status: string }>(`/agent/history?session_id=${sessionId}`, { method: 'DELETE' }),
  getAgentMemories: (sessionId = 'default') =>
    request<import('../types').AgentMemoryResponse>(`/agent/memories?session_id=${encodeURIComponent(sessionId)}`),
  addAgentMemory: (fact: string, category = 'preference') =>
    request<{ status: string; memory: import('../types').AgentMemoryItem }>('/agent/memories', {
      method: 'POST',
      body: JSON.stringify({ fact, category }),
    }),
  deleteAgentMemory: (memoryId: string) =>
    request<{ status: string; id: string }>(`/agent/memories/${encodeURIComponent(memoryId)}`, { method: 'DELETE' }),
  clearAgentMemories: () =>
    request<{ status: string; deleted_count: number }>('/agent/memories', { method: 'DELETE' }),
  // Only the server-issued id is sent: the server executes the action it stored itself.
  confirmAgentAction: (action: AgentPendingAction) => {
    if (!action.id) {
      return Promise.reject(new ApiError(400, 'This action has expired. Ask the assistant again.'))
    }
    return request<{ status: string; result: any; mutated_resources: string[] }>('/agent/confirm', {
      method: 'POST',
      body: JSON.stringify({ action_id: action.id }),
    })
  },
}
