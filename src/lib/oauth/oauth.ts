import {
	configureOAuth,
	createAuthorizationUrl,
	finalizeAuthorization,
	getSession,
	deleteStoredSession,
	OAuthUserAgent,
	Session,
} from '@atcute/oauth-browser-client';
import { compositeResolver } from 'lib/identity';
import { Notice } from 'obsidian';
import { isDid, type ActorIdentifier } from "@atcute/lexicons/syntax";
import metadata from '../../../client-metadata.json' with { type: 'json' };

export function parseOAuthCallbackInput(input: string): URLSearchParams {
	const trimmed = input.trim();
	const hashIndex = trimmed.indexOf('#');
	const queryIndex = trimmed.indexOf('?');

	let paramString = '';
	if (hashIndex !== -1 && (queryIndex === -1 || hashIndex > queryIndex)) {
		paramString = trimmed.slice(hashIndex + 1);
	} else if (queryIndex !== -1) {
		const afterQuery = trimmed.slice(queryIndex + 1);
		const innerHashIndex = afterQuery.indexOf('#');
		paramString = innerHashIndex !== -1 ? afterQuery.slice(0, innerHashIndex) : afterQuery;
	} else {
		paramString = trimmed.replace(/^[#?]/, '');
	}

	const params = new URLSearchParams(paramString);
	if (!params.get('code') && !params.get('error')) {
		if (hashIndex !== -1) {
			const altParams = new URLSearchParams(trimmed.slice(hashIndex + 1));
			if (altParams.get('code') || altParams.get('error')) {
				return altParams;
			}
		}
		if (queryIndex !== -1) {
			const altParams = new URLSearchParams(trimmed.slice(queryIndex + 1));
			if (altParams.get('code') || altParams.get('error')) {
				return altParams;
			}
		}
	}
	return params;
}

export class OAuthHandler {
	private callbackResolver: ((value: URLSearchParams) => void) | null = null;
	private callbackRejecter: ((reason?: Error) => void) | null = null;
	private callbackTimeout: ReturnType<typeof setTimeout> | null = null;

	constructor() {
		configureOAuth({
			metadata: {
				client_id: metadata.client_id,
				redirect_uri: metadata.redirect_uris[0]!,
			},
			identityResolver: compositeResolver,
		})
	}

	get isWaiting(): boolean {
		return this.callbackResolver !== null;
	}

	cancel(): void {
		if (this.callbackTimeout) {
			clearTimeout(this.callbackTimeout);
			this.callbackTimeout = null;
		}
		if (this.callbackRejecter) {
			this.callbackRejecter(new Error('Login canceled by user'));
		}
		this.callbackResolver = null;
		this.callbackRejecter = null;
	}

	handleCallback(params: URLSearchParams): void {
		if (this.callbackResolver) {
			if (this.callbackTimeout) {
				clearTimeout(this.callbackTimeout);
				this.callbackTimeout = null;
			}
			this.callbackResolver(params);
			this.callbackResolver = null;
			this.callbackRejecter = null;
		} else {
			throw new Error('No login in progress to receive callback');
		}
	}

	async authorize(identifier: string): Promise<Session> {
		const authUrl = await createAuthorizationUrl({
			target: { type: 'account', identifier: identifier as ActorIdentifier },
			scope: metadata.scope,
		});
		await new Promise((resolve) => setTimeout(resolve, 200));

		const waitForCallback = new Promise<URLSearchParams>((resolve, reject) => {
			this.callbackResolver = resolve;
			this.callbackRejecter = reject;

			// timeout after 5 minutes
			this.callbackTimeout = setTimeout(() => {
				if (this.callbackRejecter) {
					this.callbackRejecter(new Error('OAuth callback timed out after 5 minutes'));
					this.callbackResolver = null;
					this.callbackRejecter = null;
				}
			}, 5 * 60_000);
		});

		window.open(authUrl, '_blank');
		new Notice('Continue login in the browser');

		const params = await waitForCallback;
		const { session } = await finalizeAuthorization(params);
		return session;
	}

	async restore(did: string): Promise<Session> {
		if (!isDid(did)) {
			throw new Error("Invalid DID: " + did);
		}
		const session = await getSession(did, { allowStale: false });
		if (!session) {
			throw new Error("No session found for DID: " + did);
		}
		return session;
	}

	async revoke(did: string): Promise<void> {
		if (!isDid(did)) {
			throw new Error("Invalid DID: " + did);
		}
		const session = await getSession(did, { allowStale: true });
		if (session) {
			try {
				const agent = new OAuthUserAgent(session);
				await agent.signOut();
			} catch (error) {
				console.error('Error during sign out:', error);
			}
		}
		deleteStoredSession(did);
	}

}
