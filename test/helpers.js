// Minimal fakes for n8n execution / hook / webhook contexts (no n8n server needed)
'use strict';

function makeExecuteContext({ params, items = [{ json: {} }], responses = [] }) {
	const calls = [];
	const ctx = {
		calls,
		getInputData: () => items,
		getNodeParameter: (name, i, fallback) => {
			const p = typeof params === 'function' ? params(i) : params;
			return p[name] !== undefined ? p[name] : fallback;
		},
		getCredentials: async () => ({ apiKey: 'tk_test_x', environment: 'https://api.actbell.com/v1' }),
		getNode: () => ({ name: 'ActBell', type: '@actbell/n8n-nodes-actbell.actBell', typeVersion: 1, parameters: {} }),
		continueOnFail: () => false,
		helpers: {
			httpRequestWithAuthentication: async function (cred, options) {
				calls.push({ cred, ...options });
				const r = responses.length ? responses.shift() : {};
				if (r instanceof Error) throw r;
				return typeof r === 'function' ? r(options) : r;
			},
			returnJsonArray: (x) => (Array.isArray(x) ? x : [x]).map((json) => ({ json })),
		},
		logger: { warn() {}, info() {}, debug() {}, error() {} },
	};
	return ctx;
}

module.exports = { makeExecuteContext };
