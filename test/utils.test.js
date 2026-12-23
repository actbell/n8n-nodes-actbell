'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const u = require('../dist/nodes/ActBell/shared/utils.js');

test('buildTaskCreateBody maps fields and drops empty values', () => {
	const body = u.buildTaskCreateBody({
		projectId: 'prj_factory_a',
		title: '  เครื่องอัด P-07 อุณหภูมิสูง ',
		assignees: [{ type: 'team_id', value: 'team_maint' }, { type: 'external_id', value: '' }],
		additional: {
			priority: 'critical',
			tags: 'line2, press ,,',
			fieldsJson: '{"temperature_c":97.4}',
			metadataJson: {},
			sourceSystem: 'n8n',
			sourceUrl: 'https://crm.example.com/deals/991',
			departmentId: 'dep_maint',
			aiCallQuestions: 'คุยกับลูกค้าล่าสุดเมื่อไหร่\n\nคาดว่าจะปิดการขายวันไหน',
			description: '',
		},
	});
	assert.deepEqual(body, {
		project_id: 'prj_factory_a',
		title: 'เครื่องอัด P-07 อุณหภูมิสูง',
		priority: 'critical',
		assignees: [{ team_id: 'team_maint' }],
		tags: ['line2', 'press'],
		fields: { temperature_c: 97.4 },
		department_id: 'dep_maint',
		metadata: {},
		source: { system: 'n8n', url: 'https://crm.example.com/deals/991' },
		ai_call: { enabled: true, questions: ['คุยกับลูกค้าล่าสุดเมื่อไหร่', 'คาดว่าจะปิดการขายวันไหน'] },
	});
});

test('buildTaskCreateBody validates input', () => {
	assert.throws(() => u.buildTaskCreateBody({ projectId: 'p', title: ' ', additional: {} }), /Title is required/);
	assert.throws(() => u.buildTaskCreateBody({ projectId: 'p', title: 'x', additional: { priority: 'urgent' } }), /Priority/);
	assert.throws(() => u.buildTaskCreateBody({ projectId: 'p', title: 'x', additional: { fieldsJson: '{bad' } }), /valid JSON/);
	assert.throws(() => u.buildTaskCreateBody({ projectId: 'p', title: 'x', additional: { actionsJson: '{}' } }), /JSON array/);
});

test('buildAlertBody requires title only for trigger', () => {
	assert.throws(() => u.buildAlertBody({ projectId: 'p', eventAction: 'trigger', dedupKey: 'k', additional: {} }), /Title is required/);
	const resolve = u.buildAlertBody({ projectId: 'p', eventAction: 'resolve', dedupKey: 'line2/press-07/overheat', additional: { note: 'กลับมาปกติ' } });
	assert.deepEqual(resolve, { project_id: 'p', event_action: 'resolve', dedup_key: 'line2/press-07/overheat', note: 'กลับมาปกติ' });
	const trig = u.buildAlertBody({
		projectId: 'p', eventAction: 'trigger', dedupKey: 'k', title: 'Overheat',
		assignees: [{ type: 'user_id', value: 'usr_1' }], additional: { escalationPolicyId: 'esc_1', reopenWindowMinutes: 0 },
	});
	assert.deepEqual(trig.route, { assignees: [{ user_id: 'usr_1' }], escalation_policy_id: 'esc_1' });
	assert.equal(trig.reopen_window_minutes, 0);
	const withButtons = u.buildAlertBody({
		projectId: 'p', eventAction: 'trigger', dedupKey: 'k', title: 'Overheat',
		additional: { actionsJson: '[{"id":"stop","label":"Stop line","type":"callback"}]', priority: 'critical' },
	});
	assert.deepEqual(withButtons.actions, [{ id: 'stop', label: 'Stop line', type: 'callback' }]);
	assert.throws(() => u.buildAlertBody({ projectId: 'p', eventAction: 'trigger', dedupKey: 'k', title: 'x', additional: { priority: 'urgent' } }), /Priority/);
	// buttons are ignored on resolve
	assert.equal(u.buildAlertBody({ projectId: 'p', eventAction: 'resolve', dedupKey: 'k', additional: { actionsJson: '[]' } }).actions, undefined);
});

