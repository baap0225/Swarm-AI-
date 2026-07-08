/**
 * @fileoverview Shared OpenAI wire-format conversion helpers.
 *
 * Both the OpenAI and Copilot adapters use the OpenAI Chat Completions API
 * format. This module contains the common conversion logic so it isn't
 * duplicated across adapters.
 */
import type { ChatCompletion, ChatCompletionMessageParam, ChatCompletionTool } from 'openai/resources/chat/completions/index.js';
import type { LLMMessage, LLMResponse, LLMToolDef } from '../types.js';
/**
 * Convert a framework {@link LLMToolDef} to an OpenAI {@link ChatCompletionTool}.
 */
export declare function toOpenAITool(tool: LLMToolDef): ChatCompletionTool;
export declare function getOpenAIReasoningText(source: unknown): string;
/**
 * Convert framework {@link LLMMessage}s into OpenAI
 * {@link ChatCompletionMessageParam} entries.
 *
 * `tool_result` blocks are expanded into top-level `tool`-role messages
 * because OpenAI uses a dedicated role for tool results rather than embedding
 * them inside user-content arrays.
 *
 * For mixed user messages (tool_result + text/image), the tool messages are
 * emitted FIRST so they sit immediately after the assistant's `tool_calls`.
 * The OpenAI Chat Completions API requires every assistant `tool_calls` block
 * to be answered by tool-role messages before any subsequent user-role
 * message; inserting a user message between them produces a 400 error
 * ("messages with role 'tool' must be a response to a preceding message
 * with 'tool_calls'"). This path is exercised in practice by the agent
 * runner's loop-detection warning injection (see {@link AgentRunner}, which
 * appends a text warning to a tool_result message when a loop is detected).
 */
export declare function toOpenAIMessages(messages: LLMMessage[]): ChatCompletionMessageParam[];
/**
 * Convert an OpenAI {@link ChatCompletion} into a framework {@link LLMResponse}.
 *
 * Takes only the first choice (index 0), consistent with how the framework
 * is designed for single-output agents.
 *
 * @param completion      - The raw OpenAI completion.
 * @param knownToolNames  - Optional whitelist of tool names. When the model
 *                          returns no `tool_calls` but the text contains JSON
 *                          that looks like a tool call, the fallback extractor
 *                          uses this list to validate matches. Pass the names
 *                          of tools sent in the request for best results.
 */
export declare function fromOpenAICompletion(completion: ChatCompletion, knownToolNames?: string[]): LLMResponse;
/**
 * Normalize an OpenAI `finish_reason` string to the framework's canonical
 * stop-reason vocabulary.
 *
 * Mapping:
 * - `'stop'`           → `'end_turn'`
 * - `'tool_calls'`     → `'tool_use'`
 * - `'length'`         → `'max_tokens'`
 * - `'content_filter'` → `'content_filter'`
 * - anything else      → passed through unchanged
 */
export declare function normalizeFinishReason(reason: string): string;
/**
 * Prepend a system message when `systemPrompt` is provided, then append the
 * converted conversation messages.
 */
export declare function buildOpenAIMessageList(messages: LLMMessage[], systemPrompt: string | undefined): ChatCompletionMessageParam[];
//# sourceMappingURL=openai-common.d.ts.map