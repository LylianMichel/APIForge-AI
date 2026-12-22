import assert from 'node:assert/strict';import {isPublicIp,validateUrl} from './client';
for(const ip of ['127.0.0.1','10.0.0.1','169.254.169.254','192.168.1.1','100.64.0.1','::1','::ffff:127.0.0.1','198.18.0.1'])assert.equal(isPublicIp(ip),false,ip);
assert.equal(isPublicIp('8.8.8.8'),true);for(const u of ['http://example.com','https://127.0.0.1','https://2130706433','https://a.internal','https://example.com:8080','https://u:p@example.com','file:///etc/passwd'])assert.throws(()=>validateUrl(u));assert.equal(validateUrl('https://example.com').hostname,'example.com');console.log('Tests unitaires OK');
for(const ip of ['0.0.0.0','192.0.2.1','198.51.100.1','203.0.113.1','224.0.0.1','240.0.0.1','192.0.0.1','192.88.99.1','172.16.0.1','255.255.255.255','invalid'])assert.equal(isPublicIp(ip),false,ip);
for(const url of ['https://localhost.','https://[::1]','https://0x7f000001','https://0177.0.0.1','https://example.internal','ftp://example.com'])assert.throws(()=>validateUrl(url));
console.log('Tests d’adresses étendus OK');

import { redirectTarget } from './client';
import { classifyStatus } from '../verification/availability';
const origin = new URL('https://example.com/docs');
assert.equal(redirectTarget(origin, 302, '/current')?.href, 'https://example.com/current');
assert.throws(() => redirectTarget(origin, 302, 'https://example.org/', false));
assert.throws(() => redirectTarget(origin, 307, 'http://example.org/'));
assert.throws(() => redirectTarget(origin, 308, 'https://localhost/'));
assert.deepEqual([204,404,410,401,403,429,500,302].map(classifyStatus),
  ['online','offline','offline','restricted','restricted','restricted','unknown','unknown']);
console.log('Politique de redirection et statuts documentaires OK');
