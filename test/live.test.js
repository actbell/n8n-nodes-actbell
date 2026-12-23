'use strict';
/**
 * Live test of the built n8n nodes against a running ActBell API, with a small fetch-based stand-in for n8n's
 * request helper (same options n8n passes: baseURL, url, qs, headers, body, json). Skipped unless set:
 *   ACTBELL_LIVE_URL=http://localhost:3000/v1  ACTBELL_LIVE_KEY=tk_...  ACTBELL_LIVE_PROJECT=prj_...  ACTBELL_LIVE_BOARD=brd_...
 * The trigger part needs WEBHOOK_ALLOW_INSECURE=true on the server and its worker running.
 */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { ActBell } = require('../dist/nodes/ActBell/ActBell.node.js');
const { ActBellTrigger } = require('../dist/nodes/ActBell/ActBellTrigger.node.js');
const { ActBellApi } = require('../dist/credentials/ActBellApi.credentials.js');

const URL_ = process.env.ACTBELL_LIVE_URL;
const KEY = process.env.ACTBELL_LIVE_KEY;
const PROJECT = process.env.ACTBELL_LIVE_PROJECT;
const BOARD = process.env.ACTBELL_LIVE_BOARD;
const skip = !(URL_ && KEY && PROJECT && BOARD) && 'set ACTBELL_LIVE_URL, ACTBELL_LIVE_KEY, ACTBELL_LIVE_PROJECT, ACTBELL_LIVE_BOARD';
const run = Date.now().toString(36);
const credentials = { apiKey: KEY, environment: 'custom', customBaseUrl: URL_ };

/** n8n's httpRequestWithAuthentication, reduced to what these nodes use */
async function httpRequest(_cred, o) {
	const auth = new ActBellApi().authenticate.properties.headers;
	const headers = { ...o.headers, 'Api-Version': auth['Api-Version'], Authorization: `Bearer ${KEY}` };
	const url = new URL(o.baseURL + o.url);
	for (const [k, v] of Object.entries(o.qs || {})) if (v !== undefined) url.searchParams.set(k, String(v));
	let body;
	if (o.body !== undefined) {
		body = JSON.stringify(o.body);
		headers['Content-Type'] = 'application/json';
	}
	const res = await fetch(url, { method: o.method, headers, body });
	const text = await res.text();
	const parsed = text ? JSON.parse(text) : {};
	if (!res.ok) {
		const err = new Error(`${res.status} ${parsed.title || ''} ${JSON.stringify(parsed.errors || '')}`);
		err.httpCode = String(res.status);
		throw err;
	}
	return parsed;
}

function ctx(params) {
	return {
		getInputData: () => [{ json: {} }],
		getNodeParameter: (name, _i, fallback) => (params[name] !== undefined ? params[name] : fallback),
		getCredentials: async () => credentials,
		getNode: () => ({ name: 'ActBell', type: 'actBell', typeVersion: 1, parameters: {} }),
		continueOnFail: () => false,
		helpers: { httpRequestWithAuthentication: httpRequest, returnJsonArray: (x) => (Array.isArray(x) ? x : [x]).map((json) => ({ json })) },
		logger: { warn() {}, info() {}, debug() {}, error() {} },
	};
}
const exec = async (params) => (await new ActBell().execute.call(ctx(params)))[0].map((x) => x.json);

test('live n8n: alert trigger → repeat merged → resolve', { skip }, async () => {
	const base = { resource: 'alert', operation: 'send', projectId: PROJECT, dedupKey: `n8n-live/${run}/jam` };
	const [a] = await exec({ ...base, eventAction: 'trigger', title: 'n8n live jam', additionalFields: { priority: 'normal', fieldsJson: '{"line":"L3"}', sourceUrl: 'https://example.com/plc/l3' } });
	assert.ok(a.task_id);
	const [b] = await exec({ ...base, eventAction: 'trigger', title: 'n8n live jam', additionalFields: {} });
	assert.equal(b.task_id, a.task_id);
	assert.equal(b.deduplicated, true);
	await exec({ ...base, eventAction: 'resolve', additionalFields: { note: 'cleared' } });
	const [t] = await exec({ resource: 'task', operation: 'get', taskId: a.task_id });
	assert.equal(t.status, 'resolved');
	assert.equal(t.source.url, 'https://example.com/plc/l3');
});

