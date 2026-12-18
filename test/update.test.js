const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { findAgentAsset, verifyDownload, selfUpdate, sha256, RELEASE_API_URL } = require('../update');

const AGENT = Buffer.from("console.log('Pingniner Agent version - ' + v);");
const DOWNLOAD_URL = 'https://github.com/pingniner/agent/releases/download/9.9.9/agent.js';

function release(overrides = {}) {
    return {
        tag_name: '9.9.9',
        assets: [
            { name: 'node-linux-x64', digest: 'sha256:' + 'a'.repeat(64), browser_download_url: 'https://github.com/pingniner/agent/releases/download/9.9.9/node-linux-x64' },
            { name: 'agent.js', digest: 'sha256:' + sha256(AGENT), browser_download_url: DOWNLOAD_URL, ...overrides },
        ],
    };
}

/**
 * A stand-in for axios that serves the release metadata and the asset.
 */
function fakeHttp({ releaseData = release(), body = AGENT } = {}) {
    const requested = [];

    return {
        requested,
        get: async (url) => {
            requested.push(url);

            if (url === RELEASE_API_URL) {
                return { data: releaseData };
            }

            if (url === DOWNLOAD_URL) {
                return { data: body };
            }

            throw new Error('Unexpected request to ' + url);
        },
    };
}

function tempAgent() {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pingniner-update-'));
    const target = path.join(dir, 'agent.js');
    fs.writeFileSync(target, 'old agent');

    return target;
}

test('finds the agent asset and its published digest', () => {
    const asset = findAgentAsset(release());

    assert.strictEqual(asset.version, '9.9.9');
    assert.strictEqual(asset.url, DOWNLOAD_URL);
    assert.strictEqual(asset.sha256, sha256(AGENT));
});

test('refuses an asset without a digest', () => {
    assert.throws(() => findAgentAsset(release({ digest: null })), /digest/);
});

test('refuses an asset hosted anywhere but the agent repository', () => {
    assert.throws(() => findAgentAsset(release({ browser_download_url: 'https://evil.example/agent.js' })), /unexpected address/);
});

test('refuses a download that does not match the digest', () => {
    assert.throws(() => verifyDownload(Buffer.from('<html>Not Found</html>'), sha256(AGENT)), /does not match/);
});

test('refuses a file that matches its digest but is not the agent', () => {
    const page = Buffer.from('<html>Not Found</html>');

    assert.throws(() => verifyDownload(page, sha256(page)), /does not look like/);
});

test('replaces the agent with a verified download', async () => {
    const target = tempAgent();

    const result = await selfUpdate({ http: fakeHttp(), currentVersion: '1.0.0', targetPath: target });

    assert.deepStrictEqual(result, { updated: true, version: '9.9.9' });
    assert.deepStrictEqual(fs.readFileSync(target), AGENT);
    assert.deepStrictEqual(fs.readdirSync(path.dirname(target)), ['agent.js']);
});

test('keeps the current agent when the download fails verification', async () => {
    const target = tempAgent();

    await assert.rejects(
        selfUpdate({ http: fakeHttp({ body: Buffer.from('tampered') }), currentVersion: '1.0.0', targetPath: target }),
        /does not match/,
    );

    assert.strictEqual(fs.readFileSync(target, 'utf8'), 'old agent');
    assert.deepStrictEqual(fs.readdirSync(path.dirname(target)), ['agent.js']);
});

test('does not download anything when already on the latest version', async () => {
    const target = tempAgent();
    const http = fakeHttp();

    const result = await selfUpdate({ http, currentVersion: '9.9.9', targetPath: target });

    assert.deepStrictEqual(result, { updated: false, version: '9.9.9' });
    assert.deepStrictEqual(http.requested, [RELEASE_API_URL]);
    assert.strictEqual(fs.readFileSync(target, 'utf8'), 'old agent');
});
