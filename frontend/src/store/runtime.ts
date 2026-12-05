import { resolveTransport } from '../config';

/** Resolved once at startup. */
export const config = {
  transport: resolveTransport(),
};
