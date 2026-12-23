'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { ActBell } = require('../dist/nodes/ActBell/ActBell.node.js');
const { ActBellTrigger } = require('../dist/nodes/ActBell/ActBellTrigger.node.js');
const { makeExecuteContext } = require('./helpers.js');

test('description lists every resource/operation and the credential', () => {
	const d = new ActBell().description;
	assert.equal(d.credentials[0].name, 'actBellApi');
	const ops = d.properties.filter((p) => p.name === 'operation').flatMap((p) => p.options.map((o) => `${p.displayOptions.show.resource[0]}:${o.value}`));
	assert.deepEqual(ops.sort(), ['alert:send', 'board:getData', 'board:pushValues', 'comment:create', 'comment:getAll', 'task:cancel', 'task:create', 'task:get', 'task:getAll', 'task:update', 'task:updateStatus']);
});

test('task:create sends POST /tasks with Idempotency-Key', async () => {
	const ctx = makeExecuteContext({
		params: {
			resource: 'task', operation: 'create', projectId: 'prj_a', title: 'ติดตามลูกค้า ABC',
			assignees: { assignee: [{ type: 'external_id', value: 'EMP-1042' }] },
			additionalFields: { priority: 'high', idempotencyKey: 'crm-991' },
		},
		responses: [{ id: 'tsk_1', status: 'open' }],
	});
	const out = await new ActBell().execute.call(ctx);
	assert.equal(out[0][0].json.id, 'tsk_1');
	const c = ctx.calls[0];
	assert.equal(c.cred, 'actBellApi');
	assert.equal(c.method, 'POST');
	assert.equal(c.baseURL, 'https://api.actbell.com/v1');
	assert.equal(c.url, '/tasks');
	assert.equal(c.headers['Idempotency-Key'], 'crm-991');
	assert.deepEqual(c.body.assignees, [{ external_id: 'EMP-1042' }]);
});

test('task:updateStatus sends PATCH with status + note', async () => {
	const ctx = makeExecuteContext({
		params: { resource: 'task', operation: 'updateStatus', taskId: 'tsk_1', status: 'resolved', resolutionNote: 'เปลี่ยนพัดลมแล้ว' },
		responses: [{ id: 'tsk_1', status: 'resolved' }],
	});
	await new ActBell().execute.call(ctx);
	assert.equal(ctx.calls[0].method, 'PATCH');
	assert.equal(ctx.calls[0].url, '/tasks/tsk_1');
	assert.deepEqual(ctx.calls[0].body, { status: 'resolved', resolution_note: 'เปลี่ยนพัดลมแล้ว' });
});

test('task:update requires at least one field and passes If-Match', async () => {
	const empty = makeExecuteContext({ params: { resource: 'task', operation: 'update', taskId: 'tsk_1', updateFields: {} } });
	await assert.rejects(() => new ActBell().execute.call(empty), /at least one field/);
	const ctx = makeExecuteContext({
		params: { resource: 'task', operation: 'update', taskId: 'tsk_1', updateFields: { priority: 'low', etag: 'W/"3"' } },
		responses: [{}],
	});
	await new ActBell().execute.call(ctx);
	assert.equal(ctx.calls[0].headers['If-Match'], 'W/"3"');
	assert.deepEqual(ctx.calls[0].body, { priority: 'low' });
});

test('task:getAll follows cursor pages up to the limit', async () => {
	const ctx = makeExecuteContext({
		params: { resource: 'task', operation: 'getAll', returnAll: false, limit: 3, filters: { status: ['open', 'acknowledged'] } },
		responses: [
			{ data: [{ id: 't1' }, { id: 't2' }], has_more: true, next_cursor: 'c2' },
			{ data: [{ id: 't3' }, { id: 't4' }], has_more: true, next_cursor: 'c3' },
		],
	});
	const out = await new ActBell().execute.call(ctx);
	assert.deepEqual(out[0].map((x) => x.json.id), ['t1', 't2', 't3']);
	assert.equal(ctx.calls[0].qs.status, 'open,acknowledged');
	assert.equal(ctx.calls[1].qs.cursor, 'c2');
	assert.equal(ctx.calls.length, 2);
});

test('alert:send resolve does not read title/assignees', async () => {
	const ctx = makeExecuteContext({
		params: { resource: 'alert', operation: 'send', projectId: 'prj_f', eventAction: 'resolve', dedupKey: 'line2/p07', additionalFields: {} },
		responses: [{ status: 'accepted' }],
	});
	await new ActBell().execute.call(ctx);
	assert.equal(ctx.calls[0].url, '/alerts');
	assert.deepEqual(ctx.calls[0].body, { project_id: 'prj_f', event_action: 'resolve', dedup_key: 'line2/p07' });
});

test('comment:create posts text', async () => {
	const ctx = makeExecuteContext({
		params: { resource: 'comment', operation: 'create', taskId: 'tsk 1', text: 'ช่างกำลังไป', options: {} },
		responses: [{ id: 'cmt_1' }],
	});
	await new ActBell().execute.call(ctx);
	assert.equal(ctx.calls[0].url, '/tasks/tsk%201/comments');
	assert.deepEqual(ctx.calls[0].body, { text: 'ช่างกำลังไป' });
});

test('board:pushValues posts values to /boards/{id}/data', async () => {
	const ctx = makeExecuteContext({
		params: { resource: 'board', operation: 'pushValues', boardId: 'brd_1', valuesJson: '{"line3":{"temp":72.5}}', replace: false },
		responses: [{ values: { 'line3.temp': 72.5 }, updated_at: '2026-12-20T10:00:00Z' }],
	});
	const out = await new ActBell().execute.call(ctx);
	assert.equal(ctx.calls[0].method, 'POST');
	assert.equal(ctx.calls[0].url, '/boards/brd_1/data');
	assert.deepEqual(ctx.calls[0].body, { values: { line3: { temp: 72.5 } }, replace: false });
	assert.equal(out[0][0].json.values['line3.temp'], 72.5);
});

