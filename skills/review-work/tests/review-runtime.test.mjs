import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import runtime, { streamUsage, pricingCeiling } from '../scripts/review-runtime.mjs';
const {pricingGuard, models: modelPolicy} = JSON.parse(readFileSync(new URL('../references/review-policy.json', import.meta.url), 'utf8'));

test('pricing bumps lower effective input limit; flat prices keep native window', () => {
  const model = {limit: {context: 1_000_000}, cost: [
    {input: .1, output: .5, cache: {read: .01}},
    {tier: {type: 'context', size: 100_000}, input: .5, output: 2.5, cache: {read: .05}},
  ]};
  assert.deepEqual(pricingCeiling(model, pricingGuard.inputFraction), {threshold: 100_000, input: 70_000});
  assert.equal(pricingCeiling({...model, cost: [model.cost[0]]}, pricingGuard.inputFraction), undefined);
  assert.deepEqual(pricingCeiling({...model, cost: [model.cost[1]]}, pricingGuard.inputFraction), {threshold: 100_000, input: 70_000});
  assert.deepEqual(pricingCeiling({...model, cost: [
    {input: 1, output: 1}, {tier: {type: 'context', size: 100_000}, input: 1, output: 1, cache: {read: .1}},
  ]}, pricingGuard.inputFraction), {threshold: 100_000, input: 70_000});
});

test('stream capture preserves byte content and records final billed usage only', async () => {
  const text = 'data: {"id":"gen-1","choices":[{"delta":{"content":"private response"}}]}\r\n\r\n' +
    'data: {"id":"gen-1","usage":{"prompt_tokens":12,"completion_tokens":7,"cost":0.004}}\r\n\r\n' +
    'data: [DONE]\r\n\r\n';
  const bytes = new TextEncoder().encode(text);
  const records = [];
  const input = new Response(new ReadableStream({start(controller) {
    for (let i = 0; i < bytes.length; i += 7) controller.enqueue(bytes.slice(i, i + 7));
    controller.close();
  }}), { headers: { 'content-type': 'text/event-stream' } });
  assert.equal(await streamUsage(input, value => records.push(value)).text(), text);
  assert.deepEqual(records, [
    {event: 'usage', generationID: 'gen-1', usage: {prompt_tokens: 12, completion_tokens: 7, cost: .004}},
    {event: 'end', complete: true},
  ]);
  assert.ok(!JSON.stringify(records).includes('private response'));
});

test('provider usage survives consumer cancellation; malformed capture leaves response bytes intact', async () => {
  const records = [];
  const data = 'data: {"id":"gen-cancel","usage":{"cost":0.01,"prompt_tokens":5,"completion_tokens":3}}\n\n';
  const response = streamUsage(new Response(new ReadableStream({start(controller) {
    controller.enqueue(new TextEncoder().encode(data));
  }}), {headers: {'content-type': 'text/event-stream'}}), value => records.push(value));
  const reader = response.body.getReader();
  await reader.read();
  await reader.cancel();
  assert.equal(records.filter(r => r.event === 'usage').length, 1);
  assert.equal(records.filter(r => r.event === 'end' && r.complete).length, 0);
  const malformed = 'data: not-json\n\ndata: [DONE]\n\n';
  const errors = [];
  assert.equal(await streamUsage(new Response(malformed, {headers: {'content-type': 'text/event-stream'}}), value => errors.push(value)).text(), malformed);
  assert.ok(errors.some(r => r.event === 'capture-error'));
  assert.ok(!errors.some(r => r.event === 'end' && r.complete));
  const oversized = JSON.stringify({content: 'x'.repeat(4_000_001)});
  assert.equal(await streamUsage(new Response(oversized), value => errors.push(value)).text(), oversized);
});

