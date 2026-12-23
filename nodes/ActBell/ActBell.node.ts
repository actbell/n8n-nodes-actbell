import {
	NodeApiError,
	NodeConnectionTypes,
	NodeOperationError,
	type IDataObject,
	type IExecuteFunctions,
	type INodeExecutionData,
	type INodeType,
	type INodeTypeDescription,
	type JsonObject,
} from 'n8n-workflow';
import {
	alertFields,
	alertOperations,
	boardFields,
	boardOperations,
	commentFields,
	commentOperations,
	resourceField,
	taskFields,
	taskOperations,
} from './shared/descriptions';
import { actbellApiRequest, actbellApiRequestAllItems, getBoardOptions, getProjectOptions } from './shared/transport';
import {
	buildAlertBody,
	buildBoardValuesBody,
	buildStatusBody,
	buildTaskCreateBody,
	compact,
	parseJsonObject,
	splitList,
	type AssigneeInput,
} from './shared/utils';

function idempotencyHeader(key: unknown): IDataObject {
	return typeof key === 'string' && key.trim() ? { 'Idempotency-Key': key.trim() } : {};
}

export class ActBell implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'ActBell',
		name: 'actBell',
		icon: { light: 'file:../../icons/actbell.svg', dark: 'file:../../icons/actbell.dark.svg' },
		group: ['output'],
		version: 1,
		subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
		description: 'Send alerts, create and update tasks, comment and push live values to boards in ActBell',
		defaults: { name: 'ActBell' },
		usableAsTool: true,
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: 'actBellApi', required: true }],
		properties: [
			resourceField,
			taskOperations,
			alertOperations,
			boardOperations,
			commentOperations,
			...taskFields,
			...alertFields,
			...boardFields,
			...commentFields,
		],
	};

	methods = {
		loadOptions: {
			getProjects: getProjectOptions,
			getBoards: getBoardOptions,
		},
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const returnData: INodeExecutionData[] = [];

		for (let i = 0; i < items.length; i++) {
			try {
				const resource = this.getNodeParameter('resource', i) as string;
				const operation = this.getNodeParameter('operation', i) as string;
				let result: IDataObject | IDataObject[] = {};

				if (resource === 'task') {
					result = await executeTask.call(this, operation, i);
				} else if (resource === 'alert') {
					result = await executeAlert.call(this, i);
				} else if (resource === 'board') {
					result = await executeBoard.call(this, operation, i);
				} else if (resource === 'comment') {
					result = await executeComment.call(this, operation, i);
				}

				const rows = Array.isArray(result) ? result : [result];
				for (const row of rows) returnData.push({ json: row, pairedItem: { item: i } });
			} catch (error) {
				if (this.continueOnFail()) {
					returnData.push({ json: { error: (error as Error).message }, pairedItem: { item: i } });
					continue;
				}
				if ((error as { httpCode?: string }).httpCode || (error as { response?: unknown }).response) {
					throw new NodeApiError(this.getNode(), error as JsonObject, { itemIndex: i });
				}
				throw new NodeOperationError(this.getNode(), error as Error, { itemIndex: i });
			}
		}
		return [returnData];
	}
}

