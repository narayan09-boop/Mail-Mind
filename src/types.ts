export type Priority = 'critical' | 'high' | 'medium' | 'low'

export type Mail = {
  id: string
  sender: string
  senderEmail: string
  initials: string
  subject: string
  preview: string
  body: string[]
  time: string
  category: string
  priority: Priority
  unread: boolean
  summary: string
  keyInfo: string[]
}

export type Task = {
  id: string
  title: string
  source: string
  sourceId: string
  due: string
  priority: Priority
  completed: boolean
}

export type AppData = {
  mail: Mail[]
  tasks: Task[]
}
