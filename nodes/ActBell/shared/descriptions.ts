import type { INodeProperties } from 'n8n-workflow';

const priorityOptions = [
	{ name: 'Critical (Full-Screen Alarm, Rings Through Do Not Disturb)', value: 'critical' },
	{ name: 'High (Loud Push, Escalates if Not Acknowledged)', value: 'high' },
	{ name: 'Normal', value: 'normal' },
	{ name: 'Low (Silent)', value: 'low' },
];

const statusOptions = [
	{ name: 'Acknowledged', value: 'acknowledged' },
	{ name: 'Cancelled', value: 'cancelled' },
	{ name: 'In Progress', value: 'in_progress' },
	{ name: 'Open', value: 'open' },
	{ name: 'Resolved', value: 'resolved' },
	{ name: 'Waiting', value: 'waiting' },
];

export const projectField = (show: Record<string, string[]>): INodeProperties => ({
	displayName: 'Project Name or ID',
	name: 'projectId',
	type: 'options',
	typeOptions: { loadOptionsMethod: 'getProjects' },
	required: true,
	default: '',
	description:
		'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
	displayOptions: { show },
});

const taskIdField = (operations: string[], resource = 'task'): INodeProperties => ({
	displayName: 'Task ID',
	name: 'taskId',
	type: 'string',
	required: true,
	default: '',
	placeholder: 'tsk_...',
	displayOptions: { show: { resource: [resource], operation: operations } },
});

const assigneesField = (show: Record<string, string[]>): INodeProperties => ({
	displayName: 'Assignees',
	name: 'assignees',
	type: 'fixedCollection',
	typeOptions: { multipleValues: true },
	default: {},
	placeholder: 'Add Assignee',
	description: 'If empty, the project routing rules or escalation policy decide who is notified',
	displayOptions: { show },
	options: [
		{
			name: 'assignee',
			displayName: 'Assignee',
			values: [
				{
					displayName: 'Identify By',
					name: 'type',
					type: 'options',
					options: [
						{ name: 'Email', value: 'email' },
						{ name: 'Employee ID (External ID)', value: 'external_id' },
						{ name: 'Team ID (On-Duty Members)', value: 'team_id' },
						{ name: 'User ID', value: 'user_id' },
					],
					default: 'external_id',
				},
				{ displayName: 'Value', name: 'value', type: 'string', default: '' },
			],
		},
	],
});

export const resourceField: INodeProperties = {
	displayName: 'Resource',
	name: 'resource',
	type: 'options',
	noDataExpression: true,
	options: [
		{ name: 'Alert', value: 'alert' },
		{ name: 'Board', value: 'board' },
		{ name: 'Comment', value: 'comment' },
		{ name: 'Task', value: 'task' },
	],
	default: 'task',
};

export const taskOperations: INodeProperties = {
	displayName: 'Operation',
	name: 'operation',
	type: 'options',
	noDataExpression: true,
	displayOptions: { show: { resource: ['task'] } },
	options: [
		{ name: 'Cancel', value: 'cancel', description: 'Cancel a task (history is kept)', action: 'Cancel a task' },
		{ name: 'Create', value: 'create', description: 'Create a task and notify assignees', action: 'Create a task' },
		{ name: 'Get', value: 'get', description: 'Get a task', action: 'Get a task' },
		{ name: 'Get Many', value: 'getAll', description: 'Search tasks', action: 'Get many tasks' },
		{ name: 'Update', value: 'update', description: 'Update task fields', action: 'Update a task' },
		{ name: 'Update Status', value: 'updateStatus', description: 'Change the status of a task', action: 'Update the status of a task' },
	],
	default: 'create',
};

export const alertOperations: INodeProperties = {
	displayName: 'Operation',
	name: 'operation',
	type: 'options',
	noDataExpression: true,
	displayOptions: { show: { resource: ['alert'] } },
	options: [
		{
			name: 'Send',
			value: 'send',
			description: 'Trigger, acknowledge or resolve an alert with de-duplication',
			action: 'Send an alert',
		},
	],
	default: 'send',
};