async function executeTask(this: IExecuteFunctions, operation: string, i: number): Promise<IDataObject | IDataObject[]> {
	if (operation === 'create') {
		const additional = this.getNodeParameter('additionalFields', i, {}) as IDataObject;
		const assignees = (this.getNodeParameter('assignees', i, {}) as { assignee?: AssigneeInput[] }).assignee;
		const body = buildTaskCreateBody({
			projectId: this.getNodeParameter('projectId', i) as string,
			title: this.getNodeParameter('title', i) as string,
			assignees,
			additional: additional as never,
		});
		return actbellApiRequest.call(this, 'POST', '/tasks', body as IDataObject, {}, idempotencyHeader(additional.idempotencyKey));
	}

	if (operation === 'getAll') {
		const returnAll = this.getNodeParameter('returnAll', i) as boolean;
		const limit = returnAll ? 0 : (this.getNodeParameter('limit', i) as number);
		const filters = this.getNodeParameter('filters', i, {}) as IDataObject;
		const qs = compact({
			...filters,
			status: splitList(filters.status).join(',') || undefined,
		}) as IDataObject;
		return actbellApiRequestAllItems.call(this, '/tasks', qs, limit);
	}

	const taskId = encodeURIComponent(this.getNodeParameter('taskId', i) as string);

	if (operation === 'get') return actbellApiRequest.call(this, 'GET', `/tasks/${taskId}`);

	if (operation === 'cancel') {
		await actbellApiRequest.call(this, 'DELETE', `/tasks/${taskId}`);
		return { id: decodeURIComponent(taskId), status: 'cancelled' };
	}

	if (operation === 'updateStatus') {
		const body = buildStatusBody(
			this.getNodeParameter('status', i) as string,
			this.getNodeParameter('resolutionNote', i, '') as string,
		);
		return actbellApiRequest.call(this, 'PATCH', `/tasks/${taskId}`, body as IDataObject);
	}

	if (operation === 'update') {
		const u = this.getNodeParameter('updateFields', i, {}) as IDataObject;
		const fields = parseJsonObject(u.fieldsJson, 'Custom Fields (JSON)');
		const body = compact({
			title: u.title,
			description: u.description,
			priority: u.priority,
			due_at: u.dueAt,
			tags: u.tags !== undefined ? splitList(u.tags) : undefined,
			fields: fields && Object.keys(fields).length ? fields : undefined,
		});
		if (Object.keys(body).length === 0) {
			throw new NodeOperationError(this.getNode(), 'Add at least one field to update', { itemIndex: i });
		}
		const headers: IDataObject = u.etag ? { 'If-Match': u.etag } : {};
		return actbellApiRequest.call(this, 'PATCH', `/tasks/${taskId}`, body as IDataObject, {}, headers);
	}

	throw new NodeOperationError(this.getNode(), `Unsupported operation: ${operation}`, { itemIndex: i });
}

async function executeAlert(this: IExecuteFunctions, i: number): Promise<IDataObject> {
	const eventAction = this.getNodeParameter('eventAction', i) as 'trigger' | 'acknowledge' | 'resolve';
	const additional = this.getNodeParameter('additionalFields', i, {}) as IDataObject;
	const body = buildAlertBody({
		projectId: this.getNodeParameter('projectId', i) as string,
		eventAction,
		dedupKey: this.getNodeParameter('dedupKey', i) as string,
		title: eventAction === 'trigger' ? (this.getNodeParameter('title', i) as string) : undefined,
		assignees:
			eventAction === 'trigger'
				? (this.getNodeParameter('assignees', i, {}) as { assignee?: AssigneeInput[] }).assignee
				: undefined,
		additional: additional as never,
	});
	return actbellApiRequest.call(this, 'POST', '/alerts', body as IDataObject, {}, idempotencyHeader(additional.idempotencyKey));
}

async function executeComment(this: IExecuteFunctions, operation: string, i: number): Promise<IDataObject | IDataObject[]> {
	const taskId = encodeURIComponent(this.getNodeParameter('taskId', i) as string);
	if (operation === 'create') {
		const options = this.getNodeParameter('options', i, {}) as IDataObject;
		const text = (this.getNodeParameter('text', i) as string).trim();
		if (!text) throw new NodeOperationError(this.getNode(), 'Text is required', { itemIndex: i });
		return actbellApiRequest.call(
			this,
			'POST',
			`/tasks/${taskId}/comments`,
			{ text },
			{},
			idempotencyHeader(options.idempotencyKey),
		);
	}
	const returnAll = this.getNodeParameter('returnAll', i) as boolean;
	const limit = returnAll ? 0 : (this.getNodeParameter('limit', i) as number);
	return actbellApiRequestAllItems.call(this, `/tasks/${taskId}/comments`, {}, limit);
}

async function executeBoard(this: IExecuteFunctions, operation: string, i: number): Promise<IDataObject> {
	const boardId = encodeURIComponent(this.getNodeParameter('boardId', i) as string);
	if (operation === 'getData') return actbellApiRequest.call(this, 'GET', `/boards/${boardId}/data`);
	if (operation === 'pushValues') {
		const body = buildBoardValuesBody(
			this.getNodeParameter('valuesJson', i),
			this.getNodeParameter('replace', i, false) as boolean,
		);
		return actbellApiRequest.call(this, 'POST', `/boards/${boardId}/data`, body as IDataObject);
	}
	throw new NodeOperationError(this.getNode(), `Unsupported operation: ${operation}`, { itemIndex: i });
}
