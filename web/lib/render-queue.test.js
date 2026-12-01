import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { RenderQueue, spawnRenderer } from './render-queue.js';

function deferred() {
  let resolve;
  const promise = new Promise((res) => { resolve = res; });
  return { promise, resolve };
}

async function untilIdle(queue) {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const { running, pending } = queue.stats();
    if (running === 0 && pending === 0) return;
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  assert.fail(`queue did not become idle: ${JSON.stringify(queue.stats())}`);
}

const ok = { status: 200, body: { ok: true } };

describe('RenderQueue defaults', () => {
  it('uses concurrency 1, queue 4, a 120s timeout and the spawn renderer', () => {
    const queue = new RenderQueue();

    assert.deepEqual(queue.stats(), { running: 0, pending: 0, maxConcurrency: 1 });
    assert.equal(queue.maxQueue, 4);
    assert.equal(queue.timeoutMs, 120000);
    assert.equal(queue.run, spawnRenderer);
  });
});

describe('RenderQueue capacity', () => {
  it('answers 429 with Retry-After instead of queueing beyond the cap', async () => {
    const gate = deferred();
    const queue = new RenderQueue({
      maxConcurrency: 1,
      maxQueue: 1,
      timeoutMs: 1000,
      run: async () => {
        await gate.promise;
        return ok;
      },
    });

    const first = queue.enqueue({ id: 'run-a' });
    const second = queue.enqueue({ id: 'run-b' });
    const overflow = await queue.enqueue({ id: 'run-c' });

    assert.equal(overflow.status, 429);
    assert.equal(overflow.body.ok, false);
    assert.equal(overflow.headers['Retry-After'], '5');
    assert.deepEqual(queue.stats(), { running: 1, pending: 1, maxConcurrency: 1 });

    gate.resolve();
    assert.equal((await first).status, 200);
    assert.equal((await second).status, 200);
    await untilIdle(queue);
  });
});

describe('RenderQueue ordering', () => {
  it('runs different runs in FIFO order', async () => {
    const started = [];
    const queue = new RenderQueue({
      maxConcurrency: 1,
      run: async (request) => {
        started.push(request.id);
        await new Promise((resolve) => setTimeout(resolve, 1));
        return ok;
      },
    });

    const results = await Promise.all([
      queue.enqueue({ id: 'first' }),
      queue.enqueue({ id: 'second' }),
      queue.enqueue({ id: 'third' }),
    ]);

    assert.deepEqual(started, ['first', 'second', 'third']);
    assert.deepEqual(results.map((result) => result.status), [200, 200, 200]);
  });

  it('honours a concurrency above one', async () => {
    const gate = deferred();
    const queue = new RenderQueue({
      maxConcurrency: 2,
      run: async () => {
        await gate.promise;
        return ok;
      },
    });

    const a = queue.enqueue({ id: 'a' });
    const b = queue.enqueue({ id: 'b' });
    const c = queue.enqueue({ id: 'c' });

    assert.deepEqual(queue.stats(), { running: 2, pending: 1, maxConcurrency: 2 });

    gate.resolve();
    assert.deepEqual((await Promise.all([a, b, c])).map((result) => result.status), [200, 200, 200]);
    await untilIdle(queue);
  });
});

describe('RenderQueue supersede', () => {
  it('replaces only the pending job of the same run', async () => {
    const gate = deferred();
    const queue = new RenderQueue({
      maxConcurrency: 1,
      run: async () => {
        await gate.promise;
        return ok;
      },
    });

    const running = queue.enqueue({ id: 'same-run' });
    const replaced = queue.enqueue({ id: 'same-run' });
    const otherRun = queue.enqueue({ id: 'other-run' });
    const newest = queue.enqueue({ id: 'same-run' });

    const superseded = await replaced;
    assert.equal(superseded.status, 200);
    assert.equal(superseded.body.superseded, true);
    assert.deepEqual(queue.stats(), { running: 1, pending: 2, maxConcurrency: 1 });

    gate.resolve();
    const [done, other, latest] = await Promise.all([running, otherRun, newest]);
    assert.equal(done.body.superseded, undefined);
    assert.equal(other.body.superseded, undefined);
    assert.equal(latest.body.superseded, undefined);
    await untilIdle(queue);
  });

  it('does not cancel a queued job of another run', async () => {
    const gate = deferred();
    const queue = new RenderQueue({
      maxConcurrency: 1,
      run: async (request) => {
        await gate.promise;
        return { status: 200, body: { ok: true, id: request.id } };
      },
    });

    const a = queue.enqueue({ id: 'run-a' });
    const b = queue.enqueue({ id: 'run-b' });

    gate.resolve();
    const [first, second] = await Promise.all([a, b]);
    assert.equal(first.body.id, 'run-a');
    assert.equal(second.body.id, 'run-b');
  });
});

describe('RenderQueue timeout', () => {
  it('fails a job that exceeds RENDER_TIMEOUT_MS', async () => {
    let aborted = false;
    const queue = new RenderQueue({
      timeoutMs: 20,
      run: (request, { signal }) => new Promise(() => {
        signal.addEventListener('abort', () => { aborted = true; }, { once: true });
      }),
    });

    const result = await queue.enqueue({ id: 'slow-run' });

    assert.equal(result.status, 500);
    assert.equal(result.body.ok, false);
    assert.match(result.body.error, /timed out/i);
    assert.equal(aborted, true);
    await untilIdle(queue);
  });
});
