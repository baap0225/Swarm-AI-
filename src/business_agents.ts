import type { AgentConfig, ToolDefinition } from './multi-agent';
import { loadAgentPrompt } from './agents';
import { addLocalMemory } from './memory';
import { z } from 'zod';

const OPENROUTER_BASE_URL = 'https://openrouter.ai/api/v1';
const OPENROUTER_API_KEY = process.env.OPENROUTER_API_KEY!;
const GLM_MODEL = 'z-ai/glm-5.2';

/**
 * Creates a memory-saving tool scoped to a specific agent's name.
 */
function createSaveMemoryTool(agentName: string): ToolDefinition<{ text: string }> {
  return {
    name: 'save_memory',
    description: `Save a user preference, budget context, or key business decision into the persistent memory store for the ${agentName} agent.`,
    inputSchema: z.object({
      text: z.string().describe('The preference, budget detail, or decision to save, e.g. "User runway is ₹50L", "User prefers remote team".'),
    }),
    execute: async ({ text }) => {
      try {
        await addLocalMemory(text, agentName);
        return { data: `Successfully saved preference to memory store for ${agentName}: "${text}"` };
      } catch (error: any) {
        return { data: `Failed to save preference: ${error.message}`, isError: true };
      }
    },
  };
}

const fetchUrlTool: ToolDefinition<{ url: string }> = {
  name: 'fetch_url',
  description: 'Fetch the text content of any website URL to understand a business, product, pricing, or target customers.',
  inputSchema: z.object({
    url: z.string().describe('The absolute URL of the website to fetch, e.g. "https://autonomiqa.co"'),
  }),
  execute: async ({ url }) => {
    try {
      let targetUrl = url.trim();
      if (!targetUrl.startsWith('http://') && !targetUrl.startsWith('https://')) {
        targetUrl = 'https://' + targetUrl;
      }
      const response = await fetch(targetUrl, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
        }
      });
      if (!response.ok) {
        throw new Error(`Failed to fetch website (HTTP ${response.status})`);
      }
      const html = await response.text();
      const bodyMatch = html.match(/<body[^>]*>([\s\S]*)<\/body>/i);
      let content = bodyMatch ? bodyMatch[1] : html;
      content = content.replace(/<script[^>]*>([\s\S]*?)<\/script>/gi, '');
      content = content.replace(/<style[^>]*>([\s\S]*?)<\/style>/gi, '');
      content = content.replace(/<[^>]+>/g, ' ');
      content = content
        .replace(/&nbsp;/g, ' ')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"');
      content = content.replace(/\s+/g, ' ').trim();
      const truncated = content.substring(0, 6000);
      return { data: `Successfully fetched website text content:\n\n${truncated}` };
    } catch (error: any) {
      return { data: `Failed to fetch website: ${error.message}`, isError: true };
    }
  }
};

// ============================================================================
// C-SUITE AGENTS
// ============================================================================

export const ceo: AgentConfig = {
  name: 'ceo',
  model: GLM_MODEL,
  provider: 'openai',
  baseURL: OPENROUTER_BASE_URL,
  apiKey: OPENROUTER_API_KEY,
  systemPrompt: loadAgentPrompt(
    'ceo',
    'You are the Chief Executive Officer (CEO) of a business swarm. Read the user\'s goal and write a strategic brief saved as strategy.md. Define targets and budget envelopes for downstream agents.'
  ),
  tools: ['glob', 'file_write', 'file_read', 'file_edit'],
  customTools: [createSaveMemoryTool('ceo'), fetchUrlTool],
  temperature: 0.3,
};

export const cfo: AgentConfig = {
  name: 'cfo',
  model: GLM_MODEL,
  provider: 'openai',
  baseURL: OPENROUTER_BASE_URL,
  apiKey: OPENROUTER_API_KEY,
  systemPrompt: loadAgentPrompt(
    'cfo',
    'You are the Chief Financial Officer (CFO). Read strategy.md (and conflicts.md if revising) and produce a detailed financial plan in financials.md covering pricing in INR, budget, and unit economics.'
  ),
  tools: ['glob', 'file_write', 'file_read', 'file_edit'],
  customTools: [createSaveMemoryTool('cfo')],
  temperature: 0.1,
};

export const cmo: AgentConfig = {
  name: 'cmo',
  model: GLM_MODEL,
  provider: 'openai',
  baseURL: OPENROUTER_BASE_URL,
  apiKey: OPENROUTER_API_KEY,
  systemPrompt: loadAgentPrompt(
    'cmo',
    'You are the Chief Marketing Officer (CMO). Read strategy.md (and conflicts.md if revising) and produce a go-to-market plan in marketing.md covering GTM, channel strategy, and content calendar.'
  ),
  tools: ['glob', 'file_write', 'file_read', 'file_edit'],
  customTools: [createSaveMemoryTool('cmo'), fetchUrlTool],
  temperature: 0.4,
};