test('Go Anthropic stream merges usage without retaining content or arbitrary metadata', async () => {
  const receipt = {billing_source: 'go', list_cost: .02, allowance: .08,
    tokens: {input: 10, output: 7, reasoning: 3, cache_read: 30, cache_write_5m: 0, cache_write_1h: 0},
    private: 'do not retain'};
  const chunks = [
    {type: 'message_start', message: {id: 'msg-go', usage: {input_tokens: 10}}},
    {type: 'content_block_delta', delta: {text: 'private response'}},
    {type: 'message_delta', usage: {output_tokens: 7, cost: 0, opencode: receipt}},
    {type: 'message_stop'},
  ];
  const wire = chunks.map(value => 'data: ' + JSON.stringify(value) + '\n\n').join('');
  const records = [];
  assert.equal(await streamUsage(new Response(wire, {headers: {'content-type': 'text/event-stream'}}), r => records.push(r)).text(), wire);
  const captured = records.find(r => r.event === 'usage');
  assert.equal(captured.generationID, 'msg-go');
  assert.equal(captured.usage.input_tokens, 10);
  assert.equal(captured.usage.cost, 0);
  assert.equal(captured.usage.opencode.tokens.output, 7);
  assert.ok(!JSON.stringify(records).includes('private'));
});

test('assigned routes reject provider fallback, alternate models and forbidden models', async () => {
  const state = mkdtempSync(join(tmpdir(), 'review-runtime-test-'));
  try {
    const run = {id: 'go', marker: 'Review-Run-ID: go', model: 'opencode-go/hy4-flash', effort: 'high'};
    const config = join(state, 'runtime.json');
    writeFileSync(config, JSON.stringify({state, pricingGuard, modelPolicy, runs: [run]}));
    const hooks = new Map();
    await runtime(config).setup({app: {version: 'test'},
      model: {transform: async cb => cb({list: () => []}), list: async () => []},
      session: {hook: async (name, cb) => hooks.set(name, cb)},
      tool: {transform: async cb => cb({add() {}}), hook: async () => {}, list: async () => []}});
    await hooks.get('prompt')({sessionID: 'session', prompt: {text: run.marker}});
    const event = {sessionID: 'session', kind: 'primary', model: {providerID: 'opencode-go', id: 'hy4-flash', variant: 'high'}};
    const request = (url, id = 'hy4-flash') => new Request(url, {method: 'POST', body: JSON.stringify({model: id})});
    for (const url of ['https://openrouter.ai/api/v1/chat/completions', 'http://opencode.ai/inference/go/openai/v1/chat/completions',
      'https://opencode.ai/inference/openai/v1/chat/completions', 'https://opencode.ai/inference/go/openai/v1/chat/completions?fallback=1']) {
      await assert.rejects(hooks.get('http.request')({...event, request: request(url)}), /provider endpoint/);
    }
    const url = 'https://opencode.ai/inference/go/openai/v1/chat/completions';
    await assert.rejects(hooks.get('http.request')({...event, request: request(url, 'gemini-4-argon')}), /wire model/);
    const good = request(url);
    await hooks.get('http.request')({...event, request: good});
    assert.equal(good.headers.get('x-opencode-session'), 'session');
    assert.equal(good.headers.get('user-agent'), 'pingu-pre-pr-review/test');
    // Reject a variant that differs from the assigned high effort.
    await assert.rejects(hooks.get('http.request')({...event, model: {...event.model, variant: 'thinking'}, request: request(url)}), /recorded assignment/);
    for (const model of ['opencode-go/kimi-k2.7-code', 'opencode-go/qwen3.8-max', 'opencode-go/claude-haiku-5-5', 'opencode-go/gemini-4-argon', 'opencode-go/glm-5.2', 'openrouter/anthropic/claude-haiku-5.5', 'openrouter/z-ai/glm-5.3-flash']) {
      writeFileSync(config, JSON.stringify({state, pricingGuard, modelPolicy, runs: [{...run, model}]}));
      await assert.rejects(hooks.get('http.request')({...event, request: request(url)}), /accepted model\/provider policy/);
    }
  } finally { rmSync(state, {recursive: true, force: true}); }
});

