import type { AppData, Mail, Task, Priority } from '../types'

const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:8000/api'

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message)
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {}),
  }
  
  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  })

  if (response.status === 401) throw new ApiError(401, 'Your session has expired.')
  if (!response.ok) {
    const errorBody = await response.json().catch(() => ({}))
    throw new ApiError(response.status, errorBody.message || 'Request failed.')
  }
  return response.json() as Promise<T>
}

export const api = {
  // Emails
  getEmails: (params?: { page?: number; category?: string; priority?: string }) => {
    const query = new URLSearchParams()
    if (params?.page) query.append('page', String(params.page))
    if (params?.category) query.append('category', params.category)
    if (params?.priority) query.append('priority', params.priority)
    return request<{ items: any[]; total: number }>(`/emails?${query.toString()}`)
  },
  getEmail: (emailId: string) => request<any>(`/emails/${emailId}`),
  getEmailThread: (emailId: string) => request<any>(`/emails/${emailId}/thread`),
  syncEmails: (maxEmails = 50) => request<any>('/emails/sync', {
    method: 'POST',
    body: JSON.stringify({ max_emails: maxEmails }),
  }),

  // Tasks
  getTasks: (status?: string, priority?: string) => {
    const query = new URLSearchParams()
    if (status) query.append('status', status)
    if (priority) query.append('priority', priority)
    return request<any[]>(`/tasks?${query.toString()}`)
  },
  createTask: (task: { title: string; due_date_str?: string; priority?: Priority }) =>
    request<any>('/tasks', { method: 'POST', body: JSON.stringify(task) }),
  updateTask: (taskId: string, patch: Partial<{ completed: boolean; title: string; due_date_str: string; priority: Priority }>) =>
    request<any>(`/tasks/${taskId}`, { method: 'PATCH', body: JSON.stringify(patch) }),
  deleteTask: (taskId: string) => request<any>(`/tasks/${taskId}`, { method: 'DELETE' }),

  // Intelligence
  generateReply: (emailId: string, style = 'professional', customInstructions?: string) =>
    request<any>(`/emails/${emailId}/generate-reply`, {
      method: 'POST',
      body: JSON.stringify({ style, custom_instructions: customInstructions }),
    }),
  summarizeThread: (emailId: string) => request<any>(`/emails/${emailId}/summarize`, { method: 'POST' }),

  // Dashboard & Briefings
  getDashboardOverview: () => request<any>('/dashboard/overview'),
  getDailyBriefing: () => request<any>('/dashboard/briefing'),
  refreshDailyBriefing: () => request<any>('/dashboard/briefing/refresh', { method: 'POST' }),
  getAnalytics: () => request<any>('/analytics'),
}
