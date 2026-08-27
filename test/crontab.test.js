const test = require('node:test');
const assert = require('node:assert');

const {
    readCrontab,
    hasCronEntry,
    withoutCronEntry,
} = require('../crontab');

const SERVER_CRON = '* * * * * /opt/pingniner/node /opt/pingniner/agent.js run';

/**
 * A stand-in for child_process.exec, so the decision logic can be exercised
 * without a cron daemon. The real thing only exists on Linux, which is exactly
 * why these bugs shipped.
 */
function fakeExec({ stdout = '', stderr = '', code = 0 }) {
    return (cmd, cb) => {
        const error = code === 0 ? null : Object.assign(new Error(`Command failed: ${cmd}`), { code });

        cb(error, stdout, stderr);
    };
}

test('a user with no crontab reads as empty, not as an error', (t, done) => {
    // The reported bug. crontab -l exits 1 here, and treating that as fatal
    // skipped installing the cron job on every freshly provisioned server.
    const runner = fakeExec({ code: 1, stderr: 'no crontab for root\n' });

    readCrontab((error, crontab) => {
        assert.strictEqual(error, null);
        assert.strictEqual(crontab.exists, false);
        assert.deepStrictEqual(crontab.lines, []);
        done();
    }, runner);
});

test('a genuine crontab failure is reported as an error', (t, done) => {
    // Must not be confused with "no crontab": the removal path writes back what
    // it read, so a failed read reported as empty would wipe the crontab.
    const runner = fakeExec({ code: 1, stderr: 'crontab: command not found\n' });

    readCrontab((error, crontab) => {
        assert.ok(error instanceof Error);
        assert.match(error.message, /command not found/);
        assert.strictEqual(crontab.exists, false);
        done();
    }, runner);
});

test('an existing crontab is read into lines', (t, done) => {
    const runner = fakeExec({ stdout: `# a comment\n0 3 * * * /usr/bin/backup\n${SERVER_CRON}\n` });

    readCrontab((error, crontab) => {
        assert.strictEqual(error, null);
        assert.strictEqual(crontab.exists, true);
        assert.deepStrictEqual(crontab.lines, [
            '# a comment',
            '0 3 * * * /usr/bin/backup',
            SERVER_CRON,
        ]);
        done();
    }, runner);
});

test('a trailing newline does not produce an empty line', (t, done) => {
    // Left in, this would be written back as a blank line that grows by one on
    // every install.
    const runner = fakeExec({ stdout: '0 3 * * * /usr/bin/backup\n' });

    readCrontab((error, crontab) => {
        assert.deepStrictEqual(crontab.lines, ['0 3 * * * /usr/bin/backup']);
        done();
    }, runner);
});

test('an exact entry is detected', () => {
    assert.ok(hasCronEntry(['0 3 * * * /usr/bin/backup', SERVER_CRON], SERVER_CRON));
});

test('a commented-out entry does not count as installed', () => {
    // The old check was a substring test against the whole crontab, so a
    // commented copy made the agent skip installing the real job.
    assert.strictEqual(hasCronEntry([`# ${SERVER_CRON}`], SERVER_CRON), false);
});

test('a similar but different entry does not count as installed', () => {
    const workstation = '0 * * * * /opt/pingniner/node /opt/pingniner/agent.js run';

    assert.strictEqual(hasCronEntry([workstation], SERVER_CRON), false);
});

test('removal takes out the exact entry and leaves everything else', () => {
    const lines = ['# a comment', '0 3 * * * /usr/bin/backup', SERVER_CRON];

    assert.deepStrictEqual(withoutCronEntry(lines, SERVER_CRON), [
        '# a comment',
        '0 3 * * * /usr/bin/backup',
    ]);
});

test('removal does not match on regex metacharacters', () => {
    // The old removal interpolated the entry into `grep -v` as a basic regular
    // expression, where the interior asterisks became repetition operators. It
    // matched neither the intended line nor, thankfully, much else - but a dot
    // in "agent.js" matches any character, so near-misses were a real risk.
    const lookalike = '* * * * * /opt/pingniner/node /opt/pingninerXagentXjs run';

    assert.deepStrictEqual(withoutCronEntry([lookalike], SERVER_CRON), [lookalike]);
});

test('removing an absent entry changes nothing', () => {
    // How the caller tells "removed" from "was never there", instead of
    // reporting success either way.
    const lines = ['0 3 * * * /usr/bin/backup'];

    assert.deepStrictEqual(withoutCronEntry(lines, SERVER_CRON), lines);
});

test('surrounding whitespace does not defeat matching', () => {
    assert.ok(hasCronEntry([`  ${SERVER_CRON}  `], SERVER_CRON));
    assert.deepStrictEqual(withoutCronEntry([`  ${SERVER_CRON}  `], SERVER_CRON), []);
});
