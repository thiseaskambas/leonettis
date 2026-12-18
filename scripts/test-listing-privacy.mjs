import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { cp, mkdir, mkdtemp, readdir, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

import { MongoClient } from 'mongodb';
import { MongoMemoryServer } from 'mongodb-memory-server-core';

const locales = (await readdir('messages'))
  .filter((name) => name.endsWith('.json'))
  .map((name) => name.slice(0, -5));
assert.ok(locales.includes('en'));

const area = {
  city: 'Testville',
  region: 'Test Island',
  state: 'Test Province',
};
const privateFields = {
  streetName: 'SecretCypressLane',
  streetNumber: '7231Z',
  zipCode: '94827XY',
  country: 'PrivateCountry',
  coordinates: { lat: 37.91827364, lng: 25.74638291 },
};
const updatedStreet = 'ChangedSecretLane';
const privateValues = [
  privateFields.streetName,
  privateFields.streetNumber,
  privateFields.zipCode,
  privateFields.country,
  ...Object.values(privateFields.coordinates),
  updatedStreet,
  'InternalListingNote',
];
const listings = ['buy', 'rent'].map((listingType) => ({
  id: randomUUID(),
  slug: `privacy-${listingType}`,
  listingType,
  status: 'active',
  category: ['residential'],
  propertyType: 'house',
  title: { en: `Privacy fixture ${listingType}` },
  address: { ...area, ...privateFields },
  internalNote: 'InternalListingNote',
  publishedAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  tags: [],
}));

async function checkPublicPage(url, listing) {
  for (const rsc of [false, true]) {
    const response = await fetch(url, {
      headers: rsc ? { RSC: '1' } : {},
      redirect: 'error',
    });
    const label = `${url} (${rsc ? 'RSC' : 'HTML'})`;
    assert.equal(response.status, 200, label);
    assert.ok(
      response.headers
        .get('content-type')
        ?.startsWith(rsc ? 'text/x-component' : 'text/html'),
      label
    );
    const body = await response.text();
    // Scan the entire document, including the inline Next.js Flight payload.
    for (const value of privateValues) {
      assert.ok(!body.includes(String(value)), `${label} exposed ${value}`);
    }
    assert.ok(body.includes(listing.title.en), `${label} missing fixture`);
    if (!rsc) {
      assert.ok(
        body.includes('self.__next_f.push'),
        `${label} missing serialized props`
      );
      const html = body.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '');
      assert.ok(
        html.includes('>Testville, Test Island, Test Province<'),
        `${label} missing visible area`
      );
    }
    for (const part of Object.values(area)) {
      assert.ok(body.includes(part), `${label} missing ${part}`);
    }
  }
}

async function checkAdmin(origin, password) {
  const listing = listings[0];
  const api = `${origin}/api/admin/listings/${listing.id}`;
  const edit = `${origin}/admin/listings/${listing.id}/edit`;
  assert.equal((await fetch(api)).status, 401);
  const redirect = await fetch(edit, { redirect: 'manual' });
  assert.equal(
    new URL(redirect.headers.get('location'), origin).pathname,
    '/admin/login'
  );

  const login = await fetch(`${origin}/api/admin/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password }),
  });
  assert.equal(login.status, 200);
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const headers = { cookie, 'Content-Type': 'application/json' };
  const editor = await fetch(edit, { headers, redirect: 'error' });
  assert.equal(editor.status, 200);
  const form = await editor.text();
  assert.ok(form.includes(privateFields.streetName));
  const readAddress = async () => {
    const response = await fetch(api, { headers });
    assert.equal(response.status, 200);
    return (await response.json()).listing.address;
  };
  assert.deepEqual(await readAddress(), listing.address);
  const address = { ...listing.address, streetName: updatedStreet };
  const saved = await fetch(api, {
    method: 'PUT',
    headers,
    body: JSON.stringify({ address }),
  });
  assert.equal(saved.status, 200);
  assert.deepEqual(await readAddress(), address);
  await checkPublicPage(`${origin}/en/property/${listing.slug}`, listing);
}

async function freePort() {
  const server = createServer().listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address();
  server.close();
  await once(server, 'close');
  return port;
}

async function run(directory, database) {
  const port = await freePort();
  const origin = `http://127.0.0.1:${port}`;
  const env = {
    ...process.env,
    NODE_ENV: 'production',
    NEXT_PUBLIC_SITE_URL: origin,
    MONGODB_URI: database.getUri(),
    MONGODB_DB_NAME: 'privacy',
    ADMIN_PASSWORD: randomUUID(),
    ADMIN_JWT_SECRET: randomUUID(),
  };
  const client = new MongoClient(env.MONGODB_URI);
  try {
    await client
      .db(env.MONGODB_DB_NAME)
      .collection('listings')
      .insertMany(listings);
  } finally {
    await client.close();
  }

  // Keep the fixture build separate from .next and never load the project's .env.
  for (const file of [
    'src',
    'messages',
    'public',
    'next.config.ts',
    'tsconfig.json',
    'postcss.config.mjs',
    'package.json',
  ]) {
    await cp(file, join(directory, file), { recursive: true });
  }
  const next = (...args) =>
    spawn(
      process.execPath,
      [resolve('node_modules/next/dist/bin/next'), ...args],
      {
        cwd: directory,
        env,
        stdio: 'inherit',
      }
    );
  const [code] = await once(next('build'), 'exit');
  assert.equal(code, 0, 'Production build failed');

  const app = next('start', '--hostname', '127.0.0.1', '--port', String(port));
  try {
    for (let attempt = 0; attempt < 100; attempt++) {
      assert.equal(app.exitCode, null, 'Next.js exited during startup');
      if (await fetch(`${origin}/robots.txt`).catch(() => null)) break;
      await delay(100);
    }
    for (const locale of locales) {
      for (const listing of listings) {
        await checkPublicPage(
          `${origin}/${locale}/${listing.listingType}`,
          listing
        );
        await checkPublicPage(
          `${origin}/${locale}/property/${listing.slug}`,
          listing
        );
      }
      console.log(
        `Verified ${locale} search and detail HTML and RSC responses`
      );
    }
    await checkAdmin(origin, env.ADMIN_PASSWORD);
    console.log(
      'Verified admin access, address editing and public revalidation'
    );
  } finally {
    if (app.exitCode === null && app.signalCode === null) {
      app.kill();
      await once(app, 'exit');
    }
  }
}

await mkdir('build', { recursive: true });
const directory = await mkdtemp('build/privacy-');
const database = new MongoMemoryServer();
try {
  await database.start();
  await run(directory, database);
} finally {
  await database.stop();
  await rm(directory, { recursive: true, force: true });
}
