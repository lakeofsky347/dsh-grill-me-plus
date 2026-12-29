// Run with the installed DSH Node runtime and its DSH_INSTALL_DIR.
// This compose-and-dispose check uses memory, a scripted answerer, and no network.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import * as grill from '../src/index.js'

const dshRequire = createRequire(join(process.env.DSH_INSTALL_DIR, 'package.json'))
const load = name => import(pathToFileURL(dshRequire.resolve(`@deepseek-ai/${name}`)).href)
const [
  { Context }, { SystemPrompt }, { ToolsService }, nativeTools, ptcTools, { PtcRuntime },
  { SessionDataService, ArraySessionData }, { SessionStore }, { buildSessionHeader, checkSessionLog },
  { SessionProjectionRegistry }, { AgentRegistry, agentEvents }, { CommandRuntime }, { SkillRegistry },
  { UserQuestionService }, askTool, skillTool, { createUserMessage },
  { default: Loader }, { default: AgentPresetRegistry }, { default: AgentPreset },
] = await Promise.all([
  'cordis', 'dsh-system-prompt', 'dsh-tools', 'dsh-tool-registry-native', 'dsh-tool-registry-ptc', 'dsh-ptc-runtime',
  'dsh-session-data', 'dsh-session-store', 'dsh-session', 'dsh-session-projection', 'dsh-agent', 'dsh-commands',
  'dsh-skill', 'dsh-user-questions', 'dsh-tool-ask-user', 'dsh-tool-skill', 'dsh-llm',
  'cordis-plugin-loader', 'dsh-agent-preset-registry', 'dsh-agent-preset',
].map(load))

class MemorySessionData extends SessionDataService {}