test('live n8n: task create, update, comment, search, status, cancel', { skip }, async () => {
	const [t] = await exec({ resource: 'task', operation: 'create', projectId: PROJECT, title: `n8n live task ${run}`, additionalFields: { priority: 'low', tags: 'n8n,live', notify: false, idempotencyKey: `n8n-${run}` } });
	assert.equal(t.priority, 'low');
	const [again] = await exec({ resource: 'task', operation: 'create', projectId: PROJECT, title: `n8n live task ${run}`, additionalFields: { priority: 'low', tags: 'n8n,live', notify: false, idempotencyKey: `n8n-${run}` } });
	assert.equal(again.id, t.id, 'Idempotency-Key returns the first task');
	const [u] = await exec({ resource: 'task', operation: 'update', taskId: t.id, updateFields: { priority: 'normal', etag: t.etag } });
	assert.equal(u.priority, 'normal');
	await assert.rejects(exec({ resource: 'task', operation: 'update', taskId: t.id, updateFields: { title: 'stale', etag: t.etag } }), (err) => {
		assert.equal(String(err.httpCode), '412', `${err.httpCode} ${err.description || err.message}`);
		return true;
	});
	const [c] = await exec({ resource: 'comment', operation: 'create', taskId: t.id, text: 'from n8n', options: {} });
	assert.equal(c.text, 'from n8n');
	const comments = await exec({ resource: 'comment', operation: 'getAll', taskId: t.id, returnAll: true });
	assert.ok(comments.some((x) => x.text === 'from n8n'));
	const found = await exec({ resource: 'task', operation: 'getAll', returnAll: false, limit: 5, filters: { tag: 'live', q: run } });
	assert.ok(found.some((x) => x.id === t.id));
	const [s] = await exec({ resource: 'task', operation: 'updateStatus', taskId: t.id, status: 'in_progress', resolutionNote: '' });
	assert.equal(s.status, 'in_progress');
	const [x] = await exec({ resource: 'task', operation: 'cancel', taskId: t.id });
	assert.equal(x.status, 'cancelled');
});

test('live n8n: board push values + get data + board list', { skip }, async () => {
	const [r] = await exec({ resource: 'board', operation: 'pushValues', boardId: BOARD, valuesJson: '{"n8n":{"count":42,"ok":true}}', replace: false });
	assert.equal(r.values['n8n.count'], 42);
	const [d] = await exec({ resource: 'board', operation: 'getData', boardId: BOARD });
	assert.ok(JSON.stringify(d).includes('42'));
	const opts = await new ActBell().methods.loadOptions.getBoards.call(ctx({}));
	assert.ok(opts.some((o) => o.value === BOARD));
	const projects = await new ActBell().methods.loadOptions.getProjects.call(ctx({}));
	assert.ok(projects.some((o) => o.value === PROJECT));
});

test('live n8n: trigger registers the webhook, verifies a real delivery, then deletes it', { skip }, async () => {
	let received;
	const gotDelivery = new Promise((resolve) => (received = resolve));
	const server = http.createServer((req, res) => {
		const chunks = [];
		req.on('data', (c) => chunks.push(c));
		req.on('end', () => {
			res.end('ok');
			received({ headers: req.headers, raw: Buffer.concat(chunks) });
		});
	});
	await new Promise((r) => server.listen(0, '127.0.0.1', r));
	const hookUrl = `http://127.0.0.1:${server.address().port}/webhook`;
	const staticData = {};
	const params = { events: ['task.created'], projectIds: [PROJECT], options: {} };
	const hookCtx = {
		...ctx(params),
		getNodeParameter: (name, fallback) => (params[name] !== undefined ? params[name] : fallback),
		getWorkflowStaticData: () => staticData,
		getNodeWebhookUrl: () => hookUrl,
		getWorkflow: () => ({ id: 'live' }),
	};
	const t = new ActBellTrigger();
	try {
		assert.equal(await t.webhookMethods.default.create.call(hookCtx), true);
		assert.match(staticData.webhookSecret, /^whsec_/);
		assert.equal(await t.webhookMethods.default.checkExists.call(hookCtx), true);
		const [task] = await exec({ resource: 'task', operation: 'create', projectId: PROJECT, title: `n8n trigger live ${run}`, additionalFields: { notify: false } });
		let delivery = await Promise.race([gotDelivery, new Promise((_, rej) => setTimeout(() => rej(new Error('no delivery in 20 s')), 20000))]);
		// feed the real request into the node's webhook()
		let status = 200;
		const whCtx = {
			getRequestObject: () => ({ rawBody: delivery.raw, body: JSON.parse(delivery.raw) }),
			getHeaderData: () => delivery.headers,
			getBodyData: () => JSON.parse(delivery.raw),
			getNodeParameter: (n, f) => (n === 'options' ? {} : f),
			getWorkflowStaticData: () => staticData,
			getResponseObject: () => ({ status(s) { status = s; return this; }, json() { return this; } }),
			helpers: { returnJsonArray: (x) => (Array.isArray(x) ? x : [x]).map((json) => ({ json })) },
		};
		const out = await t.webhook.call(whCtx);
		assert.equal(status, 200);
		assert.equal(out.workflowData[0][0].json.event_type, 'task.created');
		assert.ok(out.workflowData[0][0].json.task_id);
		// tampered body is refused
		const bad = await t.webhook.call({ ...whCtx, getRequestObject: () => ({ rawBody: Buffer.from(delivery.raw.toString() + ' ') }) });
		assert.equal(bad.noWebhookResponse, true);
		assert.equal(status, 401);
		await exec({ resource: 'task', operation: 'cancel', taskId: task.id });
	} finally {
		await t.webhookMethods.default.delete.call(hookCtx);
		server.close();
	}
	assert.equal(staticData.webhookId, undefined);
});
