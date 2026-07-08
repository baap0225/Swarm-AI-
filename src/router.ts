import type { AgentConfig, OpenMultiAgent } from './multi-agent';

export interface RoutingResult {
  needsSearch: boolean;
  needsLargeContext: boolean;
  isStandardTask: boolean;
  isInformational: boolean;
  isBusinessGoal: boolean;
}

/**
 * Uses a fast LLM classification call to analyze the user goal and determine optimal routing.
 */
export async function determineModelRouting(
  orchestrator: OpenMultiAgent,
  goal: string,
): Promise<RoutingResult> {
  const systemPrompt = `You are a model routing classifier. Analyze the user's goal and output a JSON object indicating its requirements.

Rules:
1. "needsSearch": Set to true if the query requires live web search/grounding, such as:
   - Specific questions about model APIs, model comparisons, model features, or pricing.
   - Recent technology news, latest software releases, or current documentation of very recent versions.
   - Any question about dynamic, real-time, or current state information.
2. "isStandardTask": Set to true if the query is about standard coding tasks, syntax, helper functions, classic algorithms, established libraries/frameworks, or stable tech concepts.
3. "needsLargeContext": Set to true if the query requires inspecting workspace files, repository structure, or complex system architecture design.
4. "isInformational": Set to true if the query is a question, explanation, or request for information that does NOT require modifying/creating files in the workspace.
5. "isBusinessGoal": Set to true if the query is a business, startup launch, go-to-market (GTM) strategy, marketing, financials planning, pricing model, operations roadmap, or company creation task.

Return JSON format:
{
  "needsSearch": boolean,
  "needsLargeContext": boolean,
  "isStandardTask": boolean,
  "isInformational": boolean,
  "isBusinessGoal": boolean
}`;

  try {
    const result = await orchestrator.runAgent(
      {
        name: 'router',
        model: 'deepseek/deepseek-chat',
        provider: 'openai',
        baseURL: 'https://openrouter.ai/api/v1',
        apiKey: process.env.OPENROUTER_API_KEY!,
        systemPrompt,
        temperature: 0.1,
      },
      `Classify this goal: "${goal}"`
    );

    const jsonText = result.output.match(/\{[\s\S]*?\}/)?.[0] || '{}';
    const parsed = JSON.parse(jsonText);
    return {
      needsSearch: !!parsed.needsSearch,
      needsLargeContext: !!parsed.needsLargeContext,
      isStandardTask: !!parsed.isStandardTask,
      isInformational: !!parsed.isInformational,
      isBusinessGoal: !!parsed.isBusinessGoal,
    };
  } catch (error: any) {
    // Fallback if classification fails
    return { needsSearch: false, needsLargeContext: false, isStandardTask: false, isInformational: false, isBusinessGoal: false };
  }
}

/**
 * Dynamically updates agent models and enables OpenRouter plugins based on classification.
 */
export function applyModelRouting(
  routing: RoutingResult,
  architect: AgentConfig,
  developer: AgentConfig,
  reviewer: AgentConfig,
): void {
  // Clear any previous search plugin configuration
  if (architect.extraBody) delete (architect.extraBody as any)["openrouter:plugins"];
  if (developer.extraBody) delete (developer.extraBody as any)["openrouter:plugins"];
  if (reviewer.extraBody) delete (reviewer.extraBody as any)["openrouter:plugins"];

  if (routing.needsSearch) {
    console.log("⚡ Smart Routing: Targetting Google Gemini 2.5 Flash with Live Search Grounding...");
    
    // Modify models to use Gemini 2.5 Flash with online search grounding
    (architect as any).model = 'google/gemini-2.5-flash:online';
    (developer as any).model = 'google/gemini-2.5-flash:online';
    (reviewer as any).model = 'google/gemini-2.5-flash:online';
  } else if (routing.isStandardTask && !routing.needsLargeContext) {
    console.log("⚡ Smart Routing: Targetting DeepSeek-Chat (Blazing fast & cost-efficient)...");
    
    (architect as any).model = 'deepseek/deepseek-chat';
    (developer as any).model = 'deepseek/deepseek-chat';
    (reviewer as any).model = 'deepseek/deepseek-chat';
  } else {
    console.log("⚡ Smart Routing: Targetting Balanced Team (Gemini 2.5 Pro Architect + DeepSeek Coder/Reviewer)...");
    
    (architect as any).model = 'google/gemini-2.5-pro';
    (developer as any).model = 'deepseek/deepseek-chat';
    (reviewer as any).model = 'deepseek/deepseek-chat';
  }
}