export const commentOperations: INodeProperties = {
	displayName: 'Operation',
	name: 'operation',
	type: 'options',
	noDataExpression: true,
	displayOptions: { show: { resource: ['comment'] } },
	options: [
		{ name: 'Create', value: 'create', description: 'Post a message in the task chat', action: 'Create a comment' },
		{ name: 'Get Many', value: 'getAll', description: 'List messages in the task chat', action: 'Get many comments' },
	],
	default: 'create',
};

const idempotencyOption: INodeProperties = {
	displayName: 'Idempotency Key',
	name: 'idempotencyKey',
	type: 'string',
	default: '',
	description:
		'Same key + same body within 24 hours returns the original result instead of creating a duplicate. Use the event ID of the source system.',
};

export const taskFields: INodeProperties[] = [
	projectField({ resource: ['task'], operation: ['create'] }),
	{
		displayName: 'Title',
		name: 'title',
		type: 'string',
		required: true,
		default: '',
		placeholder: 'เครื่องอัด P-07 อุณหภูมิสูง',
		displayOptions: { show: { resource: ['task'], operation: ['create'] } },
	},
	assigneesField({ resource: ['task'], operation: ['create'] }),
	{
		displayName: 'Additional Fields',
		name: 'additionalFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: { show: { resource: ['task'], operation: ['create'] } },
		options: [
			{
				displayName: 'Action Buttons (JSON)',
				name: 'actionsJson',
				type: 'json',
				default: '[]',
				description: 'Up to 6 buttons as a JSON array. See the README for the button format.',
			},
			{
				displayName: 'AI Call Questions',
				name: 'aiCallQuestions',
				type: 'string',
				typeOptions: { rows: 5 },
				default: '',
				description:
					'One question per line. When AI calls are switched on for your organization, the AI calls the assignee and asks these questions; otherwise the questions are shown in the app.',
			},
			{ displayName: 'AI Call Schedule At', name: 'aiCallScheduleAt', type: 'dateTime', default: '' },
			{
				displayName: 'Custom Fields (JSON)',
				name: 'fieldsJson',
				type: 'json',
				default: '{}',
				description: 'Values for the custom fields of the project, e.g. {"machine":"P-07"}',
			},
			{ displayName: 'Department ID', name: 'departmentId', type: 'string', default: '', placeholder: 'dep_...' },
			{ displayName: 'Description', name: 'description', type: 'string', typeOptions: { rows: 4 }, default: '' },
			{ displayName: 'Due At', name: 'dueAt', type: 'dateTime', default: '' },
			{ displayName: 'Escalation Policy ID', name: 'escalationPolicyId', type: 'string', default: '' },
			idempotencyOption,
			{
				displayName: 'Metadata (JSON)',
				name: 'metadataJson',
				type: 'json',
				default: '{}',
				description: 'Your own key/value strings. Hidden in the app and returned in webhooks.',
			},
			{ displayName: 'Notify', name: 'notify', type: 'boolean', default: true, description: 'Whether to notify assignees' },
			{ displayName: 'Priority', name: 'priority', type: 'options', options: priorityOptions, default: 'normal' },
			{ displayName: 'Source Reference', name: 'sourceRef', type: 'string', default: '', description: 'ID of the record in the source system' },
			{ displayName: 'Source System', name: 'sourceSystem', type: 'string', default: 'n8n' },
			{ displayName: 'Source URL', name: 'sourceUrl', type: 'string', default: '', description: 'Link back to the record (http or https). Shown as a button in the app.' },
			{ displayName: 'Tags', name: 'tags', type: 'string', default: '', description: 'Comma-separated' },
			{
				displayName: 'Task Type (Template Key)',
				name: 'type',
				type: 'string',
				default: '',
				description:
					'Key of a task template, e.g. machine_alarm. The template fills in description, priority and fields you leave empty.',
			},
		],
	},
	taskIdField(['get', 'update', 'updateStatus', 'cancel']),
	{
		displayName: 'Status',
		name: 'status',
		type: 'options',
		options: statusOptions,
		required: true,
		default: 'resolved',
		displayOptions: { show: { resource: ['task'], operation: ['updateStatus'] } },
	},
	{
		displayName: 'Resolution Note',
		name: 'resolutionNote',
		type: 'string',
		default: '',
		displayOptions: { show: { resource: ['task'], operation: ['updateStatus'] } },
	},
	{
		displayName: 'Update Fields',
		name: 'updateFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: { show: { resource: ['task'], operation: ['update'] } },
		options: [
			{ displayName: 'Custom Fields (JSON)', name: 'fieldsJson', type: 'json', default: '{}' },
			{ displayName: 'Description', name: 'description', type: 'string', typeOptions: { rows: 4 }, default: '' },
			{ displayName: 'Due At', name: 'dueAt', type: 'dateTime', default: '' },
			{
				displayName: 'ETag (If-Match)',
				name: 'etag',
				type: 'string',
				default: '',
				description: 'Fail with 412 if someone else changed the task after this version',
			},
			{ displayName: 'Priority', name: 'priority', type: 'options', options: priorityOptions, default: 'normal' },
			{ displayName: 'Tags', name: 'tags', type: 'string', default: '', description: 'Comma-separated. Replaces existing tags.' },
			{ displayName: 'Title', name: 'title', type: 'string', default: '' },
		],
	},
	{
		displayName: 'Return All',
		name: 'returnAll',
		type: 'boolean',
		default: false,
		description: 'Whether to return all results or only up to a given limit',
		displayOptions: { show: { resource: ['task', 'comment'], operation: ['getAll'] } },
	},
	{
		displayName: 'Limit',
		name: 'limit',
		type: 'number',
		typeOptions: { minValue: 1 },
		default: 50,
		description: 'Max number of results to return',
		displayOptions: { show: { resource: ['task', 'comment'], operation: ['getAll'], returnAll: [false] } },
	},
	{
		displayName: 'Filters',
		name: 'filters',
		type: 'collection',
		placeholder: 'Add Filter',
		default: {},
		displayOptions: { show: { resource: ['task'], operation: ['getAll'] } },
		options: [
			{ displayName: 'Assignee', name: 'assignee', type: 'string', default: '', description: 'User ID or employee ID' },
			{ displayName: 'Department ID', name: 'department_id', type: 'string', default: '' },
			{ displayName: 'Priority', name: 'priority', type: 'options', options: priorityOptions, default: 'high' },
			{ displayName: 'Project ID', name: 'project_id', type: 'string', default: '' },
			{ displayName: 'Search Text', name: 'q', type: 'string', default: '', description: 'Matches title and description' },
			{ displayName: 'Source Reference', name: 'source_ref', type: 'string', default: '' },
			{
				displayName: 'Status',
				name: 'status',
				type: 'multiOptions',
				options: statusOptions,
				default: [],
			},
			{ displayName: 'Tag', name: 'tag', type: 'string', default: '' },
			{ displayName: 'Task Type (Template Key)', name: 'type', type: 'string', default: '' },
			{ displayName: 'Updated Since', name: 'updated_since', type: 'dateTime', default: '' },
		],
	},
];