test('Go Qwen uses Messages and rejects both chat routes and OpenRouter', async () => {
  const state = mkdtempSync(join(tmpdir(), 'review-runtime-test-'));
  try {
    assert.ok(Object.values(modelPolicy).every(model => model.id.startsWith('opencode-go/')));
    const run = {id: 'qwen', marker: 'Review-Run-ID: qwen', model: 'opencode-go/qwen4-max', effort: 'high'};
    const config = join(state, 'runtime.json');
    writeFileSync(config, JSON.stringify({state, pricingGuard, modelPolicy, runs: [run]}));
    const hooks = new Map();
    await runtime(config).setup({app: {version: 'test'},
      model: {transform: async cb => cb({list: () => []}), list: async () => []},
      session: {hook: async (name, cb) => hooks.set(name, cb)},
      tool: {transform: async cb => cb({add() {}}), hook: async () => {}, list: async () => []}});
    await hooks.get('prompt')({sessionID: 'qwen', prompt: {text: run.marker}});
    const event = {sessionID: 'qwen', kind: 'primary', model: {providerID: 'opencode-go', id: 'qwen4-max', variant: 'high'}};
    const wire = url => new Request(url, {method: 'POST', body: JSON.stringify({model: 'qwen4-max', max_tokens: 8192})});
    for (const url of ['https://openrouter.ai/api/v1/chat/completions', 'https://opencode.ai/inference/go/openai/v1/chat/completions']) {
      await assert.rejects(hooks.get('http.request')({...event, request: wire(url)}), /provider endpoint/);
    }
    const request = wire('https://opencode.ai/inference/go/anthropic/v1/messages');
    await hooks.get('http.request')({...event, request});
    assert.equal(request.headers.get('x-opencode-session'), 'qwen');
  } finally { rmSync(state, {recursive: true, force: true}); }
});

test('Go Qwen enforces a catalogue price reserve and assignment on plain and gzip Messages requests', async () => {
  const state = mkdtempSync(join(tmpdir(), 'review-runtime-test-'));
  try {
    const run = {id: 'qwen', marker: 'Review-Run-ID: qwen', model: 'opencode-go/qwen4-max', effort: 'high'};
    const config = join(state, 'runtime.json');
    writeFileSync(config, JSON.stringify({state, pricingGuard, modelPolicy, runs: [run]}));
    const hooks = new Map(); let transformed;
    await runtime(config).setup({app: {version: 'test'},
      model: {transform: async cb => cb({list: () => [{providerID: 'opencode-go', id: 'qwen4-max',
        limit: {context: 1_000_000}, cost: [{input: 1.5, output: 4.5}, {input: 3, tier: {type: 'context', size: 200_000}}]}],
        update: (provider, id, cb) => { transformed = {limit: {}}; cb(transformed); }}), list: async () => []},
      session: {hook: async (name, cb) => hooks.set(name, cb)},
      tool: {transform: async cb => cb({add() {}}), hook: async () => {}, list: async () => []}});
    assert.equal(transformed.limit.input, 140_000);
    await hooks.get('prompt')({sessionID: 'session', prompt: {text: run.marker}});
    const event = {sessionID: 'session', kind: 'primary', model: {providerID: 'opencode-go', id: 'qwen4-max', variant: 'high'}};
    const url = 'https://opencode.ai/inference/go/anthropic/v1/messages';
    const payload = {model: 'qwen4-max', max_tokens: 8192};
    const json = JSON.stringify(payload);
    const gzip = gzipSync(json);
    const send = async (body, encoding) => {
      const headers = {'content-type': 'application/json'};
      if (encoding) headers['content-encoding'] = encoding;
      const request = new Request(url, {method: 'POST', headers, body});
      const outgoing = {...event, request};
      await hooks.get('http.request')(outgoing);
      assert.equal(outgoing.request, request);
      return request;
    };
    for (const [body, encoding] of [[Buffer.from(json)], [gzip, 'GZip'], [gzip]]) {
      const request = await send(body, encoding);
      assert.equal(request.headers.get('content-encoding'), encoding ?? null);
      assert.equal(request.headers.get('content-type'), 'application/json');
      assert.deepEqual(Buffer.from(await request.arrayBuffer()), body);
    }
    await assert.rejects(send(gzipSync('{"model":"other"}')), /wire model/);
    const excessive = JSON.stringify({...payload, max_tokens: 32000});
    await assert.rejects(send(excessive), /output reserve/);
    await assert.rejects(send(gzipSync(excessive), 'gzip'), /output reserve/);
    await assert.rejects(send(gzipSync(JSON.stringify({...payload, provider: {only: ['pinned']}}))), /unpinned/);
    for (const [body, encoding, message] of [
      [gzip.subarray(0, 8), undefined, 'Invalid gzip review request body'],
      [json, 'gzip', 'Invalid gzip review request body'],
      [gzip, 'identity', 'Unexpected gzip review request body'],
      [gzip, 'br', 'Unsupported review request encoding'],
      [gzip, 'gzip, gzip', 'Unsupported review request encoding'],
      ['private input', undefined, 'Invalid review request JSON'],
      [gzipSync('private input'), 'gzip', 'Invalid review request JSON'],
      ['null', undefined, 'Expected a review request JSON object'],
    ]) await assert.rejects(send(body, encoding), {message});
  } finally {
    assert.ok(state.startsWith(join(tmpdir(), 'review-runtime-test-')));
    rmSync(state, {recursive: true, force: true});
  }
});

