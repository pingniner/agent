const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { parseProcStat, loadBetween, loadSinceLastRun, MAX_WINDOW_MS } = require('../cpu');

function snapshot(at, times, source = 'procstat') {
    const total = ['user', 'nice', 'system', 'idle', 'irq', 'steal', 'guest']
        .reduce((sum, field) => sum + (times[field] || 0), 0);

    return { source, at, times: { user: 0, nice: 0, system: 0, idle: 0, irq: 0, steal: 0, guest: 0, ...times, total } };
}

test('reads the aggregate cpu line of /proc/stat, folding iowait into idle and softirq into irq', () => {
    const times = parseProcStat([
        'cpu  100 5 50 800 20 3 7 10 4 1',
        'cpu0 50 2 25 400 10 1 3 5 2 0',
        'intr 12345',
    ].join('\n'));

    assert.deepStrictEqual(times, {
        user: 96,
        nice: 4,
        system: 50,
        idle: 820,
        irq: 10,
        steal: 10,
        guest: 5,
        total: 995,
    });
});

test('returns null for something that is not /proc/stat', () => {
    assert.strictEqual(parseProcStat('nothing here'), null);
});

test('averages usage over the whole interval, not the busiest seconds', () => {
    // A minute that is idle apart from a 5 second burst of 4 busy cores.
    const previous = snapshot(0, { user: 1000, system: 1000, idle: 100000 });
    const current = snapshot(60000, { user: 1000 + 1500, system: 1000 + 500, idle: 100000 + 22000 });

    const load = loadBetween(previous, current);

    assert.strictEqual(Math.round(load.currentLoad), 8);
    assert.strictEqual(Math.round(load.currentLoadUser), 6);
    assert.strictEqual(Math.round(load.currentLoadSystem), 2);
    assert.strictEqual(Math.round(load.currentLoadIdle), 92);
    assert.strictEqual(load.windowSeconds, 60);
});

test('has no average on the first run', () => {
    assert.strictEqual(loadBetween(null, snapshot(0, { idle: 10 })), null);
});

test('has no average across a reboot', () => {
    const previous = snapshot(0, { user: 5000, idle: 90000 });
    const current = snapshot(60000, { user: 10, idle: 300 });

    assert.strictEqual(loadBetween(previous, current), null);
});

test('has no average when the previous run is too old', () => {
    const previous = snapshot(0, { idle: 100 });
    const current = snapshot(MAX_WINDOW_MS + 1, { idle: 200, user: 10 });

    assert.strictEqual(loadBetween(previous, current), null);
});

test('does not compare counters from different sources', () => {
    const previous = snapshot(0, { idle: 100 }, 'oscpus');
    const current = snapshot(60000, { idle: 200, user: 10 }, 'procstat');

    assert.strictEqual(loadBetween(previous, current), null);
});

test('saves the counters so the next run can average over the interval', () => {
    const statePath = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'pingniner-cpu-')), 'cpu.json');
    let clock = 1000;

    assert.strictEqual(loadSinceLastRun(statePath, () => clock), null);
    assert.ok(fs.existsSync(statePath));

    // Burn a little CPU so the counters move.
    const until = Date.now() + 50;
    while (Date.now() < until) { /* spin */ }
    clock += 60000;

    const load = loadSinceLastRun(statePath, () => clock);

    assert.ok(load, 'expected an average on the second run');
    assert.ok(load.currentLoad >= 0 && load.currentLoad <= 100);
    assert.strictEqual(load.windowSeconds, 60);
});