export const alertFields: INodeProperties[] = [
	projectField({ resource: ['alert'], operation: ['send'] }),
	{
		displayName: 'Event Action',
		name: 'eventAction',
		type: 'options',
		options: [
			{ name: 'Trigger', value: 'trigger', description: 'Open a task, or count a repeat if one is still open' },
			{ name: 'Acknowledge', value: 'acknowledge' },
			{ name: 'Resolve', value: 'resolve', description: 'Close the task linked to this dedup key' },
		],
		default: 'trigger',
		displayOptions: { show: { resource: ['alert'], operation: ['send'] } },
	},
	{
		displayName: 'Dedup Key',
		name: 'dedupKey',
		type: 'string',
		required: true,
		default: '',
		placeholder: 'line2/press-07/overheat',
		description: 'Identifies one problem. Repeated triggers with the same key do not create new tasks.',
		displayOptions: { show: { resource: ['alert'], operation: ['send'] } },
	},
	{
		displayName: 'Title',
		name: 'title',
		type: 'string',
		required: true,
		default: '',
		displayOptions: { show: { resource: ['alert'], operation: ['send'], eventAction: ['trigger'] } },
	},
	assigneesField({ resource: ['alert'], operation: ['send'], eventAction: ['trigger'] }),
	{
		displayName: 'Additional Fields',
		name: 'additionalFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: { show: { resource: ['alert'], operation: ['send'] } },
		options: [
			{
				displayName: 'Action Buttons (JSON)',
				name: 'actionsJson',
				type: 'json',
				default: '[]',
				description: 'Up to 6 buttons as a JSON array. See the README for the button format.',
			},
			{ displayName: 'Custom Fields (JSON)', name: 'fieldsJson', type: 'json', default: '{}' },
			{ displayName: 'Description', name: 'description', type: 'string', typeOptions: { rows: 4 }, default: '' },
			{ displayName: 'Escalation Policy ID', name: 'escalationPolicyId', type: 'string', default: '' },
			idempotencyOption,
			{ displayName: 'Note', name: 'note', type: 'string', default: '', description: 'Saved to the timeline on acknowledge or resolve' },
			{ displayName: 'Occurred At', name: 'occurredAt', type: 'dateTime', default: '' },
			{ displayName: 'Priority', name: 'priority', type: 'options', options: priorityOptions, default: 'high' },
			{ displayName: 'Reopen Window (Minutes)', name: 'reopenWindowMinutes', type: 'number', default: 0, description: 'Reopen the previous task if triggered again within this many minutes after resolve' },
			{ displayName: 'Source Reference', name: 'sourceRef', type: 'string', default: '' },
			{ displayName: 'Source System', name: 'sourceSystem', type: 'string', default: 'n8n' },
			{ displayName: 'Source URL', name: 'sourceUrl', type: 'string', default: '' },
			{ displayName: 'Tags', name: 'tags', type: 'string', default: '', description: 'Comma-separated' },
			{ displayName: 'Task Type (Template Key)', name: 'type', type: 'string', default: '' },
		],
	},
];

