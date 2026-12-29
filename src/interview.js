import { z } from 'zod'

export const SKILL = 'grill-me-plus'
export const ASK_TOOL = 'ask_user_question'
export const PLAN_TOOL = 'grill_me_plan'
export const RESEARCH_TOOL = 'grill_me_research'
export const RUN_CODE_TOOL = 'run_code'
export const STATUS_COMMAND = `${SKILL}-status`
export const STOP_COMMAND = `${SKILL}-stop`
export const QUESTION_DENIED = 'GRILL_QUESTION_DENIED'

const idSchema = z.string().regex(/^[a-z][a-z0-9-]{0,39}$/u)
const titleSchema = z.string().trim().min(1).max(160)
const optionSchema = z.object({
  label: z.string().trim().min(1).max(160),
  description: z.string().trim().max(500).optional(),
})
const questionSchema = z.object({
  id: idSchema,
  question: z.string().trim().min(1).max(600),
  header: titleSchema.optional(),
  options: z.array(optionSchema).max(4).default([]),
  multi_select: z.literal(false).optional(),
})
const decisionInputSchema = z.object({
  id: idSchema,
  title: titleSchema,
  dependsOn: z.array(idSchema).max(12).optional(),
  research: z.boolean().optional(),
})
const decisionSchema = z.object({
  id: idSchema,
  title: titleSchema,
  dependsOn: z.array(idSchema),
  research: z.boolean(),
  status: z.enum(['open', 'answered', 'deferred']),
  answer: z.string().optional(),
})
const positionSchema = z.object({
  turn: z.number().optional(),
  step: z.number().optional(),
  rootCallId: z.string().optional(),
})
const ptcCallSchema = z.object({
  callId: z.string(),
  turn: z.number().optional(),
  step: z.number().optional(),
})
const cardSchema = z.object({
  question: questionSchema,
  callId: z.string().nullable(),
  seq: z.number(),
  status: z.enum(['waiting', 'pending', 'retry', 'text-ready', 'text', 'review-answer']),
  restorable: z.boolean().optional(),
})
const replySchema = z.object({ seq: z.number(), text: z.string() })
const runSchema = z.object({
  id: z.string(),
  mode: z.enum(['auto', 'deep', 'offline']),
  topic: z.string(),
  phase: z.enum(['interview', 'draft', 'confirmed', 'stopped']),
  released: z.boolean(),
  stoppedBy: z.string().nullable(),
  decisions: z.array(decisionSchema),
  card: cardSchema.nullable(),
  reply: replySchema.nullable(),
  lastQuestion: positionSchema.nullable(),
  ptcCall: ptcCallSchema.nullable(),
  planCallId: z.string().nullable(),
  summary: z.string().nullable(),
  revision: z.boolean(),
  deferredReview: z.boolean(),
  openedAt: z.number(),
})
const stateSchema = z.object({
  inheritedCount: z.number(),
  delegated: z.boolean(),
  run: runSchema.nullable(),
})

const planSchema = z.object({
  decisions: z.array(decisionInputSchema).max(24).optional(),
  reopen: z.array(idSchema).max(24).optional(),
  response: z.object({
    id: idSchema,
    kind: z.enum(['answered', 'deferred', 'clarify']),
  }).optional(),
  textQuestion: questionSchema.optional(),
  summary: z.string().trim().min(1).max(5600).optional(),
}).strict()

const RECOMMENDED = /\s+\(Recommended\)$/u
const CONFIRM_LABELS = new Set(['确认决策稿', 'Confirm the decisions'])
const CONFIRM_TEXT = /^(?:确认决策稿|确认|confirm the decisions|confirm)[\s.!。！]*$/iu

function blocksText(blocks) {
  return (blocks ?? []).filter(block => block.type === 'text')
    .map(block => block.text).join('\n')
}

function textOf(message) {
  return blocksText(message?.content)
}

