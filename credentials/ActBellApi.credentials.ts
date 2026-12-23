import type {
	IAuthenticateGeneric,
	ICredentialTestRequest,
	ICredentialType,
	INodeProperties,
} from 'n8n-workflow';

export class ActBellApi implements ICredentialType {
	name = 'actBellApi';

	displayName = 'ActBell API';

	documentationUrl = 'https://github.com/actbell/n8n-nodes-actbell?tab=readme-ov-file#credentials';

	icon = { light: 'file:../icons/actbell.svg', dark: 'file:../icons/actbell.dark.svg' } as const;

	properties: INodeProperties[] = [
		{
			displayName: 'API Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: { password: true },
			required: true,
			default: '',
			placeholder: 'tk_live_...',
			description:
				'An ActBell API key (tk_live_...). An owner or admin of your organization creates it; see the README for the scopes each node needs.',
		},
		{
			displayName: 'Environment',
			name: 'environment',
			type: 'options',
			options: [
				{ name: 'ActBell Cloud', value: 'https://api.actbell.com/v1' },
				{ name: 'Custom URL (Self-Hosted or Local Test Server)', value: 'custom' },
			],
			default: 'https://api.actbell.com/v1',
		},
		{
			displayName: 'Base URL',
			name: 'customBaseUrl',
			type: 'string',
			default: '',
			placeholder: 'http://localhost:3000/v1',
			displayOptions: { show: { environment: ['custom'] } },
		},
	];

	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: {
			headers: {
				Authorization: '=Bearer {{$credentials.apiKey}}',
				'Api-Version': '2026-12-01',
			},
		},
	};

	test: ICredentialTestRequest = {
		request: {
			baseURL:
				'={{$credentials.environment === "custom" ? $credentials.customBaseUrl.replace(/\\/$/, "") : $credentials.environment}}',
			url: '/me',
			method: 'GET',
		},
	};
}