test('board:getData reads /boards/{id}/data', async () => {
	const ctx = makeExecuteContext({ params: { resource: 'board', operation: 'getData', boardId: 'brd_1' }, responses: [{ values: {} }] });
	await new ActBell().execute.call(ctx);
	assert.equal(ctx.calls[0].method, 'GET');
	assert.equal(ctx.calls[0].url, '/boards/brd_1/data');
});

test('loadOptions getBoards lists boards', async () => {
	const ctx = makeExecuteContext({ params: {}, responses: [{ data: [{ id: 'brd_1', name: 'Line 3' }] }] });
	const opts = await new ActBell().methods.loadOptions.getBoards.call(ctx);
	assert.deepEqual(opts, [{ name: 'Line 3', value: 'brd_1' }]);
	assert.equal(ctx.calls[0].url, '/boards');
});

test('continueOnFail returns an error item', async () => {
	const ctx = makeExecuteContext({ params: { resource: 'task', operation: 'get', taskId: 'x' }, responses: [new Error('404 not found')] });
	ctx.continueOnFail = () => true;
	const out = await new ActBell().execute.call(ctx);
	assert.match(out[0][0].json.error, /404/);
});

// ---------- Trigger
function hookContext(params, responses) {
	const ctx = makeExecuteContext({ params, responses });
	const staticData = {};
	ctx.staticData = staticData;
	ctx.getWorkflowStaticData = () => staticData;
	ctx.getNodeParameter = (name, fallback) => (params[name] !== undefined ? params[name] : fallback);
	ctx.getNodeWebhookUrl = () => 'https://n8n.example.com/webhook/abc/webhook';
	ctx.getWorkflow = () => ({ id: 'wf1' });
	return ctx;
}

test('trigger create/checkExists/delete manage the remote webhook', async () => {
	const t = new ActBellTrigger();
	const ctx = hookContext(
		{ events: ['task.resolved', 'task.escalated'], projectIds: ['prj_a'], options: { priorities: ['critical'], types: 'machine_alarm' } },
		[{ id: 'wh_1', secret: 'whsec_abc' }, { id: 'wh_1', url: 'https://n8n.example.com/webhook/abc/webhook' }, {}],
	);
	assert.equal(await t.webhookMethods.default.create.call(ctx), true);
	assert.deepEqual(ctx.calls[0].body, {
		url: 'https://n8n.example.com/webhook/abc/webhook',
		events: ['task.resolved', 'task.escalated'],
		description: 'n8n workflow wf1',
		project_ids: ['prj_a'],
		filter: { priorities: ['critical'], types: ['machine_alarm'] },
	});
	assert.equal(ctx.staticData.webhookSecret, 'whsec_abc');
	assert.equal(await t.webhookMethods.default.checkExists.call(ctx), true);
	assert.equal(await t.webhookMethods.default.delete.call(ctx), true);
	assert.equal(ctx.calls[2].method, 'DELETE');
	assert.equal(ctx.staticData.webhookId, undefined);
});

function webhookContext({ secret, body, headers, options = {} }) {
	let status = 200;
	const ctx = {
		getRequestObject: () => ({ rawBody: Buffer.from(body), body: JSON.parse(body) }),
		getHeaderData: () => headers,
		getBodyData: () => JSON.parse(body),
		getNodeParameter: (n, f) => (n === 'options' ? options : f),
		getWorkflowStaticData: () => ({ webhookId: 'wh_1', webhookSecret: secret }),
		getResponseObject: () => ({ status(s) { status = s; return this; }, json() { return this; } }),
		helpers: { returnJsonArray: (x) => (Array.isArray(x) ? x : [x]).map((json) => ({ json })) },
		get status() { return status; },
	};
	return ctx;
}

test('trigger webhook verifies signature and emits a flat item', async () => {
	const secret = 'whsec_' + Buffer.from('k3y').toString('base64');
	const body = JSON.stringify({ id: 'msg_9', type: 'task.resolved', project_id: 'prj_a', data: { task: { id: 'tsk_9', title: 'ปิดงาน' } } });
	const ts = String(Math.floor(Date.now() / 1000));
	const sig = 'v1,' + crypto.createHmac('sha256', Buffer.from('k3y')).update(`msg_9.${ts}.${body}`).digest('base64');
	const good = webhookContext({ secret, body, headers: { 'webhook-id': 'msg_9', 'webhook-timestamp': ts, 'webhook-signature': sig } });
	const res = await new ActBellTrigger().webhook.call(good);
	assert.equal(res.workflowData[0][0].json.task_id, 'tsk_9');

	const bad = webhookContext({ secret, body, headers: { 'webhook-id': 'msg_9', 'webhook-timestamp': ts, 'webhook-signature': 'v1,AAAA' } });
	const r2 = await new ActBellTrigger().webhook.call(bad);
	assert.equal(r2.noWebhookResponse, true);
	assert.equal(bad.status, 401);
});

test('trigger ignores webhook.ping events', async () => {
	const body = JSON.stringify({ id: 'msg_p', type: 'webhook.ping', data: { message: 'hi' } });
	const ctx = webhookContext({ secret: undefined, body, headers: {} });
	const res = await new ActBellTrigger().webhook.call(ctx);
	assert.deepEqual(res, { webhookResponse: { ok: true } });
});
