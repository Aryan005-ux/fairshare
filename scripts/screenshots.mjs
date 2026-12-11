/**
 * Regenerates the README screenshots from the real app, with realistic demo data.
 *
 *   npm run dev:server:memory                                        # terminal 1: API, in-memory DB
 *   npm --prefix client run build && npm --prefix client run preview # terminal 2: production build
 *   node scripts/screenshots.mjs                                     # terminal 3
 *
 * 1. Seeds two groups through the real API (as four demo users).
 * 2. Drives a local headless Chrome over the DevTools protocol (Node's built-in WebSocket,
 *    no extra dependencies), logging in through the real login form.
 * 3. Writes PNGs to docs/screenshots/.
 *
 * Safety: it only talks to localhost, and stops if the demo users already exist, so it can't
 * add demo data to a real database. The demo password is random and never printed.
 *
 * Options (environment variables): WEB_URL (default http://localhost:4173),
 * CHROME_PATH (default: Google Chrome's usual macOS location).
 */
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const WEB = process.env.WEB_URL ?? 'http://localhost:4173';
const API = `${WEB}/api`;
const CHROME =
  process.env.CHROME_PATH ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'docs', 'screenshots');
const DESKTOP = { width: 1280, height: 860, deviceScaleFactor: 2, mobile: false };
const MOBILE = { width: 390, height: 844, deviceScaleFactor: 3, mobile: true };