function parseJson(text) {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

export function parseStart(text) {
  const match = /^\s*\/grill-me-plus(?=\s|$)([\s\S]*)$/u.exec(text)
  if (!match) return null
  let rest = match[1].trim()
  let mode = 'auto'
  while (/^--(?:deep|offline)(?:\s|$)/u.test(rest)) {
    const separator = rest.search(/\s/u)
    const flag = separator === -1 ? rest : rest.slice(0, separator)
    if (flag === '--offline') mode = 'offline'
    else if (mode !== 'offline') mode = 'deep'
    rest = separator === -1 ? '' : rest.slice(separator).trimStart()
  }
  return { mode, topic: rest.slice(0, 3000) }
}

export function isInterview(run) {
  return run?.phase === 'interview' || run?.phase === 'draft'
}

export function readOnly(run) {
  return isInterview(run) || (run && !run.released && ['confirmed', 'stopped'].includes(run.phase))
}

export function readyDecisions(run) {
  const resolved = new Set(run.decisions.filter(decision => decision.status === 'answered').map(decision => decision.id))
  return run.decisions.filter(decision => decision.status === 'open'
    && decision.dependsOn.every(prerequisite => resolved.has(prerequisite)))
}

export function questionProblem(run, args) {
  if (!isInterview(run)) return 'The interview is not open.'
  const questions = args?.questions
  if (!Array.isArray(questions) || questions.length !== 1) return 'Ask exactly one question per model step.'
  const parsed = questionSchema.safeParse(questions[0])
  if (!parsed.success) return 'Use one concise single-choice question with a stable decision id.'
  const question = parsed.data
  if (run.card && run.card.question.id !== question.id) {
    return `Question ${run.card.question.id} is still open. Wait for its answer or handle it first.`
  }
  if (question.id === 'topic' && !run.topic && run.phase === 'interview') return undefined
  if (question.id === 'revision' && run.revision && run.phase === 'interview') return undefined
  const recommended = question.options[0]
  if (!recommended || !RECOMMENDED.test(recommended.label) || question.options.length < 2) {
    return 'Give at least two distinct options. End the first label with " (Recommended)" and explain why in its description.'
  }
  const labels = question.options.map(option => option.label.replace(RECOMMENDED, ''))
  if (!recommended.description || new Set(labels).size !== labels.length || question.options.slice(1).some(option => RECOMMENDED.test(option.label))) {
    return 'Use distinct options and exactly one recommendation with a short rationale.'
  }
  if (question.id === 'confirm') {
    if (run.phase !== 'draft' || !run.summary) return 'Save and show the decision draft before asking for confirmation.'
    if (run.deferredReview) return 'The user deferred review. End the turn and wait for a new user message.'
    if (!CONFIRM_LABELS.has(labels[0])) return 'Use "确认决策稿 (Recommended)" or "Confirm the decisions (Recommended)" as the first option.'
    return undefined
  }
  if (run.phase === 'draft') return 'Resolve the draft confirmation or reopen the relevant decisions first.'
  if (!readyDecisions(run).some(decision => decision.id === question.id)) {
    return 'Register this decision in the plan and settle its prerequisites before asking.'
  }
  return undefined
}

function applyReply(run, text, kind) {
  const { id } = run.card.question
  if (kind === 'clarify') {
    return { ...run, card: { ...run.card, status: 'retry', callId: null }, reply: null }
  }
  if (id === 'topic') {
    if (kind !== 'answered') return { ...run, phase: 'stopped', card: null, reply: null }
    return { ...run, topic: text.slice(0, 3000), card: null, reply: null }
  }
  if (id === 'confirm') {
    if (kind === 'deferred') return { ...run, card: null, reply: null, deferredReview: true }
    const accepted = kind === 'answered' && (CONFIRM_LABELS.has(text) || CONFIRM_TEXT.test(text))
    return {
      ...run,
      phase: accepted ? 'confirmed' : 'interview',
      summary: accepted ? run.summary : null,
      revision: !accepted && ['需要修改', 'Request changes'].includes(text),
      card: null,
      reply: null,
    }
  }
  if (id === 'revision') return { ...run, revision: false, card: null, reply: null }
  return {
    ...run,
    card: null,
    reply: null,
    decisions: run.decisions.map(decision => decision.id === id
      ? { ...decision, status: kind, ...(kind === 'answered' ? { answer: text } : {}) }
      : decision),
  }
}

function dependentIds(decisions, ids) {
  if (ids.length === 0) return new Set()
  const invalidated = new Set(ids)
  let previousSize = -1
  while (previousSize !== invalidated.size) {
    previousSize = invalidated.size
    for (const decision of decisions) {
      if (decision.dependsOn.some(id => invalidated.has(id))) invalidated.add(decision.id)
    }
  }
  return invalidated
}

function reopenDecisions(decisions, ids) {
  const invalidated = dependentIds(decisions, ids)
  return decisions.map(decision => {
    if (!invalidated.has(decision.id)) return decision
    const { answer: _answer, ...rest } = decision
    return { ...rest, status: 'open' }
  })
}

function mergeDecisions(decisions, inputs, reopen) {
  const byId = new Map(decisions.map(decision => [decision.id, decision]))
  const changed = new Set()
  for (const input of inputs) {
    if (['topic', 'confirm', 'revision'].includes(input.id)) throw new Error(`Reserved decision id ${input.id}.`)
    if (changed.has(input.id)) throw new Error(`Duplicate decision id ${input.id}.`)
    changed.add(input.id)
    const previous = byId.get(input.id)
    byId.set(input.id, {
      id: input.id,
      title: input.title,
      dependsOn: [...new Set(input.dependsOn ?? previous?.dependsOn ?? [])],
      research: input.research ?? previous?.research ?? false,
      status: previous?.status ?? 'open',
      ...(previous?.answer === undefined ? {} : { answer: previous.answer }),
    })
  }
  if (byId.size > 24) throw new Error('Use no more than 24 decisions in one interview.')
  const visited = new Set()
  const path = new Set()
  function visit(id) {
    if (visited.has(id)) return
    if (path.has(id)) throw new Error(`Decision dependencies contain a cycle at ${id}.`)
    const decision = byId.get(id)
    if (!decision) throw new Error(`Unknown prerequisite ${id}.`)
    path.add(id)
    for (const prerequisite of decision.dependsOn) visit(prerequisite)
    path.delete(id)
    visited.add(id)
  }
  for (const id of byId.keys()) visit(id)
  for (const id of reopen) if (!byId.has(id)) throw new Error(`Unknown decision ${id}.`)
  const reopened = reopenDecisions([...byId.values()], reopen)
  for (const decision of reopened) {
    const previous = decisions.find(item => item.id === decision.id)
    if (previous && previous.status !== 'open' && decision.status !== 'open'
      && (previous.title !== decision.title || previous.dependsOn.join() !== decision.dependsOn.join())) {
      throw new Error(`Reopen ${decision.id} before changing an answered or deferred decision.`)
    }
  }
  return reopened
}

export function applyPlan(run, args, seq) {
  if (!isInterview(run)) throw new Error('Start an interview with /grill-me-plus.')
  const input = planSchema.parse(args)
  if (run.card?.status === 'waiting' || run.card?.status === 'pending') {
    throw new Error('The live question card is waiting for the user.')
  }
  let next = run
  if (input.response) {
    const { id, kind } = input.response
    if (run.card?.question.id !== id || !run.reply || run.reply.seq <= run.card.seq) {
      throw new Error('There is no new user answer to classify for this question.')
    }
    next = applyReply(next, run.reply.text, kind)
  }
  if (!isInterview(next) && (input.decisions || input.reopen || input.summary || input.textQuestion)) {
    throw new Error('This answer closed the interview.')
  }
  if (input.decisions || input.reopen) {
    if (next.card && input.reopen?.length) throw new Error('Handle the current question before reopening decisions.')
    next = {
      ...next,
      decisions: mergeDecisions(next.decisions, input.decisions ?? [], input.reopen ?? []),
      phase: 'interview',
      summary: null,
    }
  }
  if (input.summary) {
    if (next.card || next.revision || !next.topic || readyDecisions(next).length > 0) {
      throw new Error('Finish the current question and every ready decision before saving the draft.')
    }
    if (next.deferredReview) throw new Error('Wait for the user to return to the draft.')
    next = { ...next, phase: 'draft', summary: input.summary }
  }
  if (input.textQuestion) {
    const problem = questionProblem(next, { questions: [input.textQuestion] })
    if (problem) throw new Error(problem)
    if (['text', 'review-answer'].includes(next.card?.status)) {
      throw new Error('Wait for the current answer and classify it before repeating the question.')
    }
    next = {
      ...next,
      card: { question: input.textQuestion, callId: null, seq, status: 'text' },
      reply: null,
    }
  }
  return next
}

function foldAnswer(run, result, seq) {
  if (result?.pending === true) return { ...run, card: { ...run.card, status: 'pending' } }
  const answer = result?.answers?.find?.(item => item.id === run.card.question.id)
  if (!answer || !Array.isArray(answer.selected)) {
    return { ...run, card: { ...run.card, status: 'retry', callId: null } }
  }
  if (typeof answer.custom === 'string' && answer.custom.trim()) {
    return {
      ...run,
      card: { ...run.card, status: 'review-answer', callId: null },
      reply: { seq, text: answer.custom.trim().slice(0, 4000) },
    }
  }
  const selected = answer.selected.filter(label => typeof label === 'string')
    .map(label => label.replace(RECOMMENDED, '')).join(', ')
  return applyReply(run, selected, selected ? 'answered' : 'deferred')
}

function sameQuestionStep(last, turn, step, rootCallId) {
  if (!last) return false
  if (rootCallId !== undefined && last.rootCallId === rootCallId) return true
  if (turn !== undefined && step !== undefined && last.turn === turn && last.step === step) return true
  return false
}

function openQuestionCard(run, { callId, args, turn, step, rootCallId, seq }) {
  if (['waiting', 'pending', 'review-answer', 'text-ready', 'text'].includes(run.card?.status) || run.reply) return run
  if (sameQuestionStep(run.lastQuestion, turn, step, rootCallId)) return run
  if (questionProblem(run, args)) return run
  const lastQuestion = {
    ...(turn === undefined ? {} : { turn }),
    ...(step === undefined ? {} : { step }),
    ...(rootCallId === undefined ? {} : { rootCallId }),
  }
  return {
    ...run,
    lastQuestion,
    card: {
      question: questionSchema.parse(args.questions[0]), callId, seq, status: 'waiting',
      restorable: args.timeout === -1,
    },
    reply: null,
  }
}

function foldToolOutcome(run, { callId, content, isError, error, meta }, seq) {
  if (callId === run.planCallId) {
    if (!error && !isError && meta?.protocol === SKILL && meta.interviewId === run.id) {
      const updated = runSchema.safeParse(meta.state)
      if (updated.success && updated.data.id === run.id) {
        return { ...updated.data, planCallId: null, ptcCall: run.ptcCall }
      }
    }
    return { ...run, planCallId: null }
  }
  if (callId && callId === run.card?.callId) {
    if (error?.code === QUESTION_DENIED) return { ...run, card: null, reply: null }
    if (error?.code === 'ASK_CANCELLED') return { ...run, phase: 'stopped', card: null, reply: null }
    if (error?.code === 'NO_PROVIDER') return { ...run, card: { ...run.card, callId: null, status: 'text-ready' } }
    if (error?.code === 'TOOL_OUTCOME_UNKNOWN' && run.card.restorable) return foldAnswer(run, { pending: true }, seq)
    if (error || isError) return foldAnswer(run, null, seq)
    return foldAnswer(run, parseJson(blocksText(content)), seq)
  }
  return run
}

function foldRun(run, event) {
  const { data, seq, type } = event
  if (type === 'user/message') {
    const message = data
    if (message.source?.kind === 'user') {
      const text = textOf(message)
      const entry = parseStart(text)
      if (entry) {
        return {
          ...entry, id: String(seq), openedAt: event.time ?? 0, phase: 'interview', released: false,
          stoppedBy: null, decisions: [], card: null, reply: null, lastQuestion: null, ptcCall: null,
          planCallId: null, summary: null, revision: false, deferredReview: false,
        }
      }
      if (!run) return null
      if (text.trim() === `/${STOP_COMMAND}` && isInterview(run)) {
        return { ...run, phase: 'stopped', card: null, reply: null }
      }
      if (['confirmed', 'stopped'].includes(run.phase) && !run.released) return { ...run, released: true }
      if (run.deferredReview) return { ...run, deferredReview: false }
      if (isInterview(run) && run.card && run.card.status !== 'waiting' && text.trim()) {
        return { ...run, reply: { seq, text: text.trim().slice(0, 4000) } }
      }
    }
    if (run?.card?.status === 'pending' && message.source?.kind === 'user-question-reply'
      && message.source.callId === run.card.callId) {
      const answer = parseJson(textOf(message))
      return foldAnswer(run, answer, seq)
    }
    return run
  }
  if (!run) return run
  if (type === 'command/run' && data.name === STOP_COMMAND && data.source?.kind === 'user') {
    return isInterview(run) ? { ...run, phase: 'stopped', stoppedBy: data.commandId, card: null, reply: null } : run
  }
  if (!isInterview(run)) return run
  if (type === 'tool/call') {
    if (data.name === RUN_CODE_TOOL) {
      return {
        ...run,
        ptcCall: {
          callId: data.callId,
          ...(typeof data.turn === 'number' ? { turn: data.turn } : {}),
          ...(typeof data.step === 'number' ? { step: data.step } : {}),
        },
      }
    }
    if (data.name === PLAN_TOOL) return { ...run, planCallId: data.callId }
    if (data.name === ASK_TOOL) {
      return openQuestionCard(run, {
        callId: data.callId,
        args: parseJson(data.arguments),
        turn: data.turn,
        step: data.step,
        seq,
      })
    }
  }
  if (type === 'tool/ptc-dispatch-start') {
    if (data.name === PLAN_TOOL) return { ...run, planCallId: data.subCallId }
    if (data.name === ASK_TOOL) {
      const ptc = run.ptcCall?.callId === data.rootCallId ? run.ptcCall : null
      const args = typeof data.arguments === 'string' ? parseJson(data.arguments) : data.arguments
      return openQuestionCard(run, {
        callId: data.subCallId,
        args,
        turn: ptc?.turn,
        step: ptc?.step,
        rootCallId: data.rootCallId,
        seq,
      })
    }
  }
  if (type === 'tool/ptc-dispatch') {
    return foldToolOutcome(run, {
      callId: data.subCallId,
      content: data.content,
      isError: Boolean(data.isError),
      error: data.error,
      meta: data.meta,
    }, seq)
  }
  if (type === 'tool/result') {
    const { message, error, meta } = data
    const callId = message?.toolCallId
    let next = foldToolOutcome(run, {
      callId,
      content: message?.content,
      isError: Boolean(message?.isError),
      error,
      meta,
    }, seq)
    if (callId && callId === next.ptcCall?.callId) next = { ...next, ptcCall: null }
    return next
  }
  if (type === 'turn/end') {
    let next = run.ptcCall ? { ...run, ptcCall: null } : run
    if (next.card?.status === 'waiting') next = foldAnswer(next, null, seq)
    return next
  }
  return run
}

export const interviewProjection = {
  key: 'grill-me-plus-interview',
  stateVersion: 3,
  stateSchema,
  init(header, inheritedCount) {
    return { inheritedCount, delegated: header.origin === 'subagent', run: null }
  },
  apply(state, event) {
    if (state.delegated || event.seq < state.inheritedCount) return state
    const run = foldRun(state.run, event)
    return run === state.run ? state : { ...state, run }
  },
}

export function interviewView(run) {
  if (!run) return { phase: 'inactive' }
  return {
    interviewId: run.id,
    phase: run.phase,
    mode: run.mode,
    topic: run.topic,
    decisions: run.decisions.map(decision => decision.answer
      ? { ...decision, answer: decision.answer.slice(0, 500) }
      : decision),
    ready: readyDecisions(run).map(decision => decision.id),
    current: run.card && { ...run.card.question, status: run.card.status },
    reply: run.reply?.text ?? null,
    needsRevisionDetail: run.revision,
    deferredReview: run.deferredReview,
    summary: run.summary,
  }
}

export function affectedDecisions(decisions, ids) {
  return [...dependentIds(decisions, ids)]
}
