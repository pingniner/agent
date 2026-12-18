const fs = require('fs');
const os = require('os');

/**
 * CPU usage averaged over the time since the previous run.
 *
 * The agent starts from cron at second 0 of every minute, which is also when
 * every other cron job and Laravel scheduler on the machine starts. A short
 * sample taken right then measures that burst, not the minute: a server idling
 * at 5% was reported at 90%+. Diffing the kernel's cumulative CPU counters
 * against the ones saved on the previous run gives the true average over the
 * whole interval instead, the same way vmstat and sar compute theirs.
 */

/**
 * Longest gap between runs that still counts as "the previous run". Anything
 * older (a machine that was off, a paused schedule) is not a fair average of
 * the current state.
 */
const MAX_WINDOW_MS = 2 * 60 * 60 * 1000;

/**
 * Parse the aggregate "cpu" line of /proc/stat.
 *
 * Linux reports guest time inside user time already, so it is not added to
 * the total a second time.
 *
 * @param {string} procStat
 * @returns {{ user: number, nice: number, system: number, idle: number, irq: number, steal: number, guest: number, total: number } | null}
 */
function parseProcStat(procStat) {
    const line = String(procStat).split('\n').find((candidate) => /^cpu\s/.test(candidate));

    if (!line) {
        return null;
    }

    const [user, nice, system, idle, iowait = 0, irq = 0, softirq = 0, steal = 0, guest = 0, guestNice = 0] = line
        .trim()
        .split(/\s+/)
        .slice(1)
        .map(Number);

    if ([user, nice, system, idle].some((value) => !Number.isFinite(value))) {
        return null;
    }

    const times = {
        user: user - guest,
        nice: nice - guestNice,
        system,
        idle: idle + iowait,
        irq: irq + softirq,
        steal,
        guest: guest + guestNice,
    };

    times.total = times.user + times.nice + times.system + times.idle + times.irq + times.steal + times.guest;

    return times;
}

/**
 * Cumulative CPU times for the whole machine.
 *
 * @returns {{ source: string, times: object } | null}
 */
function readCpuTimes() {
    if (os.platform() === 'linux') {
        try {
            const times = parseProcStat(fs.readFileSync('/proc/stat', 'utf8'));

            if (times) {
                return { source: 'procstat', times };
            }
        } catch (error) {
            // Fall through to os.cpus(), which every platform has.
        }
    }

    const times = { user: 0, nice: 0, system: 0, idle: 0, irq: 0, steal: 0, guest: 0 };

    for (const cpu of os.cpus()) {
        times.user += cpu.times.user;
        times.nice += cpu.times.nice;
        times.system += cpu.times.sys;
        times.idle += cpu.times.idle;
        times.irq += cpu.times.irq;
    }

    times.total = times.user + times.nice + times.system + times.idle + times.irq;

    if (times.total <= 0) {
        return null;
    }

    return { source: 'oscpus', times };
}

/**
 * Average usage between two snapshots, in the same shape systeminformation
 * uses for currentLoad. Returns null when the snapshots can't be compared:
 * none saved yet, counters from another source, a reboot in between, or too
 * long a gap.
 *
 * @param {{ source: string, at: number, times: object } | null | undefined} previous
 * @param {{ source: string, at: number, times: object }} current
 * @returns {object | null}
 */
function loadBetween(previous, current) {
    if (!previous || !previous.times || !current || !current.times) {
        return null;
    }

    if (previous.source !== current.source) {
        return null;
    }

    const elapsed = current.at - previous.at;

    if (!(elapsed > 0) || elapsed > MAX_WINDOW_MS) {
        return null;
    }

    const delta = {};

    for (const field of ['user', 'nice', 'system', 'idle', 'irq', 'steal', 'guest', 'total']) {
        delta[field] = (current.times[field] || 0) - (previous.times[field] || 0);

        // Counters only go down across a reboot.
        if (delta[field] < 0) {
            return null;
        }
    }

    if (delta.total <= 0) {
        return null;
    }

    const percent = (value) => (value / delta.total) * 100;

    return {
        currentLoad: percent(delta.total - delta.idle),
        currentLoadUser: percent(delta.user),
        currentLoadSystem: percent(delta.system),
        currentLoadNice: percent(delta.nice),
        currentLoadIdle: percent(delta.idle),
        currentLoadIrq: percent(delta.irq),
        currentLoadSteal: percent(delta.steal),
        currentLoadGuest: percent(delta.guest),
        windowSeconds: Math.round(elapsed / 1000),
    };
}

/**
 * Average CPU usage since the previous run, saving this run's counters for
 * the next one. Returns null on the first run, or whenever no fair average
 * is available, so the caller can fall back to a short sample.
 *
 * @param {string} statePath
 * @param {() => number} [now]
 * @returns {object | null}
 */
function loadSinceLastRun(statePath, now = Date.now) {
    const reading = readCpuTimes();

    if (!reading) {
        return null;
    }

    const current = { ...reading, at: now() };

    let previous = null;

    try {
        previous = JSON.parse(fs.readFileSync(statePath, 'utf8'));
    } catch (error) {
        previous = null;
    }

    try {
        fs.writeFileSync(statePath, JSON.stringify(current));
    } catch (error) {
        // Without the file the next run falls back to a short sample.
    }

    return loadBetween(previous, current);
}

module.exports = {
    MAX_WINDOW_MS,
    parseProcStat,
    readCpuTimes,
    loadBetween,
    loadSinceLastRun,
};
