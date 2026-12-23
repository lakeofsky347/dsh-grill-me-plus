import assert from 'node:assert/strict'
import { test } from 'node:test'
import { interviewGuard } from '../src/index.js'
import {
  ASK_TOOL, PLAN_TOOL, QUESTION_DENIED, applyPlan, interviewProjection, parseStart, readyDecisions, readOnly,
} from '../src/interview.js'

const question = (id, options = [
  { label: 'Option A (Recommended)', description: 'Reduces the cost of changing the decision.' },
  { label: 'Option B', description: 'Prioritizes a different constraint.' },
]) => ({ questions: [{ id, question: `Which choice should we make for ${id}?`, options }] })

function createLog({ inheritedCount = 0, header = {} } = {}) {
  let state = interviewProjection.init(header, inheritedCount)
  let seq = 0
  const push = (type, data) => {
    state = interviewProjection.apply(state, { seq: seq++, time: 1, type, data })
  }
  const result = (callId, value, error, meta) => {
    push('tool/result', {
      message: { toolCallId: callId, content: [{ type: 'text', text: JSON.stringify(value) }] }, error, meta,
    })
  }
  return {
    push,
    result,
    get run() { return state.run },
    user(content, source = { kind: 'user' }) {
      push('user/message', { source, content: [{ type: 'text', text: content }] })
    },
    plan(args) {
      const callId = `plan-${seq}`
      const next = applyPlan(state.run, args, seq)
      push('tool/call', { name: PLAN_TOOL, callId })
      result(callId, {}, undefined, { protocol: 'grill-me-plus', interviewId: state.run.id, state: next })
    },
    ask(callId, args, step = 1) {
      push('tool/call', { name: ASK_TOOL, callId, arguments: JSON.stringify(args), turn: 1, step })
    },
  }
}

test('explicit slash skill starts a session and accepts only leading mode flags', () => {
  assert.deepEqual(parseStart('/grill-me-plus --deep 评估队列迁移'), { mode: 'deep', topic: '评估队列迁移' })
  assert.deepEqual(parseStart('/grill-me-plus --offline --deep Choose a database'), { mode: 'offline', topic: 'Choose a database' })
  assert.deepEqual(parseStart('/grill-me-plus Evaluate --offline support'), { mode: 'auto', topic: 'Evaluate --offline support' })
  assert.equal(parseStart('/grill-me-plus-stop'), null)
  const log = createLog({ inheritedCount: 1 })
  log.user('/grill-me-plus an inherited interview')
  log.user('/grill-me-plus an automated suggestion', { kind: 'subagent' })
  log.user('Discussing /grill-me-plus in prose')
  assert.equal(log.run, null)
  log.user('/grill-me-plus a fresh topic')
  assert.equal(log.run.topic, 'a fresh topic')
})

test('only one native question opens per step and an unresolved dependency stays closed', () => {
  const log = createLog()
  log.user('/grill-me-plus Choose the storage model')
  log.plan({ decisions: [
    { id: 'store', title: 'Storage' },
    { id: 'sync', title: 'Synchronization', dependsOn: ['store'] },
    { id: 'timeline', title: 'Delivery schedule' },
  ] })
  assert.deepEqual(readyDecisions(log.run).map(decision => decision.id), ['store', 'timeline'])
  const args = question('store')
  const multi = { questions: [...args.questions, ...question('timeline').questions] }
  log.ask('multi', multi)
  assert.equal(interviewGuard(log.run, { name: ASK_TOOL, callId: 'multi', arguments: multi }, () => []).info.code, QUESTION_DENIED)
  log.ask('store', args)
  assert.equal(interviewGuard(log.run, { name: ASK_TOOL, callId: 'store', arguments: args }, () => []), undefined)
  log.result('store', { answers: [{ id: 'store', selected: ['Option A'] }] })
  log.ask('stale-batch', question('timeline'))
  assert.equal(log.run.card, null)
  log.ask('next-step', question('sync'), 2)
  assert.equal(log.run.card.question.id, 'sync')
})

test('custom answers remain on the current decision until interpreted and skips stay deferred', () => {
  const log = createLog()
  log.user('/grill-me-plus Investigate local export')
  log.plan({ decisions: [
    { id: 'format', title: 'Format' },
    { id: 'headers', title: 'Headers', dependsOn: ['format'] },
  ] })
  log.ask('q1', question('format'))
  log.result('q1', { answers: [{ id: 'format', selected: [], custom: 'What would work in Excel?' }] })
  assert.equal(log.run.card.status, 'review-answer')
  log.ask('q2', question('headers'), 2)
  assert.equal(log.run.card.question.id, 'format')
  log.plan({ response: { id: 'format', kind: 'clarify' } })
  log.ask('q3', question('format'), 3)
  log.result('q3', { answers: [{ id: 'format', selected: [] }] })
  assert.equal(log.run.decisions[0].status, 'deferred')
  assert.equal(log.run.decisions[0].answer, undefined)
  assert.deepEqual(readyDecisions(log.run), [])
  assert.equal(applyPlan(log.run, { summary: '# Export\nFormat and headers remain open.' }, 9).phase, 'draft')
})

