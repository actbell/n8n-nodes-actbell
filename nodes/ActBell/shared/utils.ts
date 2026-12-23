/**
 * Pure helpers with no n8n runtime imports, so they are easy to unit test.
 */
import { createHmac, timingSafeEqual } from 'crypto';

export type Json = Record<string, unknown>;

export const TASK_STATUSES = ['open', 'acknowledged', 'in_progress', 'waiting', 'resolved', 'cancelled'] as const;
export const PRIORITIES = ['critical', 'high', 'normal', 'low'] as const;
export const WEBHOOK_EVENTS = [
	'task.created',
	'task.updated',
	'task.acknowledged',
	'task.escalated',
	'task.resolved',
	'task.action_triggered',
	'comment.created',
	'call.completed',
	'board.action_triggered',
] as const;

export const DEFAULT_BASE_URL = 'https://api.actbell.com/v1';

export function resolveBaseUrl(credentials: { environment?: string; customBaseUrl?: string }): string {
	const env = credentials.environment ?? DEFAULT_BASE_URL;
	const url = env === 'custom' ? (credentials.customBaseUrl ?? '') : env;
	if (!/^https?:\/\//.test(url)) {
		throw new Error('Base URL must start with https://');
	}
	return url.replace(/\/+$/, '');
}

/** "a, b ,,c" -> ["a","b","c"]; arrays pass through */
export function splitList(value: unknown): string[] {
	if (Array.isArray(value)) return value.map(String).map((s) => s.trim()).filter(Boolean);
	if (typeof value !== 'string') return [];
	return value
		.split(/[,\n]/)
		.map((s) => s.trim())
		.filter(Boolean);
}

/** Accepts an object or a JSON string. Empty -> undefined. */
export function parseJsonObject(value: unknown, fieldName: string): Json | undefined {
	if (value === undefined || value === null || value === '') return undefined;
	if (typeof value === 'object' && !Array.isArray(value)) return value as Json;
	if (typeof value === 'string') {
		const parsed = tryParseJson(value);
		if (parsed === INVALID) throw new Error(`${fieldName} must be valid JSON`);
		if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed as Json;
	}
	throw new Error(`${fieldName} must be a JSON object`);
}

const INVALID = Symbol('invalid');
function tryParseJson(value: string): unknown {
	try {
		return JSON.parse(value);
	} catch {
		return INVALID;
	}
}

export function parseJsonArray(value: unknown, fieldName: string): unknown[] | undefined {
	if (value === undefined || value === null || value === '') return undefined;
	if (Array.isArray(value)) return value;
	if (typeof value === 'string') {
		const parsed = tryParseJson(value);
		if (Array.isArray(parsed)) return parsed;
	}
	throw new Error(`${fieldName} must be a JSON array`);
}

export interface AssigneeInput {
	type: 'user_id' | 'external_id' | 'team_id' | 'email';
	value: string;
}

export function buildAssignees(rows: AssigneeInput[] | undefined): Json[] | undefined {
	if (!rows || rows.length === 0) return undefined;
	const out = rows
		.filter((r) => r && r.value && String(r.value).trim() !== '')
		.map((r) => ({ [r.type]: String(r.value).trim() }));
	return out.length ? out : undefined;
}

/** Remove undefined / empty-string keys (keeps false, 0 and null). */
export function compact<T extends Json>(obj: T): Partial<T> {
	const out: Json = {};
	for (const [k, v] of Object.entries(obj)) {
		if (v === undefined || v === '') continue;
		if (Array.isArray(v) && v.length === 0) continue;
		out[k] = v;
	}
	return out as Partial<T>;
}

export interface TaskCreateInput {
	projectId: string;
	title: string;
	assignees?: AssigneeInput[];
	additional: {
		description?: string;
		type?: string;
		priority?: string;
		dueAt?: string;
		tags?: string;
		escalationPolicyId?: string;
		sourceSystem?: string;
		sourceRef?: string;
		fieldsJson?: unknown;
		metadataJson?: unknown;
		actionsJson?: unknown;
		departmentId?: string;
		sourceUrl?: string;
		notify?: boolean;
		aiCallQuestions?: string;
		aiCallScheduleAt?: string;
	};
}

