const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const RELEASE_API_URL = 'https://api.github.com/repos/pingniner/agent/releases/latest';
const ASSET_NAME = 'agent.js';

/**
 * A marker every real build of the agent contains. It catches the case where
 * GitHub hands back something that is not the agent at all, such as an HTML
 * error page, before the digest check even runs.
 */
const AGENT_MARKER = 'Pingniner Agent version';

/**
 * Hex SHA-256 of a buffer.
 *
 * @param {Buffer} buffer
 * @returns {string}
 */
function sha256(buffer) {
    return crypto.createHash('sha256').update(buffer).digest('hex');
}

/**
 * Pull the agent.js asset out of a GitHub "latest release" response.
 *
 * GitHub publishes a SHA-256 digest for every release asset. An asset
 * without one cannot be verified, so it is treated as missing.
 *
 * @param {object} release
 * @returns {{ version: string, url: string, sha256: string }}
 */
function findAgentAsset(release) {
    const asset = (release && Array.isArray(release.assets) ? release.assets : [])
        .find((candidate) => candidate && candidate.name === ASSET_NAME);

    if (!asset) {
        throw new Error('The latest release has no ' + ASSET_NAME + ' asset.');
    }

    const match = /^sha256:([0-9a-f]{64})$/i.exec(asset.digest || '');

    if (!match) {
        throw new Error('The latest release does not publish a SHA-256 digest for ' + ASSET_NAME + '.');
    }

    if (typeof asset.browser_download_url !== 'string' || !asset.browser_download_url.startsWith('https://github.com/pingniner/agent/')) {
        throw new Error('The latest release points ' + ASSET_NAME + ' at an unexpected address.');
    }

    return {
        version: String(release.tag_name || ''),
        url: asset.browser_download_url,
        sha256: match[1].toLowerCase(),
    };
}

/**
 * Check a downloaded file before it is allowed to replace the running agent.
 *
 * @param {Buffer} buffer
 * @param {string} expectedSha256
 */
function verifyDownload(buffer, expectedSha256) {
    if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
        throw new Error('The download was empty.');
    }

    const actual = sha256(buffer);

    if (actual !== expectedSha256) {
        throw new Error('The download does not match the published digest (expected ' + expectedSha256 + ', got ' + actual + ').');
    }

    if (!buffer.includes(AGENT_MARKER)) {
        throw new Error('The download does not look like the Pingniner agent.');
    }
}

/**
 * Replace the agent with the latest release, but only once it is verified.
 *
 * The new file is written next to the old one and renamed over it, so a
 * failure part-way through leaves the current agent in place rather than a
 * truncated one that never runs again.
 *
 * @param {object} options
 * @param {import('axios').AxiosStatic} options.http
 * @param {string} options.currentVersion
 * @param {string} options.targetPath
 * @returns {Promise<{ updated: boolean, version: string }>}
 */
async function selfUpdate({ http, currentVersion, targetPath }) {
    const release = await http.get(RELEASE_API_URL, {
        timeout: 15000,
        headers: { Accept: 'application/vnd.github+json' },
    });

    const asset = findAgentAsset(release.data);

    if (asset.version === currentVersion) {
        return { updated: false, version: asset.version };
    }

    const download = await http.get(asset.url, {
        timeout: 60000,
        responseType: 'arraybuffer',
        maxRedirects: 5,
    });

    const buffer = Buffer.from(download.data);

    verifyDownload(buffer, asset.sha256);

    const temporaryPath = path.join(path.dirname(targetPath), '.' + path.basename(targetPath) + '.update');

    await fs.promises.writeFile(temporaryPath, buffer);

    try {
        await fs.promises.rename(temporaryPath, targetPath);
    } catch (error) {
        await fs.promises.unlink(temporaryPath).catch(() => {});

        throw error;
    }

    return { updated: true, version: asset.version };
}

module.exports = {
    RELEASE_API_URL,
    findAgentAsset,
    verifyDownload,
    selfUpdate,
    sha256,
};
