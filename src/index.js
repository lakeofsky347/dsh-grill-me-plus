import { readFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  affectedDecisions, applyPlan, ASK_TOOL, interviewProjection, interviewView, isInterview,
  PLAN_TOOL, QUESTION_DENIED, questionProblem, readOnly, RESEARCH_TOOL, RUN_CODE_TOOL, SKILL, STATUS_COMMAND, STOP_COMMAND,
} from './interview.js'
import { createResearch } from './research.js'

export const name = SKILL
export const inject = ['agents', 'commands', 'sessionProjections', 'skills', 'systemPrompt', 'tools']

const skillPath = fileURLToPath(new URL('../skills/grill-me-plus/SKILL.md', import.meta.url))
const safeTools = new Set([ASK_TOOL, PLAN_TOOL, RESEARCH_TOOL, RUN_CODE_TOOL, 'read', 'glob', 'grep'])
const unfinishedResearch = new Set(['queued', 'running'])

const string = { type: 'string' }
const strings = { type: 'array', items: string }
const parameters = (properties, required = []) => ({
  type: 'object', properties, required, additionalProperties: false,
})
const text = value => [{ type: 'text', text: JSON.stringify(value) }]
const objectOutput = { type: 'object', additionalProperties: true }

function skillContent() {
  return readFileSync(skillPath, 'utf8').replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/u, '').trim()
}

function questionDenied(reason) {
  return { reason, info: { name: 'GrillMeQuestionError', code: QUESTION_DENIED } }
}

function evidenceProblem(run, questionId, research, atLimit) {
  if (run.mode === 'offline' || !run.decisions.some(decision => decision.id === questionId && decision.research)) return undefined
  const current = research.filter(task => task.invalidatedAt === undefined && task.status !== 'expired')
  if (current.some(task => unfinishedResearch.has(task.status))) {
    return 'Its research is still pending. Ask an independent ready decision, or wait for this task.'
  }
  if (current.length > 0 || atLimit) return undefined
  return 'This decision needs a fact check. Start its research before asking.'
}

export function interviewGuard(run, exec, lookup, atLimit = () => false) {
  if (!readOnly(run)) return undefined
  if (!safeTools.has(exec.name)) {
    return 'Grill Me Plus is in read-only interview mode. Finish the interview and start implementation in a new user turn.'
  }
  if (exec.name === RUN_CODE_TOOL) {
    return exec.arguments?.sandbox_permissions === undefined
      ? undefined
      : 'Grill Me Plus is in read-only interview mode. Do not request wider sandbox permissions.'
  }
  if (exec.name !== ASK_TOOL) return undefined
  const problem = questionProblem(run, exec.arguments)
  if (problem) return questionDenied(problem)
  if (run.card?.status === 'text-ready') return questionDenied('No native question answerer is connected. Use textQuestion for the current question.')
  if (run.card?.callId !== exec.callId || run.card?.status !== 'waiting') {
    return questionDenied('Only the first eligible question from this model step may open a card.')
  }
  const supportsTimedWait = exec.definition?.parameters?.properties?.timeout !== undefined
  if (supportsTimedWait && exec.arguments.timeout !== -1) {
    return questionDenied('In this timed preset, pass timeout: -1 to wait for the answer.')
  }
  if (exec.arguments.timeout !== undefined && exec.arguments.timeout !== -1) {
    return questionDenied('The interview always waits until the user finishes the current question.')
  }
  const id = run.card.question.id
  const blocked = evidenceProblem(run, id, lookup(id), atLimit())
  return blocked ? questionDenied(blocked) : undefined
}

