import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { chmodSync, closeSync, existsSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const stateDir = path.join(root, '.lan-server');
const pidFile = path.join(stateDir, 'server.pid');
const metaFile = path.join(stateDir, 'server.json');
const logFile = path.join(stateDir, 'server.log');
const accessTokenFile = path.join(stateDir, 'access-token');

const port = Number(process.env.LAN_PORT || 3000);
const hostname = '0.0.0.0';
const mode = process.env.LAN_MODE === 'start' ? 'start' : 'dev';
const aiProvider = process.env.XUANSHU_AI_PROVIDER || process.env.AI_PROVIDER || 'codex';
const codexModel = process.env.CODEX_MODEL || 'gpt-5.6-sol';
const codexReasoningEffort = process.env.CODEX_REASONING_EFFORT || process.env.CODEX_MODEL_REASONING_EFFORT || 'high';
const nextBin = path.join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'next.cmd' : 'next');
const action = process.argv[2] || 'status';

function ensureStateDir() {
  mkdirSync(stateDir, { recursive: true, mode: 0o700 });
  chmodSync(stateDir, 0o700);
}

function readPid() {
  if (!existsSync(pidFile)) return null;
  const value = Number(readFileSync(pidFile, 'utf8').trim());
  return Number.isInteger(value) && value > 0 ? value : null;
}

function readMeta() {
  if (!existsSync(metaFile)) return {};
  try {
    return JSON.parse(readFileSync(metaFile, 'utf8'));
  } catch {
    return {};
  }
}

function persistAccessToken(value) {
  const token = typeof value === 'string' ? value.trim() : '';
  if (!token) return;
  writeFileSync(accessTokenFile, `${token}\n`, { mode: 0o600 });
  chmodSync(accessTokenFile, 0o600);
}

function readOrCreateAccessToken() {
  const configured = process.env.XUANSHU_AI_ACCESS_TOKEN?.trim();
  if (configured) {
    persistAccessToken(configured);
    return configured;
  }
  if (existsSync(accessTokenFile)) {
    const stored = readFileSync(accessTokenFile, 'utf8').trim();
    if (stored) return stored;
  }
  const created = randomBytes(24).toString('base64url');
  persistAccessToken(created);
  return created;
}

function removeState() {
  persistAccessToken(readMeta().accessToken);
  for (const file of [pidFile, metaFile]) {
    if (existsSync(file)) rmSync(file, { force: true });
  }
}