if (!['localhost', '127.0.0.1'].includes(new URL(WEB).hostname)) {
  throw new Error(`Refusing to seed demo data into ${WEB}: only localhost is allowed.`);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const password = randomBytes(18).toString('base64url');

// ---------------------------------------------------------------- 1. demo data via the API

async function call(method, path, { cookie, body } = {}) {
  const res = await fetch(API + path, {
    method,
    headers: { 'content-type': 'application/json', ...(cookie && { cookie }) },
    body: body && JSON.stringify(body),
  });
  const json = res.status === 204 ? null : await res.json();
  if (!res.ok) {
    if (res.status === 409 && path === '/auth/register') {
      throw new Error('Demo users already exist. Restart the in-memory API and run again.');
    }
    throw new Error(`${method} ${path} → ${res.status} ${json?.error?.message ?? ''}`);
  }
  return { data: json?.data, cookie: res.headers.getSetCookie()[0]?.split(';')[0] };
}

async function seed() {
  const people = {
    asha: { name: 'Asha Rao', upiId: 'asha@okicici' },
    bilal: { name: 'Bilal Khan', upiId: 'bilal@okaxis' },
    chitra: { name: 'Chitra Iyer', upiId: null },
    dev: { name: 'Dev Mehta', upiId: 'dev@ybl' },
  };
  for (const [key, person] of Object.entries(people)) {
    person.email = `${key}@example.com`;
    const { data, cookie } = await call('POST', '/auth/register', {
      body: { name: person.name, email: person.email, password },
    });
    person.id = data.user._id;
    person.cookie = cookie;
    if (person.upiId) {
      await call('PATCH', '/auth/me', { cookie, body: { upiId: person.upiId } });
    }
  }
  const { asha, bilal, chitra, dev } = people;

  async function group(owner, body, members) {
    const { data } = await call('POST', '/groups', { cookie: owner.cookie, body });
    for (const member of members) {
      await call('POST', `/groups/${data.group._id}/members`, {
        cookie: owner.cookie,
        body: { email: member.email },
      });
    }
    return data.group._id;
  }
  const expense = (groupId, payer, body) =>
    call('POST', `/groups/${groupId}/expenses`, {
      cookie: payer.cookie,
      body: { paidBy: payer.id, ...body },
    });
  // Recorded by `recorder`: the payer's own record waits for the receiver to confirm it,
  // the receiver's record counts straight away.
  const payment = (groupId, from, to, amountPaise, note, date, recorder = from) =>
    call('POST', `/groups/${groupId}/settlements`, {
      cookie: recorder.cookie,
      body: { from: from.id, to: to.id, amountPaise, note, date },
    });
  const each = (...members) => members.map((m) => ({ user: m.id }));

  // A trip where four people paid for different things, split four different ways.
  // Net: Asha +₹3,550 · Bilal −₹475 · Chitra −₹1,875 · Dev −₹1,200
  // → 6 payments one by one, 3 after simplification.
  const goa = await group(asha, { name: 'Goa Trip', description: '4 days in North Goa' }, [
    bilal,
    chitra,
    dev,
  ]);
  await expense(goa, asha, {
    description: 'Beach villa, 3 nights',
    amountPaise: 900_000,
    splitType: 'shares',
    participants: [
      { user: asha.id, value: 2 },
      { user: bilal.id, value: 1 },
      { user: chitra.id, value: 1 },
    ],
    category: 'accommodation',
    date: '2026-12-05',
  });
  await expense(goa, chitra, {
    description: 'Cab from the airport',
    amountPaise: 100_000,
    splitType: 'exact',
    participants: [
      { user: asha.id, value: 30_000 },
      { user: dev.id, value: 70_000 },
    ],
    category: 'transport',
    date: '2026-12-05',
  });
  await expense(goa, bilal, {
    description: 'Dinner at the beach shack',
    amountPaise: 240_000,
    splitType: 'equal',
    participants: each(asha, bilal, chitra, dev),
    category: 'food',
    date: '2026-12-06',
  });
  await expense(goa, dev, {
    description: 'Snacks for the drive',
    amountPaise: 10_000,
    splitType: 'percentage',
    participants: [
      { user: asha.id, value: 5_000 },
      { user: bilal.id, value: 2_500 },
      { user: chitra.id, value: 2_500 },
    ],
    category: 'groceries',
    date: '2026-12-07',
  });
  // A restaurant bill split item by item, with 5% GST and 10% service on ₹4,700 of food.
  await expense(goa, dev, {
    description: 'Dinner at Thalassa',
    amountPaise: 540_500,
    splitType: 'itemized',
    items: [
      {
        name: 'Mezze platter',
        amountPaise: 180_000,
        sharedBy: [asha.id, bilal.id, chitra.id, dev.id],
      },
      { name: 'Grilled prawns', amountPaise: 140_000, sharedBy: [asha.id, bilal.id] },
      { name: 'Lamb souvlaki', amountPaise: 90_000, sharedBy: [dev.id] },
      { name: 'Mocktails', amountPaise: 60_000, sharedBy: [chitra.id, dev.id] },
    ],
    taxPaise: 23_500,
    servicePaise: 47_000,
    category: 'food',
    date: '2026-12-08',
  });
  // Asha got ₹1,000 cash from Chitra and recorded it herself, so it counts at once.
  await payment(goa, chitra, asha, 100_000, 'Cash', '2026-12-09', asha);
  // Chitra says she paid Asha the rest by GPay: it waits for Asha to confirm.
  await payment(goa, chitra, asha, 122_750, 'GPay', '2026-12-10');

  // Flatmates: rent, a bill, and a partial payment back.
  const flat = await group(chitra, { name: 'Flat 4B', description: 'Rent and bills' }, [asha]);
  await expense(flat, chitra, {
    description: 'December rent',
    amountPaise: 3_600_000,
    splitType: 'equal',
    participants: each(asha, chitra),
    category: 'accommodation',
    date: '2026-12-01',
  });
  await expense(flat, asha, {
    description: 'Electricity bill',
    amountPaise: 235_000,
    splitType: 'equal',
    participants: each(asha, chitra),
    category: 'utilities',
    date: '2026-12-03',
  });
  await payment(flat, asha, chitra, 1_000_000, 'GPay', '2026-12-04', chitra);

  return { people, goa, flat };
}

// ---------------------------------------------------------------- 2. headless Chrome

/** Minimal Chrome DevTools Protocol client over Node's built-in WebSocket. */
class DevTools {
  constructor(socket) {
    this.socket = socket;
    this.nextId = 0;
    this.pending = new Map();
    this.waiters = [];
    socket.addEventListener('message', ({ data }) => {
      const message = JSON.parse(data);
      if (message.id) {
        const { resolve, reject } = this.pending.get(message.id);
        this.pending.delete(message.id);
        if (message.error) reject(new Error(message.error.message));
        else resolve(message.result);
      } else {
        this.waiters = this.waiters.filter((w) => !(w.method === message.method && w.resolve()));
      }
    });
  }

  send(method, params = {}) {
    const id = ++this.nextId;
    this.socket.send(JSON.stringify({ id, method, params }));
    return new Promise((resolve, reject) => this.pending.set(id, { resolve, reject }));
  }

  /** Resolves the next time the browser emits `method`. */
  next(method) {
    return new Promise((resolve) =>
      this.waiters.push({ method, resolve: () => resolve() || true }),
    );
  }
}

async function launchChrome() {
  const profile = await mkdtemp(join(tmpdir(), 'fairshare-screenshots-'));
  const chrome = spawn(
    CHROME,
    [
      '--headless=new',
      '--remote-debugging-port=0',
      `--user-data-dir=${profile}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--hide-scrollbars',
      'about:blank',
    ],
    { stdio: 'ignore' },
  );
  // Chrome writes the debugging port it chose to this file once it's ready.
  let port;
  for (let i = 0; i < 100 && !port; i += 1) {
    port = await readFile(join(profile, 'DevToolsActivePort'), 'utf8')
      .then((text) => text.split('\n')[0])
      .catch(() => sleep(100));
  }
  if (!port) throw new Error(`Chrome didn't start. Set CHROME_PATH (tried ${CHROME}).`);

  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const socket = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve);
    socket.addEventListener('error', reject);
  });
  const devtools = new DevTools(socket);
  const close = async () => {
    socket.close();
    chrome.kill();
    await sleep(300);
    await rm(profile, { recursive: true, force: true });
  };
  return { devtools, close };
}

