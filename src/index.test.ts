import {
  APICallError,
  LoadAPIKeyError,
  NoSuchModelError,
} from '@ai-sdk/provider';
import { generateText, Output, streamText, tool } from 'ai';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { createQuickRouter, quickrouter, QUICKROUTER_MODELS } from './index.js';

const endpoint = 'https://api.quickrouter.ai/v1/chat/completions';
const model = 'claude-sonnet-5-5';
const prompt = 'Say hello.';
const weather = tool({
  description: 'Look up the weather for a city.',
  inputSchema: z.object({ city: z.string() }),
});

function mockFetch(response: Response) {
  return vi.fn<typeof fetch>().mockResolvedValue(response);
}

function requestFrom(fetch: ReturnType<typeof mockFetch>) {
  expect(fetch).toHaveBeenCalledTimes(1);
  const [input, init] = fetch.mock.calls[0];
  if (typeof init?.body !== 'string')
    throw new Error('Expected a JSON request');
  return {
    url: String(input),
    headers: new Headers(init.headers),
    body: JSON.parse(init.body),
  };
}

function completion(
  message: object = { role: 'assistant', content: 'Hello!' },
  finishReason = 'stop',
) {
  return Response.json({
    id: 'chatcmpl-quickrouter-test',
    object: 'chat.completion',
    model,
    created: 1_800_000_000,
    choices: [{ index: 0, message, finish_reason: finishReason }],
    usage: { prompt_tokens: 3, completion_tokens: 1, total_tokens: 4 },
  });
}