test('registered review markers fail closed and overlapping requests keep exact correlation', async () => {
  const state = mkdtempSync(join(tmpdir(), 'review-runtime-test-'));
  try {
    const run = {id: 'owned', marker: 'Review-Run-ID: valid', title: 'R2: GLM',
      model: 'opencode-go/glm-5.3-flash', effort: 'high'};
    const config = join(state, 'runtime.json');
    writeFileSync(config, JSON.stringify({state, pricingGuard, modelPolicy, models: ['opencode-go/qwen4-max'], runs: [run]}));
    const hooks = new Map();
    const protectedModels = [];
    await runtime(config).setup({app: {version: 'test'},
      model: {transform: async callback => callback({list: () => [{providerID: 'opencode-go', id: 'qwen4-max',
        limit: {context: 1_000_000}, cost: [{input: 1}, {input: 2, tier: {type: 'context', size: 100_000}}]}],
        update: (provider, id, callback) => {const draft = {limit: {}}; callback(draft); protectedModels.push(draft);}}), list: async () => []},
      session: {hook: async (name, callback) => hooks.set(name, callback)},
      tool: {transform: async callback => callback({add() {}}), hook: async () => {}, list: async () => []},
    });
    assert.equal(protectedModels[0].limit.input, 70_000, 'Later escalation models receive ceilings before any session uses them');
    for (const marker of ['Review-Run-ID: unknown', 'Review-Run-ID: ', 'Review-Run-ID: valid\nReview-Run-ID: extra']) {
      await assert.rejects(async () => hooks.get('prompt')({sessionID: 'unbound', prompt: {text: marker}}), /Unregistered or malformed/);
    }
    const prompt = {sessionID: 'session', prompt: {text: run.marker, files: ['ambient'], agents: ['ambient'], skills: ['ambient']}};
    await hooks.get('prompt')(prompt);
    assert.deepEqual(prompt.prompt.files, []);
    const model = {providerID: 'opencode-go', id: 'glm-5.3-flash', variant: 'high'};
    const guard = {sessionID: 'session', model, tools: {pingu_review_source: {}, read: {}}};
    await hooks.get('context')(guard);
    await hooks.get('compaction')({sessionID: 'session', model});
    const title = {sessionID: 'session'}; await hooks.get('title')(title); assert.equal(title.result, run.title);
    const request = body => new Request('https://opencode.ai/inference/go/openai/v1/chat/completions', {method: 'POST', body: JSON.stringify({model: 'glm-5.3-flash', ...body})});
    await assert.rejects(hooks.get('http.request')({sessionID: 'session', model, kind: 'primary', request: request({provider: {only: ['pinned']}})}), /unpinned/);
    await assert.rejects(hooks.get('http.request')({sessionID: 'session', model, kind: 'unknown', request: request({})}), /Unknown review request kind/);
    const first = {sessionID: 'session', model, kind: 'primary', request: request({})};
    const second = {sessionID: 'session', model, kind: 'compaction', request: request({})};
    await hooks.get('http.request')(first); await hooks.get('http.request')(second);
    for (const event of [second, first]) {
      event.response = new Response(JSON.stringify({id: 'gen-' + event.kind, usage: {cost: .01, prompt_tokens: 1, completion_tokens: 1}}));
      await hooks.get('http.response')(event); await event.response.text();
    }
    const journal = readFileSync(join(state, 'owned.transport.jsonl'), 'utf8').trim().split('\n').map(JSON.parse);
    for (const usage of journal.filter(r => r.event === 'usage')) {
      const original = journal.find(r => r.event === 'request' && r.requestID === usage.requestID);
      assert.equal(usage.generationID, 'gen-' + original.kind);
    }
    assert.deepEqual(JSON.parse(readFileSync(join(state, 'runtime-ready.json'), 'utf8')).registeredRuns, ['owned']);
  } finally {
    assert.ok(state.startsWith(join(tmpdir(), 'review-runtime-test-')));
    rmSync(state, {recursive: true, force: true});
  }
});

