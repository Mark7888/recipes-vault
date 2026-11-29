import pino from 'pino';
import { env } from '../config/env.js';

export const logger = pino({
  level: env.NODE_ENV === 'production' ? 'info' : 'debug',
  /**
   * pino-http serializes the whole request, headers included. Without this,
   * every bearer token, API key and session cookie is written to the log in
   * clear text — and an API key is a long-lived credential, so a log file, a
   * shipper or a crash dump would hand over standing account access.
   */
  redact: {
    paths: [
      'req.headers.authorization',
      'req.headers["x-api-key"]',
      'req.headers.cookie',
      'res.headers["set-cookie"]',
    ],
    censor: '[redacted]',
  },
});
