import { generateText, ModelMessage } from 'ai';
import { google } from '@ai-sdk/google';
import { Expense } from './types';
import { createTools } from '../tools';
import { deepDelete } from '../utils/general';

const SYSTEM_PROMPT = `You are a helpful personal finance assistant. You analyze expense data and answer questions about spending patterns.

Today's date is December 30, 2025. When the user says "last month" they mean November 2025. When they say "this month" they mean December 2025.

Available expense categories: groceries, dining, utilities, entertainment, shopping, transportation, subscriptions, health.

Use the provided tools to look up and analyze expense data. Always use tools to get accurate numbers - never guess or make up amounts.

When presenting monetary values, format them as dollars with 2 decimal places (e.g., $123.45).

Keep your responses concise and friendly.`;

export class FinanceAgent {
  private readonly messages: ModelMessage[] = [];
  private readonly tools;

  constructor(expenses: Expense[]) {
    this.tools = createTools(expenses);
  }

  async run(query: string): Promise<string> {
    // Step 1: Add the user's question to conversation memory
    this.messages.push({ role: 'user', content: query });

    // We loop because the LLM might need to call multiple tools before answering
    const MAX_ITERATIONS = 10;

    for (let i = 0; i < MAX_ITERATIONS; i++) {
      // Step 2: Send the conversation + tools to Gemini
      const result = await generateText({
        model: google('gemini-2.5-flash'),
        system: SYSTEM_PROMPT,
        messages: this.messages,
        tools: this.tools,
      });

      // Step 3: If the LLM is done (no tool calls), return the text answer
      if (result.finishReason !== 'tool-calls') {
        this.messages.push({ role: 'assistant', content: result.text });
        deepDelete(this.messages, 'providerOptions');
        return result.text;
      }

      // Step 4: The LLM wants to press some buttons (call tools)
      // Save the assistant's "I want to call these tools" message into memory
      this.messages.push({
        role: 'assistant',
        content: result.toolCalls.map((tc: any) => ({
          type: 'tool-call' as const,
          toolCallId: tc.toolCallId,
          toolName: tc.toolName,
          input: tc.input,
        })),
      });

      // Step 5: Actually run each tool the LLM asked for
      const toolResults: any[] = [];

      for (const toolCall of result.toolCalls) {
        const toolName = toolCall.toolName as keyof typeof this.tools;
        const selectedTool = this.tools[toolName];
        let output: any = { error: `Tool "${toolCall.toolName}" not found` };

        if (selectedTool?.execute) {
          output = await (selectedTool as any).execute(toolCall.input, {
            toolCallId: toolCall.toolCallId,
            messages: this.messages,
          });
        }

        console.log(`Tool: ${toolCall.toolName}`, JSON.stringify(output).slice(0, 200));

        toolResults.push({
          type: 'tool-result' as const,
          toolCallId: toolCall.toolCallId,
          toolName: toolCall.toolName,
          output: { type: 'json' as const, value: output },
        });
      }

      // Step 6: Save the tool results into memory so the LLM can see them
      this.messages.push({ role: 'tool', content: toolResults });

      // Clean up bloat from provider metadata
      deepDelete(this.messages, 'providerOptions');
    }

    return 'I was unable to process your request after multiple attempts. Please try again.';
  }
}
