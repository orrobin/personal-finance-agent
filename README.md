# Personal Finance Agent

A conversational AI agent that analyzes personal expense data through natural dialogue. It keeps the conversation in memory, so follow up questions work without repeating context:

```
You:   How much did I spend on groceries last month?
Agent: You spent $253.19 on groceries in September 2024.
You:   What about the month before?
Agent: In August, you spent $198.45 on groceries.
You:   Exclude outliers from both.
Agent: With outliers excluded: September was $241.30, August was $187.20.
```

## How it works

- **Stateful agent loop.** The agent (`server/agent/index.ts`) keeps the full message history, lets the model decide when to call tools, feeds tool results back, and loops until it has a final answer (capped at 10 iterations).
- **Typed tools.** Every tool has a Zod schema, so the model's arguments are validated before anything runs:

| Tool | Answers questions like |
|------|------------------------|
| `filter_expenses` | "Show me all my expenses from September", "Expenses over $200" |
| `calculate_statistics` | Sum, mean, median, min, max or count for any filter |
| `compare_periods` | "Groceries in September vs October" |
| `get_spending_by_category` | "Spending by category last month" |

- **Outlier handling.** Any tool can exclude statistical anomalies on request, using a standard deviation based detector.
- **Deterministic math.** All numbers are computed in code by the tools, never estimated by the model, so answers stay accurate.

## Stack

TypeScript, Node.js, Express, Vercel AI SDK, Gemini 2.5 Flash, Zod, React, Vite, Mantine

## Running locally

```bash
npm i
cd server && npm i && cd ..
```

Create `server/.env` with a Gemini API key ([get one here](https://aistudio.google.com/app/apikey)):

```
GOOGLE_GENERATIVE_AI_API_KEY=your_key_here
```

```bash
npm run dev
```

Open http://localhost:5173. Frontend and backend run together with hot reload.

## Project layout

| Path | Purpose |
|------|---------|
| `server/agent/` | Agent loop and conversation memory |
| `server/tools/` | Tool definitions and Zod schemas |
| `server/utils/` | Date, math, array and anomaly detection helpers |
| `server/expenses_data/` | Sample expense data (CSV) |
| `public/` | React chat UI with guided example questions |
