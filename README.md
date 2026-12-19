# QuickRouter provider for the Vercel AI SDK

`quickrouter-ai-sdk-provider` connects AI SDK 7 language models to the [QuickRouter](https://quickrouter.ai) OpenAI-compatible Chat Completions endpoint. It requires Node.js 22.13 or later and includes ESM, CommonJS, and TypeScript declarations.

**Resources:** [QuickRouter API Gateway](https://quickrouter.ai) · [Live Model Catalog & Pricing](https://quickrouter.ai/models) · [QuickRouter Switch One-Click Setup (19 Clients)](https://doc.quickrouter.ai/docs/tutorial-quickstart-tool.html) · [Antigravity & Client Setup Docs](https://doc.quickrouter.ai/docs/tutorial-antigravity.html)

## Install

```sh
npm install quickrouter-ai-sdk-provider 'ai@^7.0.188' zod
```

Create a key in the [QuickRouter console](https://api.quickrouter.ai/console/token) and set `QUICKROUTER_API_KEY` in your server environment. The default provider reads the key when it sends a request. Keep the key on the server.

## Generate text

```ts
import { generateText } from 'ai';
import { quickrouter } from 'quickrouter-ai-sdk-provider';

const { text } = await generateText({
  model: quickrouter('claude-sonnet-5-5'),
  prompt: 'Describe what a reverse proxy does in one sentence.',
  maxOutputTokens: 64,
});

console.log(text);
```

## Stream text

```ts
import { streamText } from 'ai';
import { quickrouter } from 'quickrouter-ai-sdk-provider';

const result = streamText({
  model: quickrouter('deepseek-v4.1-flash'),
  prompt: 'List two ways to diagnose an HTTP timeout.',
  maxOutputTokens: 100,
});

for await (const chunk of result.textStream) {
  process.stdout.write(chunk);
}
```

## Configuration

Use `createQuickRouter` to override the default instance.

| Option | Behavior |
| --- | --- |
| `apiKey` | Overrides `QUICKROUTER_API_KEY`. |
| `baseURL` | Defaults to `https://api.quickrouter.ai/v1`. Include the API version in custom URLs. |
| `headers` | Adds request headers. |
| `fetch` | Supplies a fetch implementation for transport or mocking. |
| `name` | Changes the provider name used in AI SDK metadata. Defaults to `quickrouter`. |
| `supportsStructuredOutputs` | Defaults to `true` and forwards JSON Schema. Set it to `false` for a route that accepts JSON object mode but requires a schema-free request. |

`quickrouter(id)`, `quickrouter.chatModel(id)`, and `quickrouter.languageModel(id)` return the same type of chat model. Tool calling, including streaming tool calls, and structured output depend on the selected Chat Completions route. Use `generateText` with `Output.object({ schema })` to request structured output on a route that accepts it.

## Model IDs

| Family | Example IDs |
| --- | --- |
| GPT | `gpt-6.2-astra`, `gpt-6.2-sol`, `gpt-6.1-terra` |
| Claude | `claude-opus-5-5`, `claude-fable-5-2`, `claude-sonnet-5-5`, `claude-haiku-5-5` |
| Gemini | `gemini-4-carbon`, `gemini-4-hydrogen`, `gemini-4-neon` |
| DeepSeek | `deepseek-v4.1-flash`, `deepseek-v4-pro` |
| Grok | `grok-4.7` |

`QUICKROUTER_MODELS` exports these IDs for autocomplete and configuration. You can also pass another model ID enabled for your key. Check [QuickRouter pricing](https://quickrouter.ai/pricing) for current availability, API protocols, and rates.