/** Small helpers installed in every page, to find fields by label and buttons by text. */
const PAGE_HELPERS = `
window.__fs = {
  field(label) {
    const byAria = document.querySelector('[aria-label="' + label + '"]');
    if (byAria) return byAria;
    const el = [...document.querySelectorAll('label')].find((l) => l.textContent.trim() === label);
    return el && document.getElementById(el.htmlFor);
  },
  type(label, value) {
    const input = this.field(label);
    if (!input) throw new Error('No field labelled ' + label);
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), 'value').set.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  },
  click(text) {
    const button = [...document.querySelectorAll('button, a')].find((b) => b.textContent.trim() === text);
    if (!button) throw new Error('No button ' + text);
    button.click();
  },
  has(text) {
    // textContent, not innerText: innerText applies CSS text-transform (uppercase headings).
    return document.body.textContent.includes(text);
  },
};`;

async function main() {
  console.log(`Seeding demo data through ${API} …`);
  const { people, goa, flat } = await seed();

  const { devtools, close } = await launchChrome();
  try {
    await devtools.send('Page.enable');
    await devtools.send('Page.addScriptToEvaluateOnNewDocument', { source: PAGE_HELPERS });

    const evaluate = async (expression) => {
      const { result, exceptionDetails } = await devtools.send('Runtime.evaluate', {
        expression,
        awaitPromise: true,
        returnByValue: true,
      });
      if (exceptionDetails) {
        throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
      }
      return result.value;
    };
    const waitFor = async (expression) => {
      for (let i = 0; i < 100; i += 1) {
        if (await evaluate(expression).catch(() => false)) return;
        await sleep(100);
      }
      throw new Error(`Timed out waiting for: ${expression}`);
    };
    const open = async (path, readyText, viewport = DESKTOP) => {
      await devtools.send('Emulation.setDeviceMetricsOverride', viewport);
      const loaded = devtools.next('Page.loadEventFired');
      await devtools.send('Page.navigate', { url: WEB + path });
      await loaded;
      await waitFor(`__fs.has(${JSON.stringify(readyText)})`);
    };
    const logIn = async (person) => {
      await devtools.send('Network.clearBrowserCookies');
      await open('/login', 'Welcome back');
      await evaluate(
        `__fs.type('Email', ${JSON.stringify(person.email)});
         __fs.type('Password', ${JSON.stringify(password)});
         __fs.click('Log in');`,
      );
      await waitFor(`__fs.has('Hi, ${person.name.split(' ')[0]}')`);
    };
    const shots = [];
    const shot = async (name) => {
      // Hide toasts and focus rings; let transitions finish.
      await evaluate(`document.getElementById('toasts').style.display = 'none';
        document.activeElement && document.activeElement.blur();`);
      await sleep(500);
      const { data } = await devtools.send('Page.captureScreenshot', { format: 'png' });
      await writeFile(join(OUT, `${name}.png`), Buffer.from(data, 'base64'));
      shots.push(name);
    };

    await mkdir(OUT, { recursive: true });
    const group = `/groups/${goa}`;

    await devtools.send('Network.clearBrowserCookies');
    await open('/login', 'Welcome back');
    await shot('01-login');

    await logIn(people.asha);
    await waitFor(`__fs.has('Flat 4B') && __fs.has('waiting for your confirmation')`);
    await shot('02-dashboard');

    await open(group, 'Dinner at Thalassa');
    await shot('03-expenses');

    // An itemised bill: chai for two, pakoras for everyone, 5% GST.
    const toggle = (item, person) =>
      `[...document.querySelector('[aria-label="Who had ${item}"]').querySelectorAll('button')]
        .find((b) => b.textContent.endsWith(${JSON.stringify(person)})).click()`;
    await evaluate(`__fs.click('Add expense')`);
    await waitFor(`!!document.querySelector('[role=dialog]')`);
    await evaluate(`__fs.type('Description', 'Chai and pakoras'); __fs.click('Itemised bill');`);
    await waitFor(`!!__fs.field('Item 1 name')`);
    await evaluate(`__fs.type('Item 1 name', 'Onion pakoras'); __fs.type('Item 1 price', '360');
      __fs.click('Add item');`);
    await waitFor(`!!__fs.field('Item 2 name')`);
    await evaluate(`__fs.type('Item 2 name', 'Masala chai'); __fs.type('Item 2 price', '160');`);
    await waitFor(`!!document.querySelector('[aria-label="Who had Masala chai"]')`);
    await evaluate(
      `[...document.querySelector('[aria-label="Who had Masala chai"]').querySelectorAll('button')]
        .find((b) => b.textContent === 'Clear').click()`,
    );
    await evaluate(`${toggle('Masala chai', 'You')}; ${toggle('Masala chai', 'Bilal')};`);
    await evaluate(`document.querySelector('[aria-label="GST: 5% of the items"]').click()`);
    await waitFor(`__fs.has('2 items split between 4 people')`);
    await evaluate(`document.querySelector('[role=dialog] .overflow-y-auto').scrollTop = 1e6`);
    await shot('04-itemised-bill');

    await open(`${group}/balances`, 'Suggested payments');
    await shot('05-balances');

    // The Settle map, after its tangle has collapsed into the plan.
    await evaluate(`const map = document.getElementById('settle-map-heading');
      window.scrollTo(0, map.getBoundingClientRect().top + window.scrollY - 84);`);
    await sleep(3500);
    await shot('06-settle-map');

    await open(`${group}/settlements`, 'Awaiting confirmation');
    await shot('08-payments');

    // Paying someone who hasn't added a UPI ID: Asha owes Chitra in the flat.
    await open(`/groups/${flat}/balances`, 'Suggested payments');
    await evaluate(`__fs.click('Settle up')`);
    await waitFor(`__fs.has("hasn't added a UPI ID")`);
    await shot('10-upi-missing');

    await logIn(people.bilal);
    await open(`${group}/balances`, 'Suggested payments');
    await evaluate(`__fs.click('Pay via UPI')`);
    await waitFor(`__fs.has('Open UPI app')`);
    await shot('07-settle-up-upi');

    await open(`${group}/balances`, 'Suggested payments', MOBILE);
    await shot('09-mobile-balances');

    // Chitra has no UPI ID, so the dashboard asks for one after she logs in.
    await logIn(people.chitra);
    await waitFor(`__fs.has('Add your UPI ID so friends can pay you back')`);
    await shot('11-upi-prompt');

    // Signing up with a UPI ID (filled in, not submitted).
    await devtools.send('Network.clearBrowserCookies');
    await open('/register', 'Create your account');
    await evaluate(`__fs.type('Name', 'Farhan Ali'); __fs.type('Email', 'farhan@example.com');
      __fs.type('Password', ${JSON.stringify(password)});
      __fs.type('UPI ID (optional)', 'farhan@okhdfc');`);
    await shot('12-signup-upi');

    console.log(`Saved ${shots.length} screenshots to docs/screenshots/: ${shots.join(', ')}`);
  } finally {
    await close();
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