export function buildTaskCreateBody(input: TaskCreateInput): Json {
	const a = input.additional ?? {};
	if (!input.projectId) throw new Error('Project is required');
	if (!input.title || !input.title.trim()) throw new Error('Title is required');
	if (input.title.length > 200) throw new Error('Title must be 200 characters or fewer');
	if (a.priority && !(PRIORITIES as readonly string[]).includes(a.priority)) {
		throw new Error(`Priority must be one of ${PRIORITIES.join(', ')}`);
	}
	const questions = splitLines(a.aiCallQuestions);
	const source = compact({ system: a.sourceSystem, ref: a.sourceRef, url: a.sourceUrl });
	return compact({
		project_id: input.projectId,
		title: input.title.trim(),
		description: a.description,
		type: a.type,
		department_id: a.departmentId,
		priority: a.priority,
		assignees: buildAssignees(input.assignees),
		escalation_policy_id: a.escalationPolicyId,
		due_at: a.dueAt,
		tags: splitList(a.tags),
		fields: parseJsonObject(a.fieldsJson, 'Custom Fields (JSON)'),
		metadata: parseJsonObject(a.metadataJson, 'Metadata (JSON)'),
		actions: parseJsonArray(a.actionsJson, 'Action Buttons (JSON)'),
		source: Object.keys(source).length ? source : undefined,
		notify: a.notify,
		ai_call: questions.length
			? compact({ enabled: true, questions, schedule_at: a.aiCallScheduleAt })
			: undefined,
	});
}

export function splitLines(value: unknown): string[] {
	if (typeof value !== 'string') return [];
	return value
		.split('\n')
		.map((s) => s.trim())
		.filter(Boolean);
}

export interface AlertInput {
	projectId: string;
	eventAction: 'trigger' | 'acknowledge' | 'resolve';
	dedupKey: string;
	title?: string;
	assignees?: AssigneeInput[];
	additional: {
		description?: string;
		priority?: string;
		type?: string;
		tags?: string;
		fieldsJson?: unknown;
		sourceSystem?: string;
		sourceRef?: string;
		sourceUrl?: string;
		actionsJson?: unknown;
		escalationPolicyId?: string;
		occurredAt?: string;
		note?: string;
		reopenWindowMinutes?: number;
	};
}

export function buildAlertBody(input: AlertInput): Json {
	const a = input.additional ?? {};
	if (!input.dedupKey) throw new Error('Dedup Key is required');
	if (input.dedupKey.length > 255) throw new Error('Dedup Key must be 255 characters or fewer');
	if (input.eventAction === 'trigger' && !(input.title && input.title.trim())) {
		throw new Error('Title is required when the event action is Trigger');
	}
	if (a.priority && !(PRIORITIES as readonly string[]).includes(a.priority)) {
		throw new Error(`Priority must be one of ${PRIORITIES.join(', ')}`);
	}
	const source = compact({ system: a.sourceSystem, ref: a.sourceRef, url: a.sourceUrl });
	const route = compact({
		assignees: buildAssignees(input.assignees),
		escalation_policy_id: a.escalationPolicyId,
	});
	return compact({
		project_id: input.projectId,
		event_action: input.eventAction,
		dedup_key: input.dedupKey,
		title: input.title?.trim(),
		description: a.description,
		priority: a.priority,
		type: a.type,
		tags: splitList(a.tags),
		fields: parseJsonObject(a.fieldsJson, 'Custom Fields (JSON)'),
		actions: input.eventAction === 'trigger' ? parseJsonArray(a.actionsJson, 'Action Buttons (JSON)') : undefined,
		source: Object.keys(source).length ? source : undefined,
		route: Object.keys(route).length ? route : undefined,
		occurred_at: a.occurredAt,
		note: a.note,
		reopen_window_minutes: a.reopenWindowMinutes,
	});
}

