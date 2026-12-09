# AI configuration guide

All AI traffic goes through one OpenAI-compatible client
(`backend/src/ai/ai.service.ts`) configured by `backend/src/ai/ai-provider.ts`.
Switching provider is an environment change — no source edit, no rebuild of the
frontend, and the API key never reaches the browser.

## How it works

1. `env.ts` validates the AI variables at boot and refuses to start if the key,
   the model or (for `custom`) the base URL is missing.
2. `resolveAiConfig()` reads the key from `OPENROUTER_API_KEY` and the model
   chain from `OPENROUTER_MODEL` + `OPENROUTER_FALLBACK_MODELS`. These two names
   are the only source; no key or model id lives in the code.
3. `AiService` sends chat completions, streams tokens for chat/writer, and falls
   back to the next model on 402/404/408/429/5xx.
4. Every call is recorded for the admin usage analytics with provider-reported
   tokens, latency and success.

All features use this one client: document analysis, chat, search answers, the AI
Writer, the category suggester and the five agents.

## 1. OpenRouter (default)

```env
AI_PROVIDER=openrouter
OPENROUTER_API_KEY=sk-or-v1-...
OPENROUTER_MODEL=<model id from your OpenRouter account>
OPENROUTER_FALLBACK_MODELS=<model ids, comma separated>
```

Base URL defaults to `https://openrouter.ai/api/v1`. The app also sends
`HTTP-Referer: FRONTEND_URL` and `X-Title: APP_NAME` for OpenRouter attribution.

## 2. OpenAI

```env
AI_PROVIDER=openai
OPENROUTER_API_KEY=sk-proj-...
OPENROUTER_MODEL=gpt-4o-mini
OPENROUTER_FALLBACK_MODELS=gpt-4o
```

Base URL defaults to `https://api.openai.com/v1`.

## 3. Google Gemini

Gemini exposes an OpenAI-compatible chat endpoint, which is what the app uses:

```env
AI_PROVIDER=gemini
OPENROUTER_API_KEY=your-google-ai-studio-key
OPENROUTER_MODEL=gemini-2.5-flash
OPENROUTER_FALLBACK_MODELS=gemini-2.5-pro
```

Base URL defaults to
`https://generativelanguage.googleapis.com/v1beta/openai/`.

## 4. Any other OpenAI-compatible endpoint (`custom`)

```env
AI_PROVIDER=custom
AI_BASE_URL=https://api.groq.com/openai/v1
OPENROUTER_API_KEY=gsk_...
OPENROUTER_MODEL=llama-3.3-70b-versatile
```

Works with LiteLLM, vLLM, Ollama (`http://127.0.0.1:11434/v1`), Groq, Together,
DeepSeek, Azure OpenAI gateways, etc. Requirements:

- `POST {baseUrl}/chat/completions` must accept OpenAI's request body
  (`model`, `messages`, `temperature`, `max_tokens`, and `stream` + SSE deltas).
- The model must be able to return **JSON only** when asked — the analysis,
  extraction and agent pipelines parse the reply as JSON. If the model wraps
  JSON in prose, results degrade to the "invalid response" retry.
- Streaming must emit `choices[0].delta.content`. `stream_options.include_usage`
  is sent but optional; tokens are estimated when the provider omits usage.

## Changing models or keys later

1. Edit `OPENROUTER_MODEL` / `OPENROUTER_API_KEY` in the server environment.
2. Restart the backend (env is read at boot).
3. Check the boot log — it prints the resolved provider, base URL and model
   chain without the key.
4. Run one analysis and one agent request to confirm.

To rotate a key with zero downtime: deploy the new key to the new instance,
switch traffic, then remove the old key at the provider.

## Missing or invalid configuration

| Situation | Behaviour |
| --- | --- |
| No key and no model | Backend refuses to boot with a readable error listing `OPENROUTER_API_KEY` / `OPENROUTER_MODEL`. |
| `AI_PROVIDER=custom` without `AI_BASE_URL` | Boot fails with `AI_BASE_URL is required`. |
| Wrong key (401/402) | The API returns 502 "The AI provider rejected the request (check the API key or credits)." |
| Rate limited (429) | The next fallback model is tried; if none work the API returns 503 "The AI model is busy or rate limited." |
| Timeout / 5xx | Falls back, then 502 with a generic message; details stay in the server log. |

No stack trace, key or provider URL is ever returned to the browser.

## Cost and quotas

- AI costs are billed by the provider you configure; the platform itself adds no
  markup and uses no shared key.
- Guest AI Writer usage is capped by `GENERATE_GUEST_PER_BROWSER` and
  `GENERATE_GUEST_POOL`; signed-in users by `GENERATE_USER_LIMIT`.
- Analysis, chat, search and agent requests are rate limited (10/minute) per
  client and tracked in `AiUsage`, visible under Admin → AI usage.
- To hard-stop AI spend, keep `GENERATE_*` limits at `1` and enable the spend
  cap on the provider account. The app needs the key to boot.

## The five agents

`backend/src/agents/` implements the specialized agents and the orchestrator:

| Agent | Endpoint kind | Purpose |
| --- | --- | --- |
| Document analysis | `DOCUMENT_ANALYSIS` | Summaries, key points, Q&A over a document |
| Research | `RESEARCH` | Sourced findings separated from generated conclusions |
| Data extraction | `DATA_EXTRACTION` | JSON rows and tables, missing values marked |
| Document comparison | `DOCUMENT_COMPARISON` | Similarities, differences, changes (needs ≥ 2 documents) |
| Report generation | `REPORT_GENERATION` | Structured report + Markdown export |

`AgentOrchestrator` classifies the request, may pick several agents, runs them
in parallel and returns partial results with per-agent failures. Requests are
stored in `AgentRun` and visible at `GET /api/agents/runs`.

```
GET  /api/agents              # available agents
POST /api/agents/run          # { instruction, documentIds[], agents?, format? }
GET  /api/agents/runs         # history
GET  /api/agents/runs/:id
DELETE /api/agents/runs/:id
```

Every document id is checked against the caller's permissions before any text is
sent to the model.
