import assert from 'node:assert/strict'
import { randomBytes, randomInt, randomUUID } from 'node:crypto'

const target = new URL(process.argv[2] ?? 'http://127.0.0.1:3101')
if (target.protocol !== 'https:' && !['127.0.0.1', 'localhost'].includes(target.hostname)) {
  throw new Error('Credentialed checks require a loopback or HTTPS API.')
}
if (target.username || target.password || target.pathname !== '/') throw new Error('Provide only the base URL.')

async function call(path, status, { body, cookie, origin } = {}) {
  const response = await fetch(new URL('/api' + path, target), {
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      ...(body === undefined ? {} : { 'Content-Type': 'application/json', Origin: origin ?? target.origin }),
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(10000),
  })
  assert.equal(response.status, status, path)
  assert.match(response.headers.get('content-type') ?? '', /^application\/json/, path)
  return { data: await response.json(), response }
}

async function testAccount(label) {
  const account = label + '-' + randomUUID() + '@example.test'
  const password = randomBytes(24).toString('base64url')
  const phone='139'+String(randomInt(0,100_000_000)).padStart(8,'0')
  const form = { name: '发布验收 ' + label, email: account, phone, password, confirmation: password }
  await call('/auth/register', 422, { body: {...form,phone:''} })
  await call('/auth/register', 422, { body: {...form,name:'长'.repeat(31)} })
  await call('/auth/register', 201, { body: form })
  await call('/auth/register', 409, { body: form })
  await call('/auth/login', 401, { body: { account, password: 'incorrect-password' } })
  const { response, data } = await call('/auth/login', 200, { body: { account, password } })
  assert.equal(data.success, true)
  const header = response.headers.get('set-cookie')
  assert.match(header ?? '', /^pv_session=[A-Za-z0-9_-]+;/)
  assert.match(header, /HttpOnly/i)
  assert.match(header, /SameSite=Strict/i)
  const cookie = header.split(';')[0]
  const session = (await call('/auth/session', 200, { cookie })).data
  assert.equal(session.email, account)
  assert.equal(session.phone, phone)
  await call('/auth/register', 422, {body:{...form,email:'collision-'+account,phone:'+86 '+phone.slice(0,3)+'-'+phone.slice(3)}})
  const byPhone=await call('/auth/login',200,{body:{account:'+86 '+phone,password}})
  await call('/auth/logout',200,{cookie:byPhone.response.headers.get('set-cookie').split(';')[0],body:{}})
  assert.equal(session.role, 'user')
  assert(!('passwordHash' in session))
  return { cookie, id: session.id }
}

assert.equal((await call('/meta', 200)).data.mode, 'real')
await call('/auth/session', 401)
await call('/auth/register', 403, { body: {}, origin: 'https://example.invalid' })
await call('/projects', 401)
const owner = await testAccount('owner')
const other = await testAccount('member')
const projectForm = { name: 'ProjectVista 发布验收 ' + randomUUID().slice(0, 8), customer: '自动验收', description: '首发真实读写' }
const { data: { id } } = await call('/projects', 201, { cookie: owner.cookie, body: projectForm })
const path = '/projects/' + id
assert((await call('/projects', 200, { cookie: owner.cookie })).data.some(row => row.id === id && row.myRole === 'owner'))
assert(!(await call('/projects', 200, { cookie: other.cookie })).data.some(row => row.id === id))
const view = (await call(path, 200, { cookie: owner.cookie })).data
assert.equal(view.description, projectForm.description)
assert.equal(view.ownerId, owner.id)
assert(view.members.some(member => member.userId === owner.id && member.role === 'owner'))
assert(view.people.some(person => person.id === owner.id))
await call(path, 403, { cookie: other.cookie })
await call(path + '/info', 403, { cookie: other.cookie, body: projectForm })
await call(path + '/info', 200, { cookie: owner.cookie, body: { ...projectForm, description: '保存后复查' } })
assert.equal((await call(path, 200, { cookie: owner.cookie })).data.description, '保存后复查')
await call(path + '/members', 200, { cookie: owner.cookie, body: { userId: other.id, role: 'viewer' } })
const viewer = (await call(path, 200, { cookie: other.cookie })).data
assert.equal(viewer.myRole, 'viewer')
assert.deepEqual(viewer.candidates, [])
await call(path + '/info', 403, { cookie: other.cookie, body: projectForm })
await call(path + '/members/' + other.id, 200, { cookie: owner.cookie, body: { role: 'editor' } })
assert.equal((await call(path, 200, { cookie: other.cookie })).data.myRole, 'editor')
await call(path + '/members/' + other.id + '/remove', 200, { cookie: owner.cookie, body: {} })
await call(path, 403, { cookie: other.cookie })
await call(path + '/requirements', 501, { cookie: owner.cookie })
await call('/auth/logout', 200, { cookie: owner.cookie, body: {} })
await call('/auth/session', 401, { cookie: owner.cookie })
await call('/auth/logout', 200, { cookie: other.cookie, body: {} })
console.log('Verified registration, login, project create/update/read, membership isolation and logout.')
console.log('Retained acceptance project ID:', id)