export const commentFields: INodeProperties[] = [
	taskIdField(['create', 'getAll'], 'comment'),
	{
		displayName: 'Text',
		name: 'text',
		type: 'string',
		typeOptions: { rows: 3 },
		required: true,
		default: '',
		displayOptions: { show: { resource: ['comment'], operation: ['create'] } },
	},
	{
		displayName: 'Options',
		name: 'options',
		type: 'collection',
		placeholder: 'Add Option',
		default: {},
		displayOptions: { show: { resource: ['comment'], operation: ['create'] } },
		options: [
			idempotencyOption,
		],
	},
];

export const boardOperations: INodeProperties = {
	displayName: 'Operation',
	name: 'operation',
	type: 'options',
	noDataExpression: true,
	displayOptions: { show: { resource: ['board'] } },
	options: [
		{
			name: 'Get Data',
			value: 'getData',
			description: 'Read the live values and task counts a board shows',
			action: 'Get board data',
		},
		{
			name: 'Push Values',
			value: 'pushValues',
			description: 'Write live values (numbers, text, on/off) that board widgets display',
			action: 'Push values to a board',
		},
	],
	default: 'pushValues',
};

export const boardFields: INodeProperties[] = [
	{
		displayName: 'Board Name or ID',
		name: 'boardId',
		type: 'options',
		typeOptions: { loadOptionsMethod: 'getBoards' },
		required: true,
		default: '',
		description:
			'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
		displayOptions: { show: { resource: ['board'] } },
	},
	{
		displayName: 'Values (JSON)',
		name: 'valuesJson',
		type: 'json',
		required: true,
		default: '{\n  "line3": { "temp": 72.5, "running": true }\n}',
		description:
			'Nested objects or dotted keys, e.g. {"line3.temp": 72.5}. Numbers, text and true/false are kept; null removes a key. Up to 500 keys per board.',
		displayOptions: { show: { resource: ['board'], operation: ['pushValues'] } },
	},
	{
		displayName: 'Replace All Values',
		name: 'replace',
		type: 'boolean',
		default: false,
		description: 'Whether to delete keys that are not in this request. Off merges the new values into the existing ones.',
		displayOptions: { show: { resource: ['board'], operation: ['pushValues'] } },
	},
];
