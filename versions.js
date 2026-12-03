const fs = require('node:fs/promises');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');

const platforms = ['WindowsPlayer', 'WindowsStudio64', 'MacPlayer', 'MacStudio'];

function validate(value, platform) {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      typeof value.version !== 'string' || typeof value.clientVersionUpload !== 'string' ||
      !/^\d+\.\d+\.\d+\.\d+$/.test(value.version) ||
      !/^version-[a-f0-9]{16,64}$/.test(value.clientVersionUpload) ||
      (value.bootstrapperVersion !== undefined && typeof value.bootstrapperVersion !== 'string')) {
    throw new Error(`Invalid version response for ${platform}.`);
  }
  return {
    version: value.version,
    clientVersionUpload: value.clientVersionUpload,
    bootstrapperVersion: value.bootstrapperVersion ?? '',
  };
}

async function fetchVersion(platform, fetcher = fetch) {
  const url = `https://clientsettings.roblox.com/v2/client-version/${platform}`;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await fetcher(url, { signal: AbortSignal.timeout(20000) });
      if (!response.ok) {
        if (response.status !== 429 && response.status < 500) {
          throw Object.assign(new Error(`${platform}: HTTP ${response.status}`), { permanent: true });
        }
        throw new Error(`${platform}: HTTP ${response.status}`);
      }
      return validate(await response.json(), platform);
    } catch (error) {
      if (error.permanent || attempt === 2) throw error;
      await delay(1000 * 2 ** attempt);
    }
  }
}

async function readJson(filename) {
  try {
    return JSON.parse(await fs.readFile(filename, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return undefined;
    throw error;
  }
}

async function writeJson(filename, value) {
  await fs.mkdir(path.dirname(filename), { recursive: true });
  const temporary = `${filename}.tmp`;
  await fs.writeFile(temporary, `${JSON.stringify(value, null, 2)}\n`);
  await fs.rename(temporary, filename);
}

async function update(directory = process.cwd(), fetcher = fetch, observedAt = new Date().toISOString()) {
  const versions = await Promise.all(platforms.map(platform => fetchVersion(platform, fetcher)));
  const updates = [];
  for (const [index, platform] of platforms.entries()) {
    const current = versions[index];
    const filename = path.join(directory, `${platform}.json`);
    const previous = await readJson(filename);
    if (previous && JSON.stringify(validate(previous, platform)) === JSON.stringify(current)) continue;
    const historyFile = path.join(directory, 'history', `${platform}.json`);
    const history = await readJson(historyFile) ?? [];
    if (!Array.isArray(history)) throw new Error(`Invalid history for ${platform}.`);
    for (const entry of history) validate(entry, platform);
    history.push({ observedAt, ...current });
    updates.push({ platform, filename, current, historyFile, history });
  }
  for (const item of updates) {
    await writeJson(item.historyFile, item.history);
    await writeJson(item.filename, item.current);
    console.log(`${item.platform}: ${item.current.version} (${item.current.clientVersionUpload})`);
  }
  if (!updates.length) console.log('All platform versions are unchanged.');
  if (process.env.GITHUB_OUTPUT) {
    await fs.appendFile(process.env.GITHUB_OUTPUT, `changed=${updates.length > 0}\n`);
  }
  return updates.map(item => item.platform);
}

if (require.main === module) {
  update().catch(error => {
    console.error(`Version check failed: ${error.message}`);
    process.exitCode = 1;
  });
}

module.exports = { platforms, validate, fetchVersion, update };