test('opening an upstream decision invalidates the downstream answers only', () => {
  const log = createLog()
  log.user('/grill-me-plus Architecture')
  log.plan({ decisions: [
    { id: 'database', title: 'Database' },
    { id: 'replication', title: 'Replication', dependsOn: ['database'] },
    { id: 'cost', title: 'Cost' },
  ] })
  for (const [step, id] of ['database', 'replication', 'cost'].entries()) {
    log.ask(id, question(id), step)
    log.result(id, { answers: [{ id, selected: ['Option B'] }] })
  }
  const reopened = applyPlan(log.run, { reopen: ['database'] }, 20)
  assert.deepEqual(reopened.decisions.map(decision => decision.status), ['open', 'open', 'answered'])
  assert.equal(reopened.decisions[1].answer, undefined)
  assert.equal(reopened.decisions[2].answer, 'Option B')
  assert.throws(() => applyPlan(reopened, { decisions: [
    { id: 'database', title: 'Database', dependsOn: ['replication'] },
  ] }, 20), /cycle/u)
})

test('a research completion cannot change the open question and only current work satisfies a fact gate', () => {
  const log = createLog()
  log.user('/grill-me-plus --deep Choose our subscription policy')
  log.plan({ decisions: [{ id: 'locale', title: 'Launch markets', research: true }, { id: 'tone', title: 'Tone' }] })
  log.ask('locale', question('locale'))
  const exec = { name: ASK_TOOL, callId: 'locale', arguments: question('locale') }
  assert.match(interviewGuard(log.run, exec, () => [{ status: 'running' }]).reason, /pending/u)
  assert.match(interviewGuard(log.run, exec, () => [{ status: 'completed' }, { status: 'queued' }]).reason, /pending/u)
  assert.match(interviewGuard(log.run, exec, () => [{ status: 'completed', invalidatedAt: 3 }]).reason, /Start/u)
  assert.equal(interviewGuard(log.run, exec, () => [], () => true), undefined)
  log.result('locale', {}, { code: QUESTION_DENIED })
  log.ask('tone', question('tone'), 2)
  log.result('research-finished', { task: { status: 'completed' } })
  assert.equal(log.run.card.question.id, 'tone')
  assert.equal(log.run.card.status, 'waiting')
  log.result('tone', { answers: [{ id: 'tone', selected: ['Option A'] }] })
  log.ask('locale-again', question('locale'), 3)
  assert.equal(interviewGuard(log.run, { ...exec, callId: 'locale-again' }, () => [{ status: 'completed' }]), undefined)
})

test('recovery recognizes durable native replies and keeps safeguards until a new human turn', () => {
  const log = createLog()
  log.user('/grill-me-plus --offline Rollback approach')
  log.plan({ decisions: [{ id: 'rollout', title: 'Rollout' }] })
  log.ask('rollout', { ...question('rollout'), timeout: -1 })
  log.result('rollout', {}, { code: 'TOOL_OUTCOME_UNKNOWN' })
  log.user('{"answers":[{"id":"rollout","selected":["Option A"]}]}', { kind: 'user-question-reply', callId: 'rollout' })
  assert.equal(log.run.decisions[0].status, 'answered')
  assert.equal(log.run.card, null)
  log.plan({ summary: '# Rollback\nUse Option A.' })
  const confirm = question('confirm', [
    { label: 'Confirm the decisions (Recommended)', description: 'Accept this draft.' },
    { label: 'Request changes', description: 'Revise the draft.' },
  ])
  log.ask('review', confirm, 2)
  log.result('review', { answers: [{ id: 'confirm', selected: [] }] })
  assert.equal(log.run.phase, 'draft')
  assert.equal(log.run.deferredReview, true)
  log.user('I am ready to review.')
  log.ask('review2', confirm, 3)
  log.result('review2', { answers: [{ id: 'confirm', selected: ['Confirm the decisions'] }] })
  assert.equal(log.run.phase, 'confirmed')
  assert.equal(readOnly(log.run), true)
  assert.match(interviewGuard(log.run, { name: 'write' }, () => []), /read-only/u)
  log.user('Implement what we agreed.')
  assert.equal(readOnly(log.run), false)
})

test('stopping the interview persists and text fallback waits for a real answer', () => {
  const log = createLog()
  log.user('/grill-me-plus')
  log.plan({ textQuestion: { id: 'topic', question: 'What would you like to discuss?' } })
  log.user('I choose a public API', { kind: 'subagent' })
  assert.throws(() => applyPlan(log.run, { response: { id: 'topic', kind: 'answered' } }, 5), /no new user answer/u)
  log.user('A public API rollout')
  log.plan({ response: { id: 'topic', kind: 'answered' } })
  assert.equal(log.run.topic, 'A public API rollout')
  log.push('command/run', { name: 'grill-me-plus-stop', source: { kind: 'user' }, commandId: 'stop' })
  assert.equal(log.run.stoppedBy, 'stop')
  assert.equal(log.run.phase, 'stopped')
})