test('buildBoardValuesBody accepts objects and JSON strings', () => {
	assert.deepEqual(u.buildBoardValuesBody('{"line3":{"temp":72.5}}'), { values: { line3: { temp: 72.5 } }, replace: false });
	assert.deepEqual(u.buildBoardValuesBody({ 'line3.running': true }, true), { values: { 'line3.running': true }, replace: true });
	assert.throws(() => u.buildBoardValuesBody('{}'), /at least one key/);
	assert.throws(() => u.buildBoardValuesBody('[1]'), /JSON object/);
});

test('buildStatusBody accepts only API statuses', () => {
	assert.deepEqual(u.buildStatusBody('resolved', 'ซ่อมแล้ว'), { status: 'resolved', resolution_note: 'ซ่อมแล้ว' });
	assert.throws(() => u.buildStatusBody('done'), /Status must be one of/);
});

test('resolveBaseUrl handles custom and trailing slash', () => {
	assert.equal(u.resolveBaseUrl({ environment: 'custom', customBaseUrl: 'https://api.acme.co.th/v1/' }), 'https://api.acme.co.th/v1');
	assert.throws(() => u.resolveBaseUrl({ environment: 'custom', customBaseUrl: 'ftp://x' }));
});

function sign(secret, id, ts, body) {
	const key = Buffer.from(secret.replace(/^whsec_/, ''), 'base64');
	return 'v1,' + crypto.createHmac('sha256', key).update(`${id}.${ts}.${body}`).digest('base64');
}

test('verifyWebhookSignature: valid, rotated, tampered, stale', () => {
	const secret = 'whsec_' + Buffer.from('super-secret-key-123').toString('base64');
	const body = JSON.stringify({ id: 'msg_1', type: 'task.resolved', data: { task: { title: 'ทดสอบ' } } });
	const now = 1_765_000_000;
	const sig = sign(secret, 'msg_1', now, body);
	assert.deepEqual(u.verifyWebhookSignature({ secret, id: 'msg_1', timestamp: String(now), signature: sig, rawBody: body, nowSeconds: now }), { ok: true });
	// several signatures during rotation
	assert.equal(u.verifyWebhookSignature({ secret, id: 'msg_1', timestamp: String(now), signature: `v1,AAAA ${sig}`, rawBody: Buffer.from(body), nowSeconds: now }).ok, true);
	assert.equal(u.verifyWebhookSignature({ secret, id: 'msg_1', timestamp: String(now), signature: sig, rawBody: body + ' ', nowSeconds: now }).ok, false);
	assert.equal(u.verifyWebhookSignature({ secret, id: 'msg_1', timestamp: String(now), signature: sig, rawBody: body, nowSeconds: now + 301 }).reason, 'timestamp outside tolerance');
	assert.equal(u.verifyWebhookSignature({ secret, id: undefined, timestamp: String(now), signature: sig, rawBody: body }).ok, false);
});

test('flattenEvent produces mappable fields', () => {
	const flat = u.flattenEvent({
		id: 'msg_1', type: 'task.resolved', created_at: '2026-12-06T10:00:00Z', project_id: 'prj_a',
		data: { task: { id: 'tsk_1', number: 12, title: 'งาน', status: 'resolved', priority: 'high' }, actor: { kind: 'user', name: 'สมชาย' } },
	});
	assert.equal(flat.task_id, 'tsk_1');
	assert.equal(flat.actor_name, 'สมชาย');
	assert.equal(flat.event_type, 'task.resolved');
	const board = u.flattenEvent({
		id: 'msg_2', type: 'board.action_triggered', created_at: '2026-12-20T10:00:00Z', project_id: 'prj_a',
		data: {
			action_id: 'bac_1', board: { id: 'brd_1', name: 'Line 3', kind: 'board' }, widget_id: 'stop_btn',
			action: { type: 'command', label: 'Stop line' }, inputs: { reason: 'jam' }, value: null,
			user: { kind: 'user', name: 'สมหญิง', user_id: 'usr_9', external_id: 'EMP-7' },
		},
	});
	assert.equal(board.board_id, 'brd_1');
	assert.equal(board.widget_id, 'stop_btn');
	assert.equal(board.action_label, 'Stop line');
	assert.equal(board.actor_name, 'สมหญิง');
	assert.equal(board.user_external_id, 'EMP-7');
	assert.deepEqual(board.inputs, { reason: 'jam' });
	assert.equal(board.task_id, undefined);
});
