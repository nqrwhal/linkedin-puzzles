'use strict';
const path = require('node:path');
const fs = require('node:fs/promises');
const os = require('node:os');
const crypto = require('node:crypto');

async function hashFiles(root, relative, hash) {
  const entries = (await fs.readdir(path.join(root, relative), { withFileTypes: true }))
    .sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    const name = path.join(relative, entry.name);
    if (entry.isDirectory()) await hashFiles(root, name, hash);
    else if (entry.isFile()) {
      hash.update(name);
      hash.update(await fs.readFile(path.join(root, name)));
    }
  }
}

// Chromium reuses an unpacked extension's service worker in a persistent
// profile even after the files change. Give each extension build a stable
// content-addressed path so a changed build is a fresh unpacked extension.
async function extensionBuildDir(source) {
  const hash = crypto.createHash('sha256');
  hash.update(await fs.readFile(path.join(source, 'manifest.json')));
  await hashFiles(source, 'src', hash);
  const target = path.join(os.tmpdir(), `linkedin-puzzles-extension-${hash.digest('hex').slice(0, 16)}`);
  try {
    await fs.access(path.join(target, 'manifest.json'));
    return target;
  } catch {}
  const staging = `${target}.tmp-${process.pid}`;
  await fs.rm(staging, { recursive: true, force: true });
  await fs.mkdir(staging, { recursive: true });
  await fs.copyFile(path.join(source, 'manifest.json'), path.join(staging, 'manifest.json'));
  await fs.cp(path.join(source, 'src'), path.join(staging, 'src'), { recursive: true });
  try { await fs.rename(staging, target); }
  catch (error) {
    await fs.rm(staging, { recursive: true, force: true });
    if (error.code !== 'ENOTEMPTY' && error.code !== 'EEXIST') throw error;
  }
  return target;
}

async function launch(dataDir, { headless = true } = {}) {
  const { chromium } = require('playwright');
  const extension = await extensionBuildDir(path.resolve(__dirname, '..'));
  await fs.mkdir(path.join(dataDir, 'profile'), { recursive: true, mode: 0o700 });
  return chromium.launchPersistentContext(path.join(dataDir, 'profile'), {
    channel: 'chromium', headless,
    viewport: { width: 1360, height: 800 }, locale: 'en-US', timezoneId: 'America/Los_Angeles',
    args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
    timeout: 60000,
  });
}

async function workerFor(context) {
  const worker = context.serviceWorkers().find(w => w.url().endsWith('/src/background.js'));
  if (worker) return worker;
  return context.waitForEvent('serviceworker', {
    predicate: w => w.url().endsWith('/src/background.js'), timeout: 15000,
  });
}

async function extensionCommand(context, page, game, type) {
  const worker = await workerFor(context);
  return worker.evaluate(async ({ url, game, type }) => {
    const tabs = await chrome.tabs.query({});
    const tab = tabs.find(tab => tab.url === url);
    if (!tab) throw new Error('Game tab is unavailable.');
    // Deliver to any matching game frame; preload games use the outer controller.
    return chrome.tabs.sendMessage(tab.id, { type, game });
  }, { url: page.url(), game, type });
}

module.exports = { launch, workerFor, extensionCommand };
