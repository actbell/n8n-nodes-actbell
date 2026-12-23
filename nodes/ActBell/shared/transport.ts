import type {
	IDataObject,
	IExecuteFunctions,
	IHookFunctions,
	IHttpRequestMethods,
	IHttpRequestOptions,
	ILoadOptionsFunctions,
	IWebhookFunctions,
} from 'n8n-workflow';
import { resolveBaseUrl } from './utils';

type Ctx = IExecuteFunctions | IHookFunctions | ILoadOptionsFunctions | IWebhookFunctions;

export async function actbellApiRequest(
	this: Ctx,
	method: IHttpRequestMethods,
	path: string,
	body?: IDataObject,
	qs: IDataObject = {},
	headers: IDataObject = {},
): Promise<IDataObject> {
	const credentials = await this.getCredentials('actBellApi');
	const baseURL = resolveBaseUrl(credentials as { environment?: string; customBaseUrl?: string });
	const options: IHttpRequestOptions = {
		method,
		baseURL,
		url: path,
		qs,
		headers: { Accept: 'application/json', ...headers } as IDataObject,
		json: true,
	};
	if (body !== undefined) options.body = body;
	const response = await this.helpers.httpRequestWithAuthentication.call(this, 'actBellApi', options);
	return (response ?? {}) as IDataObject;
}

/** Follows next_cursor pages. Stops at `limit` items when limit > 0. */
export async function actbellApiRequestAllItems(
	this: Ctx,
	path: string,
	qs: IDataObject = {},
	limit = 0,
): Promise<IDataObject[]> {
	const results: IDataObject[] = [];
	let cursor: string | undefined;
	do {
		const page = await actbellApiRequest.call(this, 'GET', path, undefined, {
			...qs,
			limit: limit > 0 ? Math.min(100, limit - results.length) : 100,
			...(cursor ? { cursor } : {}),
		});
		results.push(...((page.data as IDataObject[]) ?? []));
		cursor = page.has_more ? ((page.next_cursor as string) ?? undefined) : undefined;
	} while (cursor && (limit === 0 || results.length < limit));
	return limit > 0 ? results.slice(0, limit) : results;
}

export async function getProjectOptions(this: ILoadOptionsFunctions) {
	const projects = await actbellApiRequestAllItems.call(this, '/projects');
	return projects.map((p) => ({ name: String(p.name ?? p.id), value: String(p.id) }));
}

export async function getBoardOptions(this: ILoadOptionsFunctions) {
	const page = await actbellApiRequest.call(this, 'GET', '/boards');
	const boards = (page.data as IDataObject[]) ?? [];
	return boards.map((b) => ({ name: String(b.name ?? b.id), value: String(b.id) }));
}
