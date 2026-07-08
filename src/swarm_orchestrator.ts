import type { AgentConfig, OpenMultiAgent } from './multi-agent';
import { executeSubAgentWithQualityGates } from './quality_gate';
import { existsSync, readFileSync } from 'node:fs';
import { addLocalMemory } from './memory';

export interface SwarmNode {
  id: string;
  name: string;
  agent: AgentConfig;
  task: string;
  dependsOn: string[];
  supervisor?: string;
  maxRevisions?: number;
  sharedDocs?: string[];
  outputFile?: string;
}

/**
 * Builds the array of execution nodes representing the Swarm C-Suite pipeline.
 */
export function buildVirtualCompanySwarm(
  userGoal: string,
  agents: {
    ceo: AgentConfig;
    cfo: AgentConfig;
    cmo: AgentConfig;
    coo: AgentConfig;
    productReviewer: AgentConfig;
    coordinator: AgentConfig;
    contentDesigner: AgentConfig;
    contentWriter: AgentConfig;
    financialAnalyst: AgentConfig;
    opsPlanner: AgentConfig;
  }
): SwarmNode[] {
  return [
    // --- Tier 1: Strategy ---
    {
      id: 'ceo',
      name: 'CEO Strategy',
      agent: agents.ceo,
      task: `Diagnose opportunity and formulate a 90-day bet for this goal: "${userGoal}". Write your plan directly to strategy.md.`,
      dependsOn: [],
      outputFile: 'strategy.md',
    },

    // --- Tier 2: Drafts ---
    {
      id: 'cfo_draft',
      name: 'CFO Draft financials',
      agent: agents.cfo,
      task: 'Read strategy.md and write financials.md with conservative unit economics, 6-month P&L, and pricing recommendations in INR.',
      dependsOn: ['ceo'],
      outputFile: 'financials.md',
    },
    {
      id: 'cmo_draft',
      name: 'CMO Draft marketing',
      agent: agents.cmo,
      task: 'Read strategy.md and write marketing.md with go-to-market plan, channel strategy, and 30-day content calendar outline.',
      dependsOn: ['ceo'],
      outputFile: 'marketing.md',
    },
    {
      id: 'coo_draft',
      name: 'COO Draft operations',
      agent: agents.coo,
      task: 'Read strategy.md and write operations.md with 30-60-90 day roadmaps, tool stacks in INR, and escalation criteria.',
      dependsOn: ['ceo'],
      outputFile: 'operations.md',
    },

    // --- Coordination Round ---
    {
      id: 'coordinator',
      name: 'Cross-Functional Coordinator',
      agent: agents.coordinator,
      task: 'Analyze the initial drafts of strategy.md, financials.md, marketing.md, and operations.md. Detect contradictions, budget mismatches, timeline conflicts, and resource overlaps. Write the findings report to conflicts.md.',
      dependsOn: ['cfo_draft', 'cmo_draft', 'coo_draft'],
      outputFile: 'conflicts.md',
    },

    // --- Tier 2: Revisions ---
    {
      id: 'cfo_revision',
      name: 'CFO Revise financials',
      agent: agents.cfo,
      task: 'Read strategy.md and the conflicts report in conflicts.md. Revise financials.md to resolve the identified budget, timeline, or resource clashes.',
      dependsOn: ['coordinator'],
      outputFile: 'financials.md',
    },
    {
      id: 'cmo_revision',
      name: 'CMO Revise marketing',
      agent: agents.cmo,
      task: 'Read strategy.md and the conflicts report in conflicts.md. Revise marketing.md to resolve the identified audience, budget, or timeline clashes.',
      dependsOn: ['coordinator'],
      outputFile: 'marketing.md',
    },
    {
      id: 'coo_revision',
      name: 'COO Revise operations',
      agent: agents.coo,
      task: 'Read strategy.md and the conflicts report in conflicts.md. Revise operations.md to resolve the identified timeline, team capacity, or tool budget clashes.',
      dependsOn: ['coordinator'],
      outputFile: 'operations.md',
    },

    // --- Tier 3: Sub-Agents (Supervised parallel runs with Quality Gates) ---
    {
      id: 'financial_analyst',
      name: 'Financial Analyst',
      agent: agents.financialAnalyst,
      task: 'Read strategy.md and financials.md, then build a granular month-by-month financial model, scenario analysis, and break-even calculations in financial_model.md.',
      dependsOn: ['cfo_revision'],
      supervisor: 'cfo',
      maxRevisions: 1,
      sharedDocs: ['strategy.md', 'financials.md'],
      outputFile: 'financial_model.md',
    },
    {
      id: 'content_designer',
      name: 'Content Designer',
      agent: agents.contentDesigner,
      task: 'Read strategy.md and marketing.md, then design visual brand assets, HSL palette tokens, and 5 post layout grids in content_design.md.',
      dependsOn: ['cmo_revision'],
      supervisor: 'cmo',
      maxRevisions: 2,
      sharedDocs: ['strategy.md', 'marketing.md'],
      outputFile: 'content_design.md',
    },
    {
      id: 'content_writer',
      name: 'Content Writer',
      agent: agents.contentWriter,
      task: 'Read strategy.md, marketing.md, and content_design.md, then write production-ready LinkedIn copy, WhatsApp broadcast variations, outreach emails, landing page components, and cold outreach scripts in content_copy.md.',
      dependsOn: ['cmo_revision', 'content_designer'],
      supervisor: 'cmo',
      maxRevisions: 2,
      sharedDocs: ['strategy.md', 'marketing.md', 'content_design.md'],
      outputFile: 'content_copy.md',
    },
    {
      id: 'ops_planner',
      name: 'Operations Planner',
      agent: agents.opsPlanner,
      task: 'Read strategy.md and operations.md, then compile week 1 and week 2 daily checklists, owners, and measurable Definitions of Done in weekly_plan.md.',
      dependsOn: ['coo_revision'],
      supervisor: 'coo',
      maxRevisions: 1,
      sharedDocs: ['strategy.md', 'operations.md'],
      outputFile: 'weekly_plan.md',
    },

    // --- Tier 4: Product Review Audit & Memory ---
    {
      id: 'product_reviewer',
      name: 'Product Reviewer',
      agent: agents.productReviewer,
      task: 'Perform a pre-mortem and audit of the entire company swarm plan. Read strategy.md, financials.md, marketing.md, operations.md, and all sub-agent deliverables (financial_model.md, content_design.md, content_copy.md, weekly_plan.md). Write your blunt YC-style critique to product_review.md.',
      dependsOn: ['financial_analyst', 'content_designer', 'content_writer', 'ops_planner'],
      outputFile: 'product_review.md',
    },
  ];
}

