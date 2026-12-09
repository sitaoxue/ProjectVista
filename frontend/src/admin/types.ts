export type ProjectRole = 'owner' | 'editor' | 'viewer'
export type PlatformRole = 'admin' | 'user'
export type MaterialType = 'DOCX' | 'XLSX' | 'PDF' | '文字'
export type ParseStatus = 'pending' | 'running' | 'parsed' | 'failed'
export type TaskStatus = 'running' | 'done' | 'failed'
export type RequirementStatus = 'review' | 'clarify' | 'confirmed'
export type Source = 'ai' | 'manual'

export interface User {
  id: string
  account: string
  email: string
  phone?: string
  phoneGenerated?: boolean
  name: string
  department: string
  role: PlatformRole
  enabled: boolean
  createdAt: string
}
export interface ProjectInfo {
  id: string
  name: string
  customer: string
  type?: string
  stage?: string
  status?: string
  description: string
  ownerId: string
  updatedAt: string
}
export interface ProjectSummary extends ProjectInfo {
  ownerName: string
  myRole: ProjectRole
}
export interface Member {
  userId: string
  role: ProjectRole
  joinedAt: string
}
export type Person = Pick<User, 'id' | 'account' | 'name'>
export interface Extract { position: string; text: string }
export interface Material {
  id: string
  name: string
  type: MaterialType
  uploadedBy: string
  uploadedAt: string
  status: ParseStatus
  extracts: Extract[]
  text?: string
  file?: boolean
  reason?: string
}
export interface Citation extends Extract { materialId: string }
export type MaterialPreviewData =
  | {kind:'PDF'; pages:number}
  | {kind:'DOCX'; blocks:({kind:'paragraph'; text:string} | {kind:'table'; rows:string[][]})[]}
  | {kind:'XLSX'; sheets:string[]}
export interface SheetPreview { rows:string[][]; truncated:boolean }
export interface Requirement {
  id: string
  code: string
  title: string
  type: string
  description: string
  source: Source
  status: RequirementStatus
  updatedAt: string
  citations: Citation[]
  originKey?: string
}
export interface Question {
  id: string
  requirementId: string
  title: string
  answer: string
  resolved: boolean
}
export interface Task {
  id: string
  materialIds: string[]
  status: TaskStatus
  createdAt: string
  finishedAt?: string
  reason?: string
  results: string[]
  retryOf?: string
}
export interface Version {
  id: string
  label: string
  author: string
  createdAt: string
  summary: string
  items: Requirement[]
  questions: Question[]
}
export interface Project extends ProjectInfo {
  members: Member[]
  materials: Material[]
  requirements: Requirement[]
  questions: Question[]
  tasks: Task[]
  versions: Version[]
}
export interface ProjectView extends Project {
  ownerName: string
  myRole: ProjectRole
  people: Person[]
  candidates: Person[]
}
export interface AuditEntry {
  id: string
  actor: string
  action: string
  target: string
  at: string
  result: string
}