function isAlive(pid) {
  if (!pid) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function localUrls() {
  const addresses = [];
  for (const entries of Object.values(os.networkInterfaces())) {
    for (const entry of entries || []) {
      if (entry.family !== 'IPv4' || entry.internal || entry.address.startsWith('169.254.')) continue;
      addresses.push(entry.address);
    }
  }

  return {
    local: `http://localhost:${port}`,
    lan: [...new Set(addresses)].map(address => `http://${address}:${port}`),
  };
}

function accessUrl(baseUrl, accessToken) {
  if (!accessToken) return baseUrl;
  const params = new URLSearchParams({ token: accessToken, next: '/' });
  return `${baseUrl}/api/ai/access?${params}`;
}

function printUrls(accessToken) {
  const urls = localUrls();
  console.log(`Local: ${urls.local}`);
  console.log(`Open:  ${accessUrl(urls.local, accessToken)}`);
  if (urls.lan.length === 0) {
    console.log('LAN: no active IPv4 network address found');
    return;
  }

  for (const url of urls.lan) {
    console.log(`LAN:   ${url}`);
    console.log(`Share: ${accessUrl(url, accessToken)}`);
  }
}

function checkPort(host, targetPort, timeoutMs = 1000) {
  return new Promise(resolve => {
    const socket = net.createConnection({ host, port: targetPort });
    const done = value => {
      socket.destroy();
      resolve(value);
    };

    socket.setTimeout(timeoutMs);
    socket.once('connect', () => done(true));
    socket.once('timeout', () => done(false));
    socket.once('error', () => done(false));
  });
}

async function waitForPort(timeoutMs = 30000) {
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeoutMs) {
    if (await checkPort('127.0.0.1', port, 800)) return true;
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  return false;
}

async function start() {
  ensureStateDir();

  const pid = readPid();
  if (isAlive(pid)) {
    const meta = readMeta();
    console.log(`LAN server is already running (pid ${pid}).`);
    printUrls(meta.accessToken);
    console.log(`Log: ${logFile}`);
    return;
  }
  removeState();

  if (await checkPort('127.0.0.1', port)) {
    console.error(`Port ${port} is already in use by another process.`);
    console.error(`Stop that process first, or use another port: LAN_PORT=3001 npm run lan:start`);
    process.exit(1);
  }

  const logFd = openSync(logFile, 'w');
  const accessToken = readOrCreateAccessToken();
  const args = [mode, '--hostname', hostname, '--port', String(port)];
  const child = spawn(nextBin, args, {
    cwd: root,
    detached: process.platform !== 'win32',
    env: {
      ...process.env,
      AI_PROVIDER: aiProvider,
      CODEX_MODEL: codexModel,
      CODEX_REASONING_EFFORT: codexReasoningEffort,
      XUANSHU_AI_ACCESS_TOKEN: accessToken,
    },
    stdio: ['ignore', logFd, logFd],
  });

  child.unref();
  closeSync(logFd);

  writeFileSync(pidFile, `${child.pid}\n`);
  writeFileSync(
    metaFile,
    JSON.stringify(
      {
        pid: child.pid,
        port,
        hostname,
        mode,
        aiProvider,
        accessToken,
        codexModel: aiProvider === 'codex' || aiProvider === 'codex-cli' || aiProvider === 'openai-codex'
          ? codexModel
          : undefined,
        codexReasoningEffort: aiProvider === 'codex' || aiProvider === 'codex-cli' || aiProvider === 'openai-codex'
          ? codexReasoningEffort
          : undefined,
        startedAt: new Date().toISOString(),
        logFile,
      },
      null,
      2,
    ),
  );
  chmodSync(metaFile, 0o600);

  console.log(`Starting LAN server (pid ${child.pid})...`);
  if (await waitForPort()) {
    console.log('Ready.');
    printUrls(accessToken);
    console.log(`Log: ${logFile}`);
    return;
  }

  console.log('Started, but it is still warming up.');
  printUrls(accessToken);
  console.log(`Check the log if it does not open: ${logFile}`);
}

async function stop() {
  const pid = readPid();
  if (!isAlive(pid)) {
    removeState();
    console.log('LAN server is not running.');
    return;
  }

  console.log(`Stopping LAN server (pid ${pid})...`);
  try {
    if (process.platform === 'win32') process.kill(pid, 'SIGTERM');
    else process.kill(-pid, 'SIGTERM');
  } catch {
    process.kill(pid, 'SIGTERM');
  }

  const startedAt = Date.now();
  while (Date.now() - startedAt < 5000) {
    if (!isAlive(pid)) {
      removeState();
      console.log('Stopped.');
      return;
    }
    await new Promise(resolve => setTimeout(resolve, 250));
  }

  try {
    if (process.platform === 'win32') process.kill(pid, 'SIGKILL');
    else process.kill(-pid, 'SIGKILL');
  } catch {
    process.kill(pid, 'SIGKILL');
  }
  removeState();
  console.log('Stopped.');
}

async function status() {
  const pid = readPid();
  if (isAlive(pid)) {
    const meta = readMeta();
    console.log(`LAN server is running (pid ${pid}, port ${meta.port || port}).`);
    if (meta.aiProvider) {
      console.log(`AI:    ${meta.aiProvider}${meta.codexModel ? ` (${meta.codexModel} · ${meta.codexReasoningEffort || 'high'})` : ''}`);
    }
    printUrls(meta.accessToken);
    console.log(`Log: ${meta.logFile || logFile}`);
    return;
  }

  removeState();
  if (await checkPort('127.0.0.1', port)) {
    console.log(`Port ${port} is responding, but it was not started by this LAN switch.`);
    return;
  }

  console.log('LAN server is not running.');
}

async function printLocalAccessUrl() {
  const meta = readMeta();
  const urls = localUrls();
  console.log(accessUrl(urls.local, meta.accessToken));
}

async function printLanAccessUrl() {
  const meta = readMeta();
  const urls = localUrls();
  console.log(accessUrl(urls.lan[0] || urls.local, meta.accessToken));
}

ensureStateDir();

switch (action) {
  case 'start':
    await start();
    break;
  case 'stop':
    await stop();
    break;
  case 'restart':
    await stop();
    await start();
    break;
  case 'status':
    await status();
    break;
  case 'url':
    await printLocalAccessUrl();
    break;
  case 'share':
    await printLanAccessUrl();
    break;
  default:
    console.error(`Unknown action: ${action}`);
    console.error('Use one of: start, stop, restart, status, url, share');
    process.exit(1);
}
