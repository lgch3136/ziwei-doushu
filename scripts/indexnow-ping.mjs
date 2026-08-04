const endpoint = process.env.INDEXNOW_ENDPOINT;
const key = process.env.INDEXNOW_KEY;

if (!endpoint || !key) {
  console.log('IndexNow skipped: INDEXNOW_ENDPOINT or INDEXNOW_KEY is not configured.');
  process.exit(0);
}

console.log('IndexNow configured, but ping is disabled in the open-source build.');