export const coo: AgentConfig = {
  name: 'coo',
  model: GLM_MODEL,
  provider: 'openai',
  baseURL: OPENROUTER_BASE_URL,
  apiKey: OPENROUTER_API_KEY,
  systemPrompt: loadAgentPrompt(
    'coo',
    'You are the Chief Operating Officer (COO). Read strategy.md, marketing.md, and financials.md (and conflicts.md if revising), and produce a 30-60-90 day operational roadmap in operations.md.'
  ),
  tools: ['glob', 'file_write', 'file_read', 'file_edit'],
  customTools: [createSaveMemoryTool('coo')],
  temperature: 0.2,
};

export const productReviewer: AgentConfig = {
  name: 'product_reviewer',
  model: GLM_MODEL,
  provider: 'openai',
  baseURL: OPENROUTER_BASE_URL,
  apiKey: OPENROUTER_API_KEY,
  systemPrompt: loadAgentPrompt(
    'product_reviewer',
    'You are the Product Reviewer. Review all plans (strategy.md, financials.md, marketing.md, operations.md, and sub-agent outputs) and write a blunt, harsh, evidence-based critique saved as product_review.md.'
  ),
  tools: ['glob', 'file_write', 'file_read', 'file_edit'],
  customTools: [createSaveMemoryTool('product_reviewer')],
  temperature: 0.2,
};

export const coordinator: AgentConfig = {
  name: 'coordinator',
  model: GLM_MODEL,
  provider: 'openai',
  baseURL: OPENROUTER_BASE_URL,
  apiKey: OPENROUTER_API_KEY,
  systemPrompt: loadAgentPrompt(
    'coordinator',
    'You are the Cross-Functional Coordinator. Read all initial executive drafts (financials.md, marketing.md, operations.md) and list contradictions and gaps in conflicts.md.'
  ),
  tools: ['glob', 'file_write', 'file_read', 'file_edit'],
  temperature: 0.2,
};

// ============================================================================
// SUB-AGENTS (TIER 3)
// ============================================================================

export const contentDesigner: AgentConfig = {
  name: 'content_designer',
  model: GLM_MODEL,
  provider: 'openai',
  baseURL: OPENROUTER_BASE_URL,
  apiKey: OPENROUTER_API_KEY,
  systemPrompt: loadAgentPrompt(
    'content_designer',
    'You are a Content Designer working under the CMO. Create visual design guidelines, brand palette, and post concepts in content_design.md.'
  ),
  tools: ['glob', 'file_write', 'file_read', 'file_edit'],
  temperature: 0.4,
};

export const contentWriter: AgentConfig = {
  name: 'content_writer',
  model: GLM_MODEL,
  provider: 'openai',
  baseURL: OPENROUTER_BASE_URL,
  apiKey: OPENROUTER_API_KEY,
  systemPrompt: loadAgentPrompt(
    'content_writer',
    'You are a Content Writer working under the CMO. Write production-ready copywriting assets, LinkedIn posts, WhatsApp broadcasts, and cold outreach emails in content_copy.md.'
  ),
  tools: ['glob', 'file_write', 'file_read', 'file_edit'],
  temperature: 0.3,
};

export const financialAnalyst: AgentConfig = {
  name: 'financial_analyst',
  model: GLM_MODEL,
  provider: 'openai',
  baseURL: OPENROUTER_BASE_URL,
  apiKey: OPENROUTER_API_KEY,
  systemPrompt: loadAgentPrompt(
    'financial_analyst',
    'You are a Financial Analyst working under the CFO. Build a detailed month-by-month financial model, cash flow scenarios, and break-even analysis in financial_model.md.'
  ),
  tools: ['glob', 'file_write', 'file_read', 'file_edit'],
  temperature: 0.1,
};

export const opsPlanner: AgentConfig = {
  name: 'ops_planner',
  model: GLM_MODEL,
  provider: 'openai',
  baseURL: OPENROUTER_BASE_URL,
  apiKey: OPENROUTER_API_KEY,
  systemPrompt: loadAgentPrompt(
    'ops_planner',
    'You are an Operations Planner working under the COO. Build a detailed day-by-day checklist for Weeks 1 and 2 in weekly_plan.md.'
  ),
  tools: ['glob', 'file_write', 'file_read', 'file_edit'],
  temperature: 0.2,
};
