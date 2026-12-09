import { randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { demoAccount } from '../demo-account.ts'
import { demoProjects, seed } from './seed.ts'
import type { DeliveryData } from './delivery.ts'
import type { Design } from '../../src/warehouse/types.ts'
import type { Project, Requirement, User } from '../../src/admin/types.ts'

const root = fileURLToPath(new URL('../../../.tools/workspace-data/', import.meta.url))
export const dataDirectory = resolve(process.env.PROJECTVISTA_DATA_DIR ?? root)
export const uploads = resolve(dataDirectory, 'files')
const database = resolve(dataDirectory, 'workspace.json')
const demoCredential = () => passwordHash(demoAccount.password)

export function passwordHash(password: string) {
  const salt = randomBytes(16).toString('hex')
  return { salt, hash: scryptSync(password, salt, 64).toString('hex') }
}

export function matchesPassword(password: string, user: { salt: string; hash: string }) {
  return timingSafeEqual(scryptSync(password, user.salt, 64), Buffer.from(user.hash, 'hex'))
}

export const now = () => new Date().toISOString()
export const id = () => randomUUID()

type StoredData = ReturnType<typeof seed> & {designs?: Design[]; delivery?:Record<string,DeliveryData>}
mkdirSync(uploads,{recursive:true,mode:0o700})
const data: StoredData = existsSync(database) ? JSON.parse(readFileSync(database,'utf8')) : seed(demoCredential())
export const state = Object.assign(data,{designs:data.designs??[],delivery:data.delivery??{}})

export function save() {
  mkdirSync(dirname(database),{recursive:true,mode:0o700})
  const staged = database + '.tmp'
  writeFileSync(staged, JSON.stringify(data,null,2), {mode:0o600})
  renameSync(staged,database)
}

let updated=!existsSync(database)
const usedPhones=new Set(state.users.flatMap(account=>account.phone?[account.phone.toLowerCase()]:[]))
for (const account of state.users) {
  if (account.phone?.trim()) continue
  const base='SYS-'+account.id
  let phone=base
  for(let suffix=2;usedPhones.has(phone.toLowerCase());suffix++) phone=base+'-'+suffix
  usedPhones.add(phone.toLowerCase())
  account.phone=phone
  account.phoneGenerated=true
  updated=true
}
for (const project of demoProjects(state.users)) {
  if(state.projects.some(row=>row.id===project.id)) continue
  state.projects.push(project)
  updated=true
}
if(updated) save()

export function userPublic(user: (typeof data.users)[number]): User {
  const { salt: _salt, hash: _hash, ...visible } = user
  return visible
}

export function nextRequirement(project: Project, input: Omit<Requirement,'id'|'code'|'updatedAt'>) {
  const number = Math.max(0,...project.requirements.map(r=>Number(r.code.split('-').at(-1))))+1
  const row: Requirement = {id:id(),code:'REQ-'+String(number).padStart(3,'0'),updatedAt:now(),...input}
  project.requirements.push(row)
  return row
}