/**
 * Resolves dependencies and executes the Swarm nodes in topological parallel batches.
 */
export async function runParallelSwarm(
  orchestrator: OpenMultiAgent,
  nodes: SwarmNode[],
  supervisorMap: Record<string, AgentConfig>
): Promise<{ success: boolean; totalTokenUsage: { input_tokens: number; output_tokens: number } }> {
  const completedNodes = new Set<string>();
  const remainingNodes = [...nodes];
  
  let totalInputTokens = 0;
  let totalOutputTokens = 0;

  console.log(`🚀 [Swarm Orchestrator] Starting C-Suite Swarm Parallel Run (${nodes.length} nodes scheduled)...`);

  while (remainingNodes.length > 0) {
    // Find nodes that have all their dependencies completed
    const readyNodes = remainingNodes.filter(node =>
      node.dependsOn.every(depId => completedNodes.has(depId))
    );

    if (readyNodes.length === 0) {
      console.error(`❌ [Swarm Orchestrator] Deadlock detected! Circular dependencies or unresolved parents.`);
      break;
    }

    console.log(`\n⚡ [Batch Run] Executing batch: ${readyNodes.map(n => n.name).join(', ')}`);

    // Run ready nodes in parallel
    await Promise.all(
      readyNodes.map(async node => {
        try {
          if (node.supervisor) {
            const supervisorConfig = supervisorMap[node.supervisor];
            if (!supervisorConfig) {
              throw new Error(`Supervisor config not found for supervisor id: ${node.supervisor}`);
            }
            const gateResult = await executeSubAgentWithQualityGates(
              orchestrator,
              node.agent,
              supervisorConfig,
              node.id,
              node.task,
              node.maxRevisions ?? 1,
              node.outputFile ?? `${node.id}.md`
            );
            if (!gateResult.success) {
              console.warn(`⚠️ [Batch Run] Sub-agent ${node.name} completed with quality warnings.`);
            }
          } else {
            console.log(`👤 [Running Agent] ${node.name} executing...`);
            const result = await orchestrator.runAgent(node.agent, node.task);
            totalInputTokens += result.tokenUsage?.input_tokens ?? 0;
            totalOutputTokens += result.tokenUsage?.output_tokens ?? 0;
            console.log(`✅ [Agent Completed] ${node.name} finished execution.`);
          }
        } catch (error: any) {
          console.error(`❌ [Agent Error] Node ${node.name} failed: ${error.message}`);
        } finally {
          // Mark as completed to unblock downstream nodes, even on error to keep pipeline moving
          completedNodes.add(node.id);
        }
      })
    );

    // Remove completed nodes from the remaining list
    for (const readyNode of readyNodes) {
      const idx = remainingNodes.findIndex(n => n.id === readyNode.id);
      if (idx !== -1) {
        remainingNodes.splice(idx, 1);
      }
    }
  }

  // --- Post-run memory extraction from Product Reviewer ---
  if (completedNodes.has('product_reviewer') && existsSync('product_review.md')) {
    console.log('\n🧠 [Memory Extraction] Product Reviewer extracting key decisions to RAG vector store...');
    try {
      const productReview = readFileSync('product_review.md', 'utf8');
      const extractionAgent: AgentConfig = {
        name: 'product_reviewer_memory_extractor',
        model: 'deepseek/deepseek-chat',
        provider: 'openai',
        baseURL: 'https://openrouter.ai/api/v1',
        apiKey: process.env.OPENROUTER_API_KEY!,
        systemPrompt: 'You are a database extraction agent. Read the Product Review Memo and return a JSON list of key strategic decisions made, such as budget, pricing, target market, and channels.',
        temperature: 0.0,
      };

      const prompt = `Review this Product Review Memo and extract the key decisions.
      
=== product_review.md ===
${productReview}

Respond ONLY in this JSON format:
{
  "decisions": [
    "Decision 1 description",
    "Decision 2 description",
    ...
  ]
}`;

      const extractionResult = await orchestrator.runAgent(extractionAgent, prompt);
      const jsonMatch = extractionResult.output.match(/\{[\s\S]*?\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]);
        const decisions: string[] = parsed.decisions || [];
        for (const decision of decisions) {
          console.log(`   💾 Saving: "${decision}"`);
          await addLocalMemory(decision, 'product_reviewer');
        }
      }
    } catch (err: any) {
      console.warn(`Warning: Failed to extract decisions to memory: ${err.message}`);
    }
  }

  console.log(`\n🎉 [Swarm Orchestrator] Swarm execution complete.`);
  return {
    success: true,
    totalTokenUsage: {
      input_tokens: totalInputTokens,
      output_tokens: totalOutputTokens,
    },
  };
}
