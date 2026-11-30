#!/usr/bin/env node
/**
 * Two-browser check of shared sessions: a host and joiners in separate
 * browser profiles, connected over real WebRTC data channels, by room code
 * (through two local Nostr relays, one of which drops every other message)
 * and by invitation and reply codes.
 *
 *   npm run build && node scripts/e2e-session.mjs [--shots DIR]
 *
 * Needs Playwright with Chromium. Starts `vite preview` and the relays itself.
 */
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync } from 'node:fs';
import { createNostrRelay } from './nostr-relay.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const shots = process.argv.includes('--shots') ? process.argv[process.argv.indexOf('--shots') + 1] : undefined;
if (shots) mkdirSync(shots, { recursive: true });
const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const RBMK = pkg.name.includes('rbmk');
const APP = RBMK ? 'unit2-rbmk' : 'unit1-pwr';
/** The joiner's area, and what the manual trip is called in the event log. */
const AREA = 'Reactor and protection';
const TRIP = RBMK ? 'AZ-5 (emergency shutdown)' : 'Reactor trip';
const PORT = 4179;
const BASE = `http://127.0.0.1:${PORT}/`;

const relays = [createNostrRelay(0), createNostrRelay(0, { dropEvery: 2 })];
await Promise.all(relays.map((r) => r.ready));
const RELAYS = relays.map((r) => r.url()).join('\n');

const preview = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], { stdio: 'pipe' });
await new Promise((resolve, reject) => {
  preview.stdout.on('data', (d) => String(d).includes(String(PORT)) && resolve());
  preview.on('exit', reject);
  setTimeout(resolve, 8000);
});

// Same machine, so local candidates are enough; plain local addresses instead of mDNS names.
const browser = await chromium.launch({ args: ['--disable-features=WebRtcHideLocalIpsWithMdns'] });
const failures = [];
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failures.push(what);
};

