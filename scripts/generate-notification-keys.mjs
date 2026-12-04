import { writeFile } from 'node:fs/promises';

const subject = process.argv[2];
let url;
try { url = new URL(subject); } catch { /* Show usage below. */ }

if (!url || url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
  console.error('Usage: npm run notifications:keys -- https://your-cafe-site.example');
  process.exitCode = 1;
} else {
  const keyPair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const publicKey = Buffer.from(await crypto.subtle.exportKey('raw', keyPair.publicKey)).toString('base64url');
  const { d: privateKey } = await crypto.subtle.exportKey('jwk', keyPair.privateKey);
  const secrets = {
    PUSH_VAPID_PUBLIC_KEY: publicKey,
    PUSH_VAPID_PRIVATE_KEY: privateKey,
    PUSH_VAPID_SUBJECT: url.origin
  };
  try {
    await writeFile('.push-secrets.json', JSON.stringify(secrets, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
    console.log('Created .push-secrets.json for this website. Keep this file private and reuse it for future deployments.');
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    console.error('.push-secrets.json already exists. Reuse it to keep your current notification subscriptions.');
    process.exitCode = 1;
  }
}
