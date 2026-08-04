import { spawn } from 'node:child_process';

const url = process.env.DEV_GUARD_URL || 'http://localhost:3000/bazi';
const intervalMs = Number(process.env.DEV_GUARD_INTERVAL_MS || 5000);
const startupGraceMs = Number(process.env.DEV_GUARD_STARTUP_GRACE_MS || 30000);
const timeoutMs = Number(process.env.DEV_GUARD_TIMEOUT_MS || 4500);
const restartDelayMs = Number(process.env.DEV_GUARD_RESTART_DELAY_MS || 1500);
const maxFailures = Number(process.env.DEV_GUARD_FAILURES || 2);

let child;
let startedAt = 0;
let failures = 0;
let restarting = false;
let shuttingDown = false;

function stamp(message) {
  const time = new Date().toLocaleTimeString('zh-CN', { hour12: false });
  console.log(`[dev:guard ${time}] ${message}`);
}

function startDev() {
  startedAt = Date.now();
  failures = 0;
  child = spawn('npm', ['run', 'dev'], {
    cwd: process.cwd(),
    detached: process.platform !== 'win32',
    env: process.env,
    stdio: 'inherit',
  });

  child.on('exit', (code, signal) => {
    if (shuttingDown || restarting) return;
    stamp(`dev server exited (${signal || code}); restarting`);
    scheduleRestart();
  });
}

function stopDev(signal = 'SIGTERM') {
  if (!child || child.killed) return;
  try {
    if (process.platform === 'win32') child.kill(signal);
    else process.kill(-child.pid, signal);
  } catch {
    child.kill(signal);
  }
}

function scheduleRestart() {
  if (restarting || shuttingDown) return;
  restarting = true;
  stopDev();
  setTimeout(() => {
    restarting = false;
    startDev();
  }, restartDelayMs);
}

async function checkHealth() {
  if (!child || restarting || shuttingDown) return;
  if (Date.now() - startedAt < startupGraceMs) return;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { method: 'HEAD', signal: controller.signal });
    clearTimeout(timer);
    if (response.status >= 500 || response.status === 404) {
      failures += 1;
      stamp(`${url} returned ${response.status} (${failures}/${maxFailures})`);
    } else {
      if (failures > 0) stamp(`${url} recovered with ${response.status}`);
      failures = 0;
    }
  } catch (error) {
    clearTimeout(timer);
    failures += 1;
    stamp(`${url} check failed: ${error instanceof Error ? error.message : 'unknown'} (${failures}/${maxFailures})`);
  }

  if (failures >= maxFailures) {
    stamp('health check failed repeatedly; restarting dev server');
    scheduleRestart();
  }
}

function shutdown(signal) {
  shuttingDown = true;
  stamp(`received ${signal}; stopping dev server`);
  stopDev(signal);
  setTimeout(() => process.exit(0), 500);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

stamp(`watching ${url}`);
startDev();
setInterval(checkHealth, intervalMs);