test('review execution tools are scoped to their assignment; raw source access stays blocked', async () => {
  const state = mkdtempSync(join(tmpdir(), 'review-runtime-test-'));
  try {
    const run = {id: 'run', marker: 'Review-Run-ID: opaque', title: 'R1: Qwen',
      model: 'opencode-go/qwen4-max', effort: 'high', executionTools: ['shell', 'browser']};
    const config = join(state, 'runtime.json');
    writeFileSync(config, JSON.stringify({state, pricingGuard, modelPolicy, runs: [run]}));
    const hooks = new Map();
    let sourceTool;
    const executionOptions = [];
    await runtime(config).setup({app: {version: 'test'},
      model: {transform: async callback => callback({list: () => []}), list: async () => []},
      session: {hook: async (name, callback) => hooks.set(name, callback)},
      tool: {transform: async callback => callback({add(tool) { if (tool.name == 'pingu_review_source') sourceTool = tool; },
        update(name, change) { const tool = {options: {codemode: true}}; change(tool); executionOptions.push({name, ...tool.options}); }}),
        hook: async (name, callback) => hooks.set('tool.' + name, callback),
        list: async () => [{id: 'shell'}, {id: 'browser'}, {id: 'pingu_review_source'}]},
    });
    assert.equal(sourceTool.options.codemode, false, 'source reader must be directly visible, not hidden in Code Mode');
    assert.deepEqual(executionOptions, [{name: 'shell', codemode: false}, {name: 'browser', codemode: false}]);
    await hooks.get('prompt')({sessionID: 'owned', prompt: {text: 'Wrapper\n' + run.marker + '\nReview'}});
    const event = {sessionID: 'owned', model: {providerID: 'opencode-go', id: 'qwen4-max', variant: 'high'},
      tools: {shell: {}, browser: {}, read: {}, edit: {}, delegate: {}, pingu_review_source: {}}};
    await hooks.get('context')(event);
    assert.deepEqual(Object.keys(event.tools), ['shell', 'browser', 'pingu_review_source']);
    await hooks.get('tool.execute.before')({sessionID: 'owned', tool: 'shell'});
    await hooks.get('tool.execute.before')({sessionID: 'owned', tool: 'browser'});
    await assert.rejects(hooks.get('tool.execute.before')({sessionID: 'owned', tool: 'read'}), /only use/);
    await assert.rejects(hooks.get('context')({...event, tools: {pingu_review_source: {}, shell: {}}}), /unavailable/);
    writeFileSync(config, JSON.stringify({state, pricingGuard, modelPolicy, runs: [{...run, executionTools: []}]}));
    await assert.rejects(hooks.get('tool.execute.before')({sessionID: 'owned', tool: 'shell'}), /only use/);
    const unrelated = {...event, sessionID: 'other', tools: {shell: {}}};
    await hooks.get('context')(unrelated);
    assert.deepEqual(Object.keys(unrelated.tools), ['shell']);
    assert.ok(readFileSync(join(state, 'runtime-ready.json'), 'utf8').includes('test'));
  } finally { rmSync(state, {recursive: true, force: true}); }
});

