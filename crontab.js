/**
 * Crontab handling for the Pingniner agent.
 *
 * Kept in its own module so the decision logic can be tested without a cron
 * daemon. Every bug this module exists to fix was a shell-quoting or
 * exit-status mistake in code that could not be exercised anywhere except on a
 * real Linux server.
 */

const { exec, spawn } = require('child_process');

/**
 * Read the current user's crontab.
 *
 * `crontab -l` exits 1 in two very different situations: the user simply has no
 * crontab yet, and something is actually wrong (no cron daemon, denied by
 * /etc/cron.deny). The exit status alone cannot tell them apart, so the message
 * on stderr is used instead.
 *
 * Getting that distinction right is the entire bug this was written for.
 * Treating "no crontab" as fatal skipped installing the job on every freshly
 * provisioned server, where root has no crontab. Treating a real failure as
 * "empty" would be worse still - it would let the removal path overwrite a
 * crontab it had failed to read.
 *
 * @param {(err: Error|null, crontab: {exists: boolean, lines: string[]}) => void} cb
 * @param {(cmd: string, cb: Function) => void} [runner] injectable for tests
 */
function readCrontab(cb, runner) {
    const run = runner || exec;

    run('crontab -l', (error, stdout, stderr) => {
        const output = stdout || '';
        const message = stderr || (error && error.message) || '';

        if (error && !/no crontab/i.test(message)) {
            cb(new Error(message.trim() || 'crontab -l failed'), { exists: false, lines: [] });

            return;
        }

        if (error) {
            // No crontab for this user. An empty one, not a failure.
            cb(null, { exists: false, lines: [] });

            return;
        }

        // A trailing newline yields one empty element; dropping only empty
        // lines keeps comments and blank-ish spacing the user put there.
        const lines = output.split('\n').filter((line) => line.length > 0);

        cb(null, { exists: true, lines: lines });
    });
}

/**
 * Replace the current user's crontab with the given lines.
 *
 * Writes through stdin rather than `echo "..." | crontab -` so the cron line
 * never passes through a shell. The line contains asterisks and slashes, and
 * every quoting or globbing bug this file has had came from building that
 * pipeline as a string.
 *
 * @param {string[]} lines
 * @param {(err: Error|null) => void} cb
 */
function writeCrontab(lines, cb) {
    const child = spawn('crontab', ['-'], { stdio: ['pipe', 'ignore', 'pipe'] });
    let stderr = '';

    child.stderr.on('data', (chunk) => { stderr += chunk.toString(); });

    child.on('error', (err) => cb(err));

    child.on('close', (code) => {
        if (code !== 0) {
            cb(new Error(stderr.trim() || ('crontab - exited ' + code)));

            return;
        }

        cb(null);
    });

    // The trailing newline matters: crontab rejects a file whose last line has
    // none, and an existing crontab that lacked one used to get the new entry
    // concatenated onto it.
    child.stdin.end(lines.join('\n') + '\n');
}

/**
 * Report that scheduling failed, loudly and with a non-zero exit status.
 *
 * The agent used to log to stderr and carry on exiting 0, so the installer
 * printed "Installation Completed" over the top of a machine that would never
 * report in again. The status is what lets PingninerInstaller.sh tell the
 * difference.
 *
 * @param {string} reason
 */
function cronInstallFailed(reason) {
    console.error('');
    console.error('ERROR: the Pingniner agent could not schedule itself.');
    console.error(reason);
    console.error('');
    console.error('The agent is installed but will not run. Common causes:');
    console.error('  - no cron daemon is installed or running (cron / cronie / crond)');
    console.error('  - this user is denied by /etc/cron.deny or absent from /etc/cron.allow');
    console.error('');

    process.exitCode = 1;
}

/**
 * Whether a crontab already contains this exact entry.
 *
 * Compares whole lines. The old check was a substring test against the entire
 * crontab, so a commented-out copy of the line counted as installed and the
 * real job was never created.
 *
 * @param {string[]} lines
 * @param {string} entry
 */
function hasCronEntry(lines, entry) {
    return lines.some((line) => line.trim() === entry.trim());
}

/**
 * The crontab with this exact entry removed.
 *
 * Filtered here rather than with `grep -v`, which received the cron line as an
 * unescaped basic regular expression: the interior asterisks became repetition
 * operators and the pattern could never match the line it was meant to remove.
 *
 * @param {string[]} lines
 * @param {string} entry
 */
function withoutCronEntry(lines, entry) {
    return lines.filter((line) => line.trim() !== entry.trim());
}

module.exports = {
    readCrontab,
    writeCrontab,
    hasCronEntry,
    withoutCronEntry,
    cronInstallFailed,
};