function plainPlanTool(read, research) {
  return {
    name: PLAN_TOOL,
    host: 'independent',
    description: 'Read or update the current Grill Me Plus decision graph. Call with no arguments to read it.',
    parameters: parameters({
      decisions: {
        type: 'array', maxItems: 24,
        description: 'Add or update decisions by stable id. A prerequisite id must refer to another decision. Set research on decisions that require outside evidence before asking.',
        items: parameters({ id: string, title: string, dependsOn: strings, research: { type: 'boolean' } }, ['id', 'title']),
      },
      reopen: { ...strings, description: 'Decision ids the user is revising. Dependent answers and research also reopen.' },
      response: {
        ...parameters({ id: string, kind: { type: 'string', enum: ['answered', 'deferred', 'clarify'] } }, ['id', 'kind']),
        description: 'Classify a new human free-text reply to the current question. Clarify keeps the same decision open.',
      },
      textQuestion: {
        ...parameters({
          id: string, question: string, header: string,
          options: { type: 'array', items: parameters({ label: string, description: string }, ['label']) },
        }, ['id', 'question']),
        description: 'Register one chat question only when the native card is unavailable. Render this single question in your reply and wait.',
      },
      summary: { ...string, description: 'Markdown decision draft after every reachable decision settles. Show it to the user, then ask for confirmation.' },
    }),
    output: {
      schema: objectOutput,
      render: (_args, value) => text(value.view),
      presentationMeta: (_args, value) => value.commit ?? null,
    },
    async execute(args, exec) {
      const agent = exec.agent
      const run = read(agent?.session)
      if (Object.keys(args).length === 0) return { view: interviewView(run) }
      if (!agent || !isInterview(run)) throw new Error('Start an interview with /grill-me-plus.')
      if (args.textQuestion) {
        const lookup = research.list(agent.id, run.id, args.textQuestion.id)
        const problem = evidenceProblem(run, args.textQuestion.id, lookup, research.atLimit(agent.id, run.id))
        if (problem) throw new Error(problem)
      }
      const next = applyPlan(run, args, agent.session.seq - 1)
      return {
        view: interviewView(next),
        commit: {
          protocol: SKILL,
          interviewId: run.id,
          state: next,
          invalidated: affectedDecisions(next.decisions, args.reopen ?? []),
        },
      }
    },
  }
}

function researchTool(read, research, track) {
  return {
    name: RESEARCH_TOOL,
    host: 'independent',
    description: 'Delegate an unresolved public fact to a read-only researcher, list tasks, or read source evidence from this interview.',
    parameters: parameters({
      action: { type: 'string', enum: ['start', 'list', 'read', 'wait'] },
      decisionId: { ...string, description: 'Decision the fact would change. Use discovery for a short public domain scan.' },
      id: { ...string, description: 'Research task id for read or wait.' },
      question: { ...string, description: 'Specific public fact to verify. Omit private project or conversation details.' },
      why: { ...string, description: 'How the answer would change a recommendation, in public terms.' },
      terms: { ...strings, description: 'Public search terms, including product versions or technical synonyms as needed.' },
      scope: { ...string, description: 'Relevant public version, region, date range, or source preference.' },
    }, ['action']),
    output: { schema: objectOutput, render: (_args, value) => text(value) },
    async execute(args, exec) {
      const agent = exec.agent
      const run = read(agent?.session)
      if (!agent || !run) throw new Error('Start an interview with /grill-me-plus.')
      if (args.action === 'list') return { tasks: research.list(agent.id, run.id, args.decisionId) }
      if (args.action === 'read') return { task: args.id ? research.read(agent.id, run.id, args.id) : null }
      if (!isInterview(run)) throw new Error('This interview no longer accepts research tasks.')
      if (args.action === 'wait') {
        if (!args.id) throw new Error('Pass the id of a research task to wait for it.')
        if (run.card) throw new Error('The current question is waiting for the user. Research can finish in the background.')
        return { task: await research.wait(agent.id, run.id, args.id, exec.signal) }
      }
      if ((!run.topic || !args.decisionId) || (args.decisionId !== 'discovery'
        && !run.decisions.some(decision => decision.id === args.decisionId && decision.status === 'open'))) {
        throw new Error('Choose an open decision id, or research discovery after the user gives a topic.')
      }
      track.set(agent.session, run.id)
      const { decisionId, question, why, terms, scope } = args
      return { task: await research.start({ agent, interviewId: run.id, mode: run.mode, decisionId, question, why, terms, scope }) }
    },
  }
}

function interviewContext(run) {
  if (!readOnly(run)) return ''
  if (run.phase === 'confirmed') return 'Grill Me Plus: the user confirmed the decision draft. Deliver the handoff and end this turn. Implementation requires a later user instruction.'
  if (run.phase === 'stopped') return 'Grill Me Plus: the interview was stopped. Acknowledge briefly and end this turn.'
  if (run.deferredReview) return 'Grill Me Plus: the user deferred review. Keep the draft unconfirmed and end this turn.'
  const current = run.card
  if (current?.status === 'text-ready' && !run.reply) {
    return 'Grill Me Plus: no native question answerer is connected. Register the current question as textQuestion, ask it once in chat and wait.'
  }
  const state = {
    mode: run.mode,
    phase: run.phase,
    hasTopic: Boolean(run.topic),
    currentQuestion: current ? { id: current.question.id, status: current.status } : null,
    hasNewFreeTextReply: Boolean(run.reply),
    needsRevisionDetail: run.revision,
    decisions: run.decisions.map(decision => ({ id: decision.id, status: decision.status })),
  }
  return 'Grill Me Plus is active. Use grill_me_plan with no arguments for the authoritative state. '
    + 'Ask one native ask_user_question with a leading recommended answer and alternatives, and wait. '
    + 'Classify a free-text reply to the current question before advancing. Use grill_me_research for decision-changing public facts. '
    + 'If a card is unavailable, register one textQuestion and wait for the user. Keep the interview strictly read-only, including inside run_code programs. '
    + `Interview state: ${JSON.stringify(state)}`
}