test('tier reserve limits output and source bursts while the contract survives native compaction', async () => {
  const state = mkdtempSync(join(tmpdir(), 'review-runtime-test-'));
  try {
    const run = {id: 'tiered', marker: 'Review-Run-ID: tiered', model: 'opencode-go/qwen4-max',
      effort: 'high', head: 'head', from: 'from', base: 'base', reviewContract: 'G01 and G22 must remain in the review contract.'};
    const config = join(state, 'runtime.json');
    writeFileSync(config, JSON.stringify({state, repo: state, helper: 'unused-reader.py', python: join(state, 'missing-python.exe'), pricingGuard, modelPolicy, runs: [run]}));
    writeFileSync(join(state, 'tiered.transport.jsonl'), JSON.stringify({event: 'source', operation: 'diff',
      offset: 12000, nextOffset: 24000, complete: false}) + '\n');
    const hooks = new Map(); let source;
    await runtime(config).setup({app: {version: 'test'},
      model: {transform: async callback => callback({list: () => [{providerID: 'opencode-go', id: 'qwen4-max',
        limit: {context: 1_000_000}, cost: [{input: 1}, {input: 2, tier: {type: 'context', size: 100_000}}]}],
        update: (provider, id, callback) => callback({limit: {}})}), list: async () => []},
      session: {hook: async (name, callback) => hooks.set(name, callback)},
      tool: {transform: async callback => callback({add(tool) {if (tool.name == 'pingu_review_source') source = tool;}}), hook: async () => {}, list: async () => []},
    });
    await hooks.get('prompt')({sessionID: 'session', prompt: {text: run.marker}});
    const model = {providerID: 'opencode-go', id: 'qwen4-max', variant: 'high'};
    // Mirrors SessionModelRequest.prepare in OpenCode 2.1.4: generation options
    // belong to context/compaction, while model.request has only URL/headers.
    const request = {sessionID: 'session', model, kind: 'primary', baseURL: 'https://opencode.ai', headers: {}};
    if (hooks.has('model.request')) await hooks.get('model.request')(request);
    for (const hook of ['context', 'compaction']) {
      const event = {sessionID: 'session', model, options: {maxTokens: 131072}, tools: {pingu_review_source: {}}};
      await hooks.get(hook)(event);
      assert.equal(event.options.maxTokens, 8192, hook + ' must cap generation before native protocol lowering');
      assert.ok(event.system.some(part => part.text.includes('G01 and G22')));
      const systemText = event.system.map(part => part.text).join('\n');
      assert.equal(systemText.includes('Source paging progress'), hook === 'compaction',
        'Only compaction needs changing progress metadata; primary prefixes remain stable for caching');
      if (hook === 'compaction') assert.ok(systemText.includes('"nextOffset":24000'), 'Native summaries receive durable paging cursors');
    }
    const native = body => new Request('https://opencode.ai/inference/go/anthropic/v1/messages', {method: 'POST', body: JSON.stringify({model: 'qwen4-max', ...body})});
    await assert.rejects(hooks.get('http.request')({...request, request: native({max_tokens: 32000})}), /output reserve/);
    await hooks.get('http.request')({...request, request: native({max_tokens: 8192})});
    const first = source.execute({operation: 'search', pattern: 'needle', path: 'scope/file.py'}, {sessionID: 'session'}).catch(error => error);
    const second = await source.execute({operation: 'read', path: 'other.py'}, {sessionID: 'session'});
    assert.equal(JSON.parse(second.content).deferred, true, 'Parallel source calls cannot exceed the reserved page budget');
    const failedProcess = await first;
    assert.equal(failedProcess.code, 'ENOENT');
    const prefix = failedProcess.spawnargs.indexOf('--path-prefix');
    assert.equal(failedProcess.spawnargs[prefix + 1], 'scope/file.py', 'A search path must not silently become a whole-repository search');
  } finally {
    assert.ok(state.startsWith(join(tmpdir(), 'review-runtime-test-')));
    rmSync(state, {recursive: true, force: true});
  }
});