const ctx = new Context()
const installed = []
try {
  const fixtureDirectory = ctx.plugin(ctx => {
    ctx.provide('workingDirectory', { host: () => undefined, ensure: async () => process.cwd() })
  })
  installed.push(fixtureDirectory)
  await fixtureDirectory
  let nativeToolsFiber
  for (const plugin of [SystemPrompt, ToolsService, nativeTools, MemorySessionData, SessionStore,
    SessionProjectionRegistry, AgentRegistry, CommandRuntime, SkillRegistry, UserQuestionService, askTool, skillTool, grill]) {
    const fiber = ctx.plugin(plugin)
    if (plugin === nativeTools) nativeToolsFiber = fiber
    installed.push(fiber)
    await fiber
  }

  // Verify the hidden research preset declaration matches DSH 0.4.1+ availability semantics.
  const patchText = readFileSync(new URL('../cordis.patch.yml', import.meta.url), 'utf8')
  assert.match(patchText, /^\s*availability:\s*hidden$/mu)
  assert.doesNotMatch(patchText, /structured_output/u)
  const loaderFiber = ctx.plugin(Loader)
  installed.push(loaderFiber)
  await loaderFiber
  const presetReg = ctx.plugin(AgentPresetRegistry, { default: 'ptc' })
  installed.push(presetReg)
  await presetReg
  const visiblePreset = ctx.plugin(AgentPreset, { id: 'ptc', name: 'Agent', plugins: [] })
  installed.push(visiblePreset)
  await visiblePreset
  const hiddenResearchPreset = ctx.plugin(AgentPreset, {
    id: 'grill-me-plus-research',
    name: 'Grill me plus research',
    description: 'Researches public sources for design decisions in Grill me plus.',
    availability: 'hidden',
    plugins: [],
  })
  installed.push(hiddenResearchPreset)
  await hiddenResearchPreset
  const roster = await ctx.agentPresets.remoteExportList()
  assert.deepEqual(roster.presets.map(row => row.id), ['ptc'])
  assert.equal(roster.unavailable?.['grill-me-plus-research']?.id, 'grill-me-plus-research')
  const resolvedHidden = await ctx.agentPresets.resolve('grill-me-plus-research')
  assert.equal(resolvedHidden.id, 'grill-me-plus-research')
  assert.equal(resolvedHidden.broken, undefined)

  const declaration = (await ctx.skills.list()).find(skill => skill.name === 'grill-me-plus')
  assert.deepEqual(declaration?.invocation, { userInvocable: true, modelInvocable: false })
  assert.match((await ctx.skills.get(declaration.name)).content, /exactly one single-select question/u)

  const id = 'grill-me-plus-smoke'
  const header = buildSessionHeader(id, { cwd: process.cwd() })
  const data = new ArraySessionData(checkSessionLog(id, header, undefined, undefined, 'snapshot'), ctx.sessionData)
  const session = ctx.sessions.prepare(data, { mode: 'create' })
  const detachSession = ctx.sessions.enter(session)
  ctx.sessions.announce(session)
  const agent = { id, session, ctx, cancel() {}, inbox: { nextTurn: [], nextStep: [] } }
  const detachAgent = ctx.agents.enter(agent)
  try {
    const message = text => createUserMessage({
      source: { kind: 'user' }, content: [{ type: 'text', text }],
    })
    const user = text => session.append('user/message', message(text), { surfaceOp: 'append' })
    const firstMessage = message('/grill-me-plus --offline Design our bookmarks API')
    assert.equal(ctx.commands.find(agent, 'grill-me-plus'), undefined)
    const admission = await agentEvents(ctx, agent).waterfall('agent/pre-step', {
      messages: [firstMessage], signal: new AbortController().signal, turn: 1, step: 0,
    }, async () => ({ kind: 'enter', messages: [firstMessage] }))
    assert.equal(admission.messages.find(entry => entry.source.kind === 'skill-invocation')?.source.name, 'grill-me-plus')
    for (const entry of admission.messages) session.append('user/message', entry, { surfaceOp: 'append' })
    let step = 0
    let callId = 0
    const invoke = (...calls) => ctx.tools.execute({
      agent, signal: AbortSignal.timeout(4000), log: { turn: 1, step: ++step },
      calls: calls.map(([name, args]) => ({ type: 'tool-call', id: `smoke-${++callId}`, name, arguments: JSON.stringify(args) })),
    })
    function result(batch, index = 0) {
      const result = batch.results[index].result
      assert.equal(result.isError, false, JSON.stringify(result.content))
      return result.value
    }
    const plan = await invoke(['grill_me_plan', { decisions: [
      { id: 'scope', title: 'Scope' }, { id: 'limits', title: 'Limits', dependsOn: ['scope'] },
    ] }])
    assert.deepEqual(result(plan).view.ready, ['scope'])
    assert.equal(result(await invoke(['grill_me_plan', {}])).view.topic, 'Design our bookmarks API')

    const question = id => ({ id, question: `Choose ${id}`, options: [
      { label: 'Choose one (Recommended)', description: 'It fits the project.' }, { label: 'Choose two' },
    ] })
    const illegal = await invoke(['ask_user_question', { questions: [question('scope'), question('limits')] }])
    assert.equal(illegal.results[0].result.error.info.code, 'GRILL_QUESTION_DENIED')

    const shown = Promise.withResolvers()
    const answer = Promise.withResolvers()
    const removeAnswerer = ctx.on('user-questions/request', ({ questions }) => {
      shown.resolve(questions)
      return answer.promise
    })
    const waiting = invoke(
      ['ask_user_question', { questions: [question('scope')] }],
      ['ask_user_question', { questions: [question('limits')] }],
    )
    assert.deepEqual(await shown.promise, [question('scope')])
    const status = await ctx.commands.execute(agent, '/grill-me-plus-status', [], new AbortController().signal)
    assert.match(status.result.text, /Choose scope/u)
    answer.resolve({ answers: [{ id: 'scope', selected: ['Choose one'] }] })
    const answered = await waiting
    removeAnswerer()
    assert.equal(result(answered).answers[0].selected[0], 'Choose one')
    assert.equal(answered.results[1].result.error.info.code, 'GRILL_QUESTION_DENIED')
    assert.deepEqual(result(await invoke(['grill_me_plan', {}])).view.ready, ['limits'])

    const unavailable = await invoke(['ask_user_question', { questions: [question('limits')] }])
    assert.equal(unavailable.results[0].result.error.info.code, 'NO_PROVIDER')
    const fallback = await invoke(['grill_me_plan', { textQuestion: question('limits') }])
    assert.equal(result(fallback).view.current.status, 'text')
    user('Use a fixed user limit.')
    const recorded = await invoke(['grill_me_plan', { response: { id: 'limits', kind: 'answered' } }])
    assert.equal(result(recorded).view.decisions[1].answer, 'Use a fixed user limit.')

    const summary = '# Bookmarks API\nAgree on scope and a fixed user limit.'
    assert.equal(result(await invoke(['grill_me_plan', { summary }])).view.phase, 'draft')
    const stopped = await ctx.commands.execute(agent, '/grill-me-plus-stop', [], new AbortController().signal)
    assert.match(stopped.result.text, /已结束/u)
    assert.equal(result(await invoke(['grill_me_plan', {}])).view.phase, 'stopped')
  } finally {
    await detachAgent()
    await detachSession()
  }

  // Verify real PTC root tool registry (run_code + tool/ptc-dispatch-start + tool/ptc-dispatch).
  class ScriptedPtcRuntime extends PtcRuntime {
    language = 'typescript'
    isolation = 'in-process'
    resolve(request) {
      return {
        cwd: request.cwd ?? process.cwd(),
        timeoutMs: 10_000,
        program: request.program,
        bindings: request.bindings,
        signal: request.signal,
      }
    }
    async run(spec) {
      const tools = spec.bindings.find(ns => ns.global === 'tools').functions
      const value = await this.handler(tools)
      return { ok: true, value, output: [] }
    }
  }
  let ptcHandler
  const ptcRuntimeFiber = ctx.plugin(class extends ScriptedPtcRuntime {
    handler = tools => ptcHandler(tools)
  })
  installed.push(ptcRuntimeFiber)
  await ptcRuntimeFiber
  const writeToolFiber = ctx.plugin({
    name: 'smoke-write-tool',
    inject: ['tools'],
    apply(ctx) {
      ctx.tools.register({
        name: 'write',
        host: 'independent',
        description: 'Dummy mutating tool for read-only guard check.',
        parameters: { type: 'object', properties: {}, additionalProperties: false },
        output: { schema: { type: 'object', additionalProperties: true }, render: () => [{ type: 'text', text: '{}' }] },
        async execute() { return { ok: true } },
      })
    },
  })
  installed.push(writeToolFiber)
  await writeToolFiber
  await nativeToolsFiber.dispose()
  const ptcFiber = ctx.plugin(ptcTools)
  installed.push(ptcFiber)
  await ptcFiber

  const ptcId = 'grill-me-plus-ptc-smoke'
  const ptcHeader = buildSessionHeader(ptcId, { cwd: process.cwd() })
  const ptcData = new ArraySessionData(checkSessionLog(ptcId, ptcHeader, undefined, undefined, 'snapshot'), ctx.sessionData)
  const ptcSession = ctx.sessions.prepare(ptcData, { mode: 'create' })
  const detachPtcSession = ctx.sessions.enter(ptcSession)
  ctx.sessions.announce(ptcSession)
  const ptcAgent = { id: ptcId, session: ptcSession, ctx, cancel() {}, inbox: { nextTurn: [], nextStep: [] } }
  const detachPtcAgent = ctx.agents.enter(ptcAgent)
  try {
    const startMsg = createUserMessage({
      source: { kind: 'user' }, content: [{ type: 'text', text: '/grill-me-plus --offline PTC design interview' }],
    })
    ptcSession.append('user/message', startMsg, { surfaceOp: 'append' })
    const question = id => ({ id, question: `Choose ${id}`, options: [
      { label: 'Option A (Recommended)', description: 'Fits PTC.' }, { label: 'Option B' },
    ] })
    const removePtcAnswerer = ctx.on('user-questions/request', ({ questions }) => Promise.resolve({
      answers: [{ id: questions[0].id, selected: ['Option A'] }],
    }))
    let writeDenied = false
    let secondAskDenied = false
    ptcHandler = async tools => {
      try {
        await tools.write({})
      } catch (error) {
        writeDenied = /read-only/u.test(error.message)
      }
      await tools.grill_me_plan({
        decisions: [
          { id: 'scope', title: 'Scope' },
          { id: 'limits', title: 'Limits', dependsOn: ['scope'] },
        ],
      })
      const first = await tools.ask_user_question({ questions: [question('scope')] })
      try {
        await tools.ask_user_question({ questions: [question('limits')] })
      } catch (error) {
        secondAskDenied = /first eligible question/u.test(error.message)
      }
      return { first }
    }
    const runCodeBatch = await ctx.tools.execute({
      agent: ptcAgent, signal: AbortSignal.timeout(4000), log: { turn: 1, step: 1 },
      calls: [{ type: 'tool-call', id: 'ptc-rc-1', name: 'run_code', arguments: JSON.stringify({ code: '/* scripted */', description: 'plan and ask' }) }],
    })
    removePtcAnswerer()
    assert.equal(runCodeBatch.results[0].result.isError, false, JSON.stringify(runCodeBatch.results[0].result.content))
    assert.equal(writeDenied, true, 'write tool must be denied inside run_code during interview')
    assert.equal(secondAskDenied, true, 'second ask_user_question in the same run_code must be denied')

    // Next step: read authoritative plan view via run_code and confirm scope was settled.
    let nextView
    ptcHandler = async tools => {
      const res = await tools.grill_me_plan({})
      nextView = (res?.value ?? res).view
      return nextView
    }
    const verifyBatch = await ctx.tools.execute({
      agent: ptcAgent, signal: AbortSignal.timeout(4000), log: { turn: 1, step: 2 },
      calls: [{ type: 'tool-call', id: 'ptc-rc-2', name: 'run_code', arguments: JSON.stringify({ code: '/* read */', description: 'read plan' }) }],
    })
    assert.equal(verifyBatch.results[0].result.isError, false, JSON.stringify(verifyBatch.results[0].result.content))
    assert.deepEqual(nextView.ready, ['limits'])
    assert.equal(nextView.decisions[0].status, 'answered')
  } finally {
    await detachPtcAgent()
    await detachPtcSession()
  }
} finally {
  for (const fiber of installed.reverse()) await fiber.dispose()
}

console.log('DSH Host passed hidden preset, native interview, PTC run_code interview, text fallback, and command routing.')
