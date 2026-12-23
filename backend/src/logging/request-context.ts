import { AsyncLocalStorage } from 'node:async_hooks';

/** What is known about the request being handled. Every log line written during it carries this. */
export interface RequestContext {
  requestId: string;
  ip?: string;
  userId?: string;
}

export const requestContext = new AsyncLocalStorage<RequestContext>();