async function person(name) {
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, permissions: ['clipboard-read', 'clipboard-write'] });
  await ctx.addInitScript(([app, n, r]) => localStorage.setItem(`${app}.crew`, JSON.stringify({ name: n, relays: r, ice: '' })), [APP, name, RELAYS]);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => failures.push(`${name}: page error ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && console.log(`  [${name} console] ${m.text()}`));
  page.on('dialog', (d) => d.accept());
  return page;
}

const logText = (page) => page.locator('.log .log-list').innerText();
const crewText = (page, text) => page.waitForFunction((t) => document.querySelector('.crew-btn')?.textContent?.includes(t), text, { timeout: 30_000 });

/** The host's room code, once the room is open. */
async function roomCode(host) {
  await openPanel(host);
  await host.locator('.crew-room b').waitFor({ timeout: 30_000 });
  return (await host.locator('.crew-room b').innerText()).trim();
}

async function openPanel(host) {
  if (!(await host.locator('.crew-overlay').isVisible())) await host.locator('.crew-btn').click();
}

/** The host makes an invitation, the joiner (already on ?join) answers it, the host pastes the reply. */
async function invite(host, joiner) {
  await openPanel(host);
  const before = await host.evaluate(() => document.querySelector('.crew-dialog textarea[readonly]')?.value ?? '');
  const byHand = host.locator('.crew-dialog details', { hasText: 'Or invite with a code by hand' });
  if ((await byHand.count()) && !(await byHand.evaluate((d) => d.open))) await byHand.locator('summary').click();
  await host.getByRole('button', { name: /invitation code/ }).click();
  await host.waitForFunction(
    (old) => {
      const v = document.querySelector('.crew-dialog textarea[readonly]')?.value ?? '';
      return v.startsWith('U1I.') && v !== old;
    },
    before,
    { timeout: 30_000 },
  );
  const code = await host.locator('.crew-dialog textarea[readonly]').inputValue();
  await joiner.getByPlaceholder('Paste the invitation code from the host').fill(code);
  await joiner.getByRole('button', { name: 'Make my reply code' }).click();
  await joiner.waitForFunction(() => (document.querySelector('textarea[readonly]')?.value ?? '').startsWith('U1R.'), null, { timeout: 30_000 });
  const reply = await joiner.locator('textarea[readonly]').inputValue();
  await host.getByPlaceholder('Paste their reply code here').fill(reply);
  await host.getByRole('button', { name: 'Connect' }).click();
  return code;
}

async function startHosting(page) {
  await page.goto(BASE);
  await page.locator('.crew-btn').waitFor({ timeout: 30_000 });
  await page.locator('.crew-btn').click();
  await page.getByRole('button', { name: 'Start a session' }).click();
}

try {
  const host = await person('Sam');
  await startHosting(host);
  check((await host.locator('.crew-btn').innerText()).includes('Hosting'), 'host started a session');

  const room = await roomCode(host);
  check(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/.test(room), `host opened room ${room} on the relays`);

  // Anna opens the join link: she is connected through the relays and waits to be let in.
  const anna = await person('Anna');
  await anna.goto(`${BASE}?join=${room}`);
  await anna.getByText('Waiting for the host to let you in').waitFor({ timeout: 30_000 });
  await host.getByRole('button', { name: 'Let in as operator' }).click({ timeout: 30_000 });
  await anna.locator('.crew-btn').waitFor({ timeout: 15_000 });
  check((await anna.locator('.crew-btn').innerText()).includes("Sam's plant"), 'joiner connected over WebRTC and sees the host’s plant');
  check((await anna.locator('.crew-locked').count()) > 0, 'controls outside the joiner’s areas are locked');
  check(await anna.locator('.hdr-speed button').first().isDisabled(), 'joiner cannot change time');

  // Without an area, the rods refuse her.
  await anna.locator('.hdr-clock').click();
  await anna.keyboard.down('w');
  await anna.waitForTimeout(300);
  await anna.keyboard.up('w');
  check((await logText(anna)).includes('not yours'), 'joiner refused outside their area');

  await host.locator('.crew-person', { hasText: 'Anna' }).getByLabel(AREA).check();
  await crewText(anna, 'Reactor');
  check(true, 'area assignment reached the joiner');
  await anna.keyboard.press('a');
  await host.waitForFunction(() => document.querySelector('.log .log-list')?.textContent?.includes('Anna: Acknowledge alarms'), null, { timeout: 5000 });
  check(true, 'host’s event log names the joiner’s action');
  await anna.keyboard.press('Shift+X');
  await host.waitForFunction((t) => document.querySelector('.log .log-list')?.textContent?.includes(`Anna: ${t}`), TRIP, { timeout: 5000 });
  check(true, 'joiner tripped the reactor (open control)');
  const t1 = await host.locator('.hdr-clock').innerText();
  const t2 = await anna.locator('.hdr-clock').innerText();
  check(t1.slice(0, 8) === t2.slice(0, 8), `same plant time (${t1} / ${t2})`);
  if (shots) {
    await openPanel(host);
    await host.waitForTimeout(300);
    await host.screenshot({ path: `${shots}/host-crew.png` });
    await host.locator('.crew-close').click();
    await anna.screenshot({ path: `${shots}/joiner.png` });
  }

  // Anna reloads: the join link takes her straight back in with her area.
  await anna.reload();
  await crewText(anna, 'Reactor');
  check(true, 'joiner reloaded and was let back in through the room with the same areas, without asking');

  // Hand-over: the plant moves to Anna's computer; Sam rejoins her with an invitation and keeps a place.
  const simBefore = await host.locator('.hdr-clock').innerText();
  await openPanel(host);
  await host.getByRole('button', { name: 'Hand over the plant' }).click();
  await crewText(anna, 'Hosting');
  check(true, 'joiner took over the plant and is hosting');
  const simAfter = await anna.locator('.hdr-clock').innerText();
  check(simAfter >= simBefore, `plant continued from the hand-over (${simBefore} → ${simAfter})`);
  await host.waitForURL(/join=/, { timeout: 20_000 });
  await crewText(host, "Anna's plant");
  check(true, 'old host followed the plant to the new host’s room and was let straight in');

  // A third person, let in as an observer; the host ends the session.
  // Ben uses an invitation code instead (no relays).
  const ben = await person('Ben');
  await ben.goto(`${BASE}?join`);
  await ben.getByText('With an invitation code instead').click();
  const code = await invite(anna, ben);
  check(code.length < 2500, `invitation code is ${code.length} characters`);
  await anna.getByRole('button', { name: 'as observer' }).click({ timeout: 30_000 });
  await crewText(ben, 'Observer');
  check(true, 'third person admitted as observer');
  await anna.getByRole('button', { name: 'End session' }).click();
  await ben.locator('.crew-banner').waitFor({ timeout: 10_000 });
  check((await ben.locator('.crew-banner').innerText()).includes('ended'), 'joiner told the session ended');
} catch (err) {
  failures.push(String(err));
  console.error(err);
} finally {
  await browser.close();
  preview.kill();
  await Promise.all(relays.map((r) => r.close()));
}
console.log(failures.length ? `\n${failures.length} problem(s):\n- ${failures.join('\n- ')}` : '\nAll shared-session checks passed.');
process.exit(failures.length ? 1 : 0);
