import {
	NodeConnectionTypes,
	type IDataObject,
	type IHookFunctions,
	type INodeType,
	type INodeTypeDescription,
	type IWebhookFunctions,
	type IWebhookResponseData,
} from 'n8n-workflow';
import { getProjectOptions, actbellApiRequest } from './shared/transport';
import { flattenEvent, verifyWebhookSignature, WEBHOOK_EVENTS } from './shared/utils';

const eventOptions = [
	{ name: 'AI Call Completed', value: 'call.completed' },
	{ name: 'Board Button Pressed', value: 'board.action_triggered' },
	{ name: 'Comment Created', value: 'comment.created' },
	{ name: 'Task Acknowledged', value: 'task.acknowledged' },
	{ name: 'Task Action Button Pressed', value: 'task.action_triggered' },
	{ name: 'Task Created', value: 'task.created' },
	{ name: 'Task Escalated', value: 'task.escalated' },
	{ name: 'Task Resolved', value: 'task.resolved' },
	{ name: 'Task Updated', value: 'task.updated' },
];

export class ActBellTrigger implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'ActBell Trigger',
		name: 'actBellTrigger',
		icon: { light: 'file:../../icons/actbell.svg', dark: 'file:../../icons/actbell.dark.svg' },
		group: ['trigger'],
		version: 1,
		subtitle: '={{$parameter["events"].join(", ")}}',
		description: 'Starts the workflow when an ActBell task, comment, button press or AI call event happens',
		defaults: { name: 'ActBell Trigger' },
		inputs: [],
		outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: 'actBellApi', required: true }],
		webhooks: [{ name: 'default', httpMethod: 'POST', responseMode: 'onReceived', path: 'webhook' }],
		properties: [
			{
				displayName: 'Events',
				name: 'events',
				type: 'multiOptions',
				options: eventOptions,
				required: true,
				default: ['task.resolved'],
			},
			{
				displayName: 'Project Names or IDs',
				name: 'projectIds',
				type: 'multiOptions',
				typeOptions: { loadOptionsMethod: 'getProjects' },
				default: [],
				description:
					'Leave empty for all projects the API key can access. Choose from the list, or specify IDs using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
			},
			{
				displayName: 'Options',
				name: 'options',
				type: 'collection',
				placeholder: 'Add Option',
				default: {},
				options: [
					{
						displayName: 'Only Priorities',
						name: 'priorities',
						type: 'multiOptions',
						options: [
							{ name: 'Critical', value: 'critical' },
							{ name: 'High', value: 'high' },
							{ name: 'Normal', value: 'normal' },
							{ name: 'Low', value: 'low' },
						],
						default: [],
					},
					{
						displayName: 'Only Task Types',
						name: 'types',
						type: 'string',
						default: '',
						description: 'Comma-separated task type keys',
					},
					{
						displayName: 'Simplify',
						name: 'simplify',
						type: 'boolean',
						default: true,
						description: 'Whether to return a flat item (task_id, task_title, task_status...) instead of the raw event',
					},
					{
						displayName: 'Verify Signature',
						name: 'verifySignature',
						type: 'boolean',
						default: true,
						description: 'Whether to reject requests whose Standard Webhooks signature does not match',
					},
				],
			},
		],
	};

	methods = {
		loadOptions: { getProjects: getProjectOptions },
	};

	webhookMethods = {
		default: {
			async checkExists(this: IHookFunctions): Promise<boolean> {
				const staticData = this.getWorkflowStaticData('node');
				if (!staticData.webhookId) return false;
				try {
					const hook = await actbellApiRequest.call(this, 'GET', `/webhooks/${staticData.webhookId as string}`);
					return hook.url === this.getNodeWebhookUrl('default');
				} catch {
					delete staticData.webhookId;
					delete staticData.webhookSecret;
					return false;
				}
			},

			async create(this: IHookFunctions): Promise<boolean> {
				const events = (this.getNodeParameter('events') as string[]).filter((e) =>
					(WEBHOOK_EVENTS as readonly string[]).includes(e),
				);
				const projectIds = this.getNodeParameter('projectIds', []) as string[];
				const options = this.getNodeParameter('options', {}) as IDataObject;
				const types = String(options.types ?? '')
					.split(',')
					.map((s) => s.trim())
					.filter(Boolean);
				const priorities = (options.priorities as string[]) ?? [];
				const filter: IDataObject = {};
				if (priorities.length) filter.priorities = priorities;
				if (types.length) filter.types = types;

				const body: IDataObject = {
					url: this.getNodeWebhookUrl('default'),
					events,
					description: `n8n workflow ${this.getWorkflow().id ?? ''}`.trim(),
				};
				if (projectIds.length) body.project_ids = projectIds;
				if (Object.keys(filter).length) body.filter = filter;

				const created = await actbellApiRequest.call(this, 'POST', '/webhooks', body);
				if (!created.id) return false;
				const staticData = this.getWorkflowStaticData('node');
				staticData.webhookId = created.id;
				staticData.webhookSecret = created.secret;
				return true;
			},

			async delete(this: IHookFunctions): Promise<boolean> {
				const staticData = this.getWorkflowStaticData('node');
				if (staticData.webhookId) {
					try {
						await actbellApiRequest.call(this, 'DELETE', `/webhooks/${staticData.webhookId as string}`);
					} catch (error) {
						this.logger.warn(`Could not delete ActBell webhook: ${(error as Error).message}`);
						return false;
					}
				}
				delete staticData.webhookId;
				delete staticData.webhookSecret;
				return true;
			},
		},
	};

	async webhook(this: IWebhookFunctions): Promise<IWebhookResponseData> {
		const req = this.getRequestObject();
		const headers = this.getHeaderData() as IDataObject;
		const options = this.getNodeParameter('options', {}) as IDataObject;
		const staticData = this.getWorkflowStaticData('node');
		const secret = staticData.webhookSecret as string | undefined;

		if (options.verifySignature !== false && secret) {
			const raw = (req as unknown as { rawBody?: Buffer }).rawBody ?? JSON.stringify(req.body ?? {});
			const check = verifyWebhookSignature({
				secret,
				id: headers['webhook-id'] as string,
				timestamp: headers['webhook-timestamp'] as string,
				signature: headers['webhook-signature'] as string,
				rawBody: raw,
			});
			if (!check.ok) {
				const res = this.getResponseObject();
				res.status(401).json({ error: check.reason });
				return { noWebhookResponse: true };
			}
		}

		const envelope = this.getBodyData() as IDataObject;
		// "webhook.ping" (from POST /webhooks/{id}/test) is acknowledged but does not start the workflow
		if (envelope.type === 'webhook.ping' || envelope.type === 'ping') return { webhookResponse: { ok: true } };

		const item = options.simplify === false ? envelope : (flattenEvent(envelope) as IDataObject);
		return { workflowData: [this.helpers.returnJsonArray(item)] };
	}
}
