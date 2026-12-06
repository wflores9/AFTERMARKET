import {timingSafeEqual} from 'node:crypto';

export function operatorAuthorized(header, secret) {
  return typeof secret === 'string' && /^[A-Za-z0-9_-]{43}$/.test(secret) &&
    typeof header === 'string' && /^Bearer [A-Za-z0-9_-]{43}$/.test(header) &&
    timingSafeEqual(Buffer.from(header.slice(7)), Buffer.from(secret));
}