export function buildStatusBody(status: string, resolutionNote?: string): Json {
	if (!(TASK_STATUSES as readonly string[]).includes(status)) {
		throw new Error(`Status must be one of ${TASK_STATUSES.join(', ')}`);
	}
	return compact({ status, resolution_note: resolutionNote });
}

/**
 * Standard Webhooks signature check.
 * signature header: "v1,<base64>" (several values separated by spaces during secret rotation)
 * signed content: `${id}.${timestamp}.${rawBody}` with key = base64decode(secret without "whsec_")
 */
export function verifyWebhookSignature(args: {
	secret: string;
	id: string | undefined;
	timestamp: string | undefined;
	signature: string | undefined;
	rawBody: string | Buffer;
	toleranceSeconds?: number;
	nowSeconds?: number;
}): { ok: true } | { ok: false; reason: string } {
	const { secret, id, timestamp, signature } = args;
	if (!id || !timestamp || !signature) return { ok: false, reason: 'missing webhook headers' };
	const ts = Number(timestamp);
	if (!Number.isFinite(ts)) return { ok: false, reason: 'invalid timestamp' };
	const now = args.nowSeconds ?? Math.floor(Date.now() / 1000);
	const tolerance = args.toleranceSeconds ?? 300;
	if (Math.abs(now - ts) > tolerance) return { ok: false, reason: 'timestamp outside tolerance' };
	const key = Buffer.from(secret.replace(/^whsec_/, ''), 'base64');
	const body = typeof args.rawBody === 'string' ? args.rawBody : args.rawBody.toString('utf8');
	const expected = createHmac('sha256', key).update(`${id}.${timestamp}.${body}`).digest();
	for (const part of signature.split(' ')) {
		const [version, value] = part.split(',', 2);
		if (version !== 'v1' || !value) continue;
		const given = Buffer.from(value, 'base64');
		if (given.length === expected.length && timingSafeEqual(given, expected)) return { ok: true };
	}
	return { ok: false, reason: 'signature mismatch' };
}

/**
 * Body for POST /boards/{id}/data. Accepts an object or JSON string; keys must look like a.b.c (letters, digits, _).
 * Values: number, string, boolean or null (null removes the key). Nested objects become dotted keys on the server.
 */
export function buildBoardValuesBody(values: unknown, replace = false): Json {
	const obj = parseJsonObject(values, 'Values (JSON)');
	if (!obj || Object.keys(obj).length === 0) throw new Error('Values (JSON) must have at least one key');
	return { values: obj, replace: Boolean(replace) };
}

/** Flatten an EventEnvelope into one item that is easy to map in n8n / Make / Zapier. */
export function flattenEvent(envelope: Json): Json {
	const data = (envelope.data ?? {}) as Json;
	const task = (data.task ?? {}) as Json;
	const actor = (data.actor ?? data.user ?? {}) as Json;
	const board = (data.board ?? {}) as Json;
	const action = (data.action ?? {}) as Json;
	const out: Json = {
		event_id: envelope.id,
		event_type: envelope.type,
		event_created_at: envelope.created_at,
		project_id: envelope.project_id ?? task.project_id,
		task_id: task.id ?? data.task_id,
		task_number: task.number,
		task_title: task.title,
		task_status: task.status,
		task_priority: task.priority,
		actor_name: actor.name,
		actor_kind: actor.kind,
		changes: data.changes,
	};
	if (data.action_id !== undefined) {
		out.action_id = data.action_id;
		out.action_label = action.label;
		out.inputs = data.inputs;
		out.user_id = (data.user as Json | undefined)?.user_id;
		out.user_external_id = (data.user as Json | undefined)?.external_id;
	}
	if (envelope.type === 'board.action_triggered') {
		out.board_id = board.id;
		out.board_name = board.name;
		out.widget_id = data.widget_id;
		out.value = data.value;
	}
	if (data.comment !== undefined) out.comment = data.comment;
	out.data = data;
	return out;
}
