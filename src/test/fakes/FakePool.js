import { EventEmitter } from 'node:events';

/**
 * Pooled client that records its queries and how it was released.
 * @example const client = new FakePoolClient({ failOn: /INSERT/, failure: new Error('boom') })
 */
export class FakePoolClient {
	queries = [];
	releases = [];

	constructor({ failOn = null, failure = null } = {}) {
		this.failOn = failOn;
		this.failure = failure;
	}

	async query(statement) {
		const text = statement.text ?? statement;
		this.queries.push(text);
		if (this.failOn?.test(text)) throw this.failure;
		return { rows: [], rowCount: 0 };
	}

	release(destroy) {
		this.releases.push(destroy);
	}
}

/**
 * pg.Pool stand-in: answers `result` or rejects with `failure`.
 * @example const pool = new FakePool({ failure: new Error('boom') })
 */
export class FakePool extends EventEmitter {
	endCalls = 0;

	constructor({ result = null, failure = null, client = null } = {}) {
		super();
		this.result = result;
		this.failure = failure;
		this.client = client;
	}

	async query() {
		if (this.failure) throw this.failure;
		return this.result;
	}

	async connect() {
		return this.client;
	}

	async end() {
		this.endCalls += 1;
	}
}