function sse(chunks: ReadonlyArray<{ delta: object; finishReason?: string }>) {
  const events = chunks.map(({ delta, finishReason }) =>
    JSON.stringify({
      id: 'chatcmpl-quickrouter-stream',
      object: 'chat.completion.chunk',
      model,
      created: 1_800_000_000,
      choices: [{ index: 0, delta, finish_reason: finishReason ?? null }],
    }),
  );
  return new Response(
    [...events, '[DONE]'].map(event => `data: ${event}\n\n`).join(''),
    {
      headers: { 'content-type': 'text/event-stream' },
    },
  );
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('QuickRouter chat provider', () => {
  it('uses the default Chat Completions URL and lazily resolves the environment key', async () => {
    const fetch = mockFetch(completion());
    const provider = createQuickRouter({ fetch });
    vi.stubEnv('QUICKROUTER_API_KEY', 'quickrouter-environment-fixture');

    const result = await generateText({
      model: provider(model),
      prompt,
      maxOutputTokens: 32,
    });
    const request = requestFrom(fetch);

    expect(request.url).toBe(endpoint);
    expect(request.headers.get('authorization')).toBe(
      'Bearer quickrouter-environment-fixture',
    );
    expect(request.body).toMatchObject({
      model,
      messages: [{ role: 'user', content: prompt }],
      max_tokens: 32,
    });
    expect(result.text).toBe('Hello!');
    expect(result.usage.totalTokens).toBe(4);
  });

  it('honors an explicit key, URL, header, fetch and provider name', async () => {
    vi.stubEnv('QUICKROUTER_API_KEY', 'ignored-environment-fixture');
    const fetch = mockFetch(completion());
    const provider = createQuickRouter({
      apiKey: 'quickrouter-explicit-fixture',
      baseURL: 'https://gateway.example/v1/',
      headers: { 'X-Test-Route': 'sandbox' },
      fetch,
      name: 'custom-quickrouter',
    });
    const selected = provider.languageModel('vendor/private-alias');
    await generateText({ model: selected, prompt });
    const request = requestFrom(fetch);

    expect(selected.provider).toBe('custom-quickrouter.chat');
    expect(request.url).toBe('https://gateway.example/v1/chat/completions');
    expect(request.headers.get('authorization')).toBe(
      'Bearer quickrouter-explicit-fixture',
    );
    expect(request.headers.get('x-test-route')).toBe('sandbox');
    expect(request.body.model).toBe('vendor/private-alias');
  });

  it('reports a missing key before reaching fetch', async () => {
    vi.stubEnv('QUICKROUTER_API_KEY', undefined);
    const fetch = mockFetch(completion());
    await expect(
      generateText({
        model: createQuickRouter({ fetch }).chatModel(model),
        prompt,
        maxRetries: 0,
      }),
    ).rejects.toSatisfy(LoadAPIKeyError.isInstance);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('exposes a v4 provider and the 13 unique model hints', () => {
    expect(quickrouter.specificationVersion).toBe('v4');
    expect(quickrouter.chatModel(model)).toMatchObject({
      specificationVersion: 'v4',
      provider: 'quickrouter.chat',
      modelId: model,
    });
    expect(QUICKROUTER_MODELS).toHaveLength(13);
    expect(new Set(QUICKROUTER_MODELS).size).toBe(13);
    expect(() => quickrouter.embeddingModel('example')).toThrow(
      NoSuchModelError,
    );
    expect(() => quickrouter.imageModel('example')).toThrow(NoSuchModelError);
  });

  it('streams incremental text with streamText', async () => {
    const fetch = mockFetch(
      sse([
        { delta: { role: 'assistant', content: 'Hello' } },
        { delta: { content: '!' } },
        { delta: {}, finishReason: 'stop' },
      ]),
    );
    const result = streamText({
      model: createQuickRouter({ apiKey: 'fixture', fetch })(model),
      prompt,
    });
    const chunks = [];
    for await (const text of result.textStream) chunks.push(text);

    expect(chunks).toEqual(['Hello', '!']);
    expect(await result.finishReason).toBe('stop');
    expect(requestFrom(fetch).body).toMatchObject({ model, stream: true });
  });

  it('serializes a tool and returns its typed input from generateText', async () => {
    const fetch = mockFetch(
      completion(
        {
          role: 'assistant',
          content: null,
          tool_calls: [
            {
              id: 'call_weather',
              type: 'function',
              function: {
                name: 'weather',
                arguments: '{"city":"Oslo"}',
              },
            },
          ],
        },
        'tool_calls',
      ),
    );
    const result = await generateText({
      model: createQuickRouter({ apiKey: 'fixture', fetch })(model),
      prompt,
      tools: { weather },
      toolChoice: { type: 'tool', toolName: 'weather' },
    });

    expect(requestFrom(fetch).body).toMatchObject({
      tools: [
        {
          type: 'function',
          function: {
            name: 'weather',
            parameters: {
              type: 'object',
              properties: { city: { type: 'string' } },
              required: ['city'],
            },
          },
        },
      ],
      tool_choice: { type: 'function', function: { name: 'weather' } },
    });
    expect(result.toolCalls).toMatchObject([
      {
        toolCallId: 'call_weather',
        toolName: 'weather',
        input: { city: 'Oslo' },
      },
    ]);
  });

  it('assembles an SSE tool call from split JSON argument deltas', async () => {
    const fetch = mockFetch(
      sse([
        {
          delta: {
            role: 'assistant',
            tool_calls: [
              {
                index: 0,
                id: 'call_weather',
                type: 'function',
                function: { name: 'weather', arguments: '{"city":' },
              },
            ],
          },
        },
        {
          delta: {
            tool_calls: [{ index: 0, function: { arguments: '"Oslo"}' } }],
          },
        },
        { delta: {}, finishReason: 'tool_calls' },
      ]),
    );
    const result = streamText({
      model: createQuickRouter({ apiKey: 'fixture', fetch })(model),
      prompt,
      tools: { weather },
    });
    const deltas = [];
    for await (const part of result.fullStream) {
      if (part.type === 'tool-input-delta') deltas.push(part.delta);
    }

    expect(deltas.join('')).toBe('{"city":"Oslo"}');
    expect(deltas.length).toBeGreaterThan(1);
    expect(await result.finishReason).toBe('tool-calls');
    expect(await result.toolCalls).toMatchObject([
      {
        toolCallId: 'call_weather',
        toolName: 'weather',
        input: { city: 'Oslo' },
      },
    ]);
    expect(requestFrom(fetch).body).toMatchObject({
      stream: true,
      tools: [{ function: { name: 'weather' } }],
    });
  });

  it('passes a native JSON Schema and parses the structured result', async () => {
    const schema = z.object({ city: z.string(), temperature: z.number() });
    const fetch = mockFetch(
      completion({
        role: 'assistant',
        content: '{"city":"Oslo","temperature":8}',
      }),
    );
    const result = await generateText({
      model: createQuickRouter({ apiKey: 'fixture', fetch })('gemini-4-carbon'),
      prompt,
      output: Output.object({ schema, name: 'weather' }),
    });
    expect(requestFrom(fetch).body).toMatchObject({
      response_format: {
        type: 'json_schema',
        json_schema: {
          name: 'weather',
          schema: {
            type: 'object',
            properties: {
              city: { type: 'string' },
              temperature: { type: 'number' },
            },
            required: ['city', 'temperature'],
          },
        },
      },
    });
    expect(result.output).toEqual({ city: 'Oslo', temperature: 8 });
  });

  it('uses JSON object mode when native schema forwarding is disabled', async () => {
    const fetch = mockFetch(
      completion({ role: 'assistant', content: '{"city":"Oslo"}' }),
    );
    const provider = createQuickRouter({
      apiKey: 'fixture',
      fetch,
      supportsStructuredOutputs: false,
    });
    const result = await generateText({
      model: provider(model),
      prompt,
      output: Output.object({ schema: z.object({ city: z.string() }) }),
    });
    expect(requestFrom(fetch).body.response_format).toEqual({
      type: 'json_object',
    });
    expect(result.output).toEqual({ city: 'Oslo' });
  });

  it('maps an upstream 401 to a non-retryable AI SDK API error', async () => {
    const fetch = mockFetch(
      Response.json(
        {
          error: {
            message: 'Invalid QuickRouter credentials',
            type: 'invalid_request_error',
          },
        },
        { status: 401 },
      ),
    );

    await expect(
      generateText({
        model: createQuickRouter({ apiKey: 'invalid-fixture', fetch })(model),
        prompt,
        maxRetries: 0,
      }),
    ).rejects.toSatisfy(
      (error: unknown) =>
        APICallError.isInstance(error) &&
        error.statusCode === 401 &&
        !error.isRetryable &&
        error.message.includes('Invalid QuickRouter credentials'),
    );
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