function statusText(run, tasks) {
  if (!run) return `当前没有访谈。输入 /${SKILL} 加主题开始。`
  const status = { interview: '访谈进行中', draft: '等待确认决策稿', confirmed: '决策稿已确认', stopped: '访谈已结束' }
  const finished = run.decisions.filter(decision => decision.status === 'answered').length
  const lines = [status[run.phase], `已回答 ${finished}/${run.decisions.length} 项决策。`]
  if (run.card) lines.push(`当前问题：${run.card.question.question}`)
  if (tasks.length) lines.push(`研究：${tasks.filter(task => unfinishedResearch.has(task.status)).length} 项进行中，共 ${tasks.length} 项。`)
  return lines.join('\n')
}

export async function apply(ctx) {
  const projection = await ctx.sessionProjections.register(interviewProjection)
  const research = await createResearch(ctx)
  const activeResearch = new WeakMap()
  const read = session => session ? projection.stateOf(session).run : null
  ctx.effect(() => () => research.dispose())

  ctx.skills.register({
    name: SKILL,
    source: 'bundled',
    provider: SKILL,
    description: '一次只问一个设计决策。给出推荐和备选，按需查证，然后交付决策稿。',
    content: skillContent(),
    invocation: { userInvocable: true, modelInvocable: false },
    path: skillPath,
    resourceBase: { kind: 'directory', path: dirname(skillPath) },
  })
  ctx.tools.register(plainPlanTool(read, research))
  ctx.tools.register(researchTool(read, research, activeResearch))
  ctx.systemPrompt.context({
    name: SKILL,
    order: 100,
    text: ({ session }) => interviewContext(read(session)),
  })

  ctx.tools.guard(exec => {
    const agent = exec.agent
    if (!agent) return undefined
    const run = read(agent.session)
    return interviewGuard(run, exec, id => research.list(agent.id, run.id, id), () => research.atLimit(agent.id, run.id))
  })

  ctx.commands.register({
    name: STATUS_COMMAND,
    description: '查看当前访谈的问题、决策与研究进度。',
    handler({ agent }) {
      const run = read(agent.session)
      return { kind: 'success', text: statusText(run, run ? research.list(agent.id, run.id) : []) }
    },
  })
  ctx.commands.register({
    name: STOP_COMMAND,
    description: '结束当前访谈，并取消它的研究任务。',
    handler({ agent, commandId }) {
      const run = read(agent.session)
      if (!run || run.stoppedBy !== commandId) return { kind: 'success', text: '当前没有进行中的访谈。' }
      research.cancel(agent.id, run.id)
      agent.cancel({ kind: 'user' }, { keepInbox: true })
      return { kind: 'success', text: '已结束当前访谈。' }
    },
  })

  ctx.on('session/event', (session, event) => {
    if (!['user/message', 'tool/result', 'tool/ptc-dispatch', 'command/run'].includes(event.type)) return
    const tracked = activeResearch.get(session)
    const meta = (event.type === 'tool/result' || event.type === 'tool/ptc-dispatch') ? event.data.meta : undefined
    if (tracked === undefined && meta?.protocol !== SKILL) return
    const run = read(session)
    if (tracked !== undefined && (!isInterview(run) || run.id !== tracked)) {
      activeResearch.delete(session)
      research.cancel(session.id, tracked)
      return
    }
    if (meta?.protocol === SKILL && meta.interviewId === run?.id && meta.invalidated?.length) {
      research.invalidate(session.id, run.id, meta.invalidated)
    }
  })
  ctx.on('agent/disposed', ({ agent }) => {
    const tracked = activeResearch.get(agent.session)
    if (tracked !== undefined) research.cancel(agent.id, tracked)
  })
}
