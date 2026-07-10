import type { AgentConfig, OpenMultiAgent } from './multi-agent';
import { executeSubAgentWithQualityGates } from './quality_gate';
import { existsSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { addLocalMemory, getLocalMemoryContext } from './memory';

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
    {
      id: 'ceo_reflection',
      name: 'CEO Self-Reflection',
      agent: agents.ceo,
      task: 'Read strategy.md. Query mem0 for past similar strategies and their outcomes. Evaluate the drafted strategy against these historical insights, and rewrite strategy.md if necessary to avoid past mistakes.',
      dependsOn: ['ceo'],
      outputFile: 'strategy.md',
    },

    // --- Tier 2: Drafts ---
    {
      id: 'cfo_draft',
      name: 'CFO Draft financials',
      agent: agents.cfo,
      task: 'Read strategy.md and write financials.md with conservative unit economics, 6-month P&L, and pricing recommendations in INR.',
      dependsOn: ['ceo_reflection'],
      outputFile: 'financials.md',
    },
    {
      id: 'cmo_draft',
      name: 'CMO Draft marketing',
      agent: agents.cmo,
      task: 'Read strategy.md and write marketing.md with go-to-market plan, channel strategy, and 30-day content calendar outline.',
      dependsOn: ['ceo_reflection'],
      outputFile: 'marketing.md',
    },
    {
      id: 'coo_draft',
      name: 'COO Draft operations',
      agent: agents.coo,
      task: 'Read strategy.md and write operations.md with 30-60-90 day roadmaps, tool stacks in INR, and escalation criteria.',
      dependsOn: ['ceo_reflection'],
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
      task: 'Read strategy.md and the conflicts report in conflicts.md. Revise financials.md to resolve the identified budget, timeline, or resource clashes. ALSO, dynamically define a custom worker agent by writing a JSON configuration to cfo_worker_config.json containing the worker\'s role, systemPrompt, and expected outputFile.',
      dependsOn: ['coordinator'],
      outputFile: 'financials.md',
    },
    {
      id: 'cmo_revision',
      name: 'CMO Revise marketing',
      agent: agents.cmo,
      task: 'Read strategy.md and the conflicts report in conflicts.md. Revise marketing.md to resolve the identified audience, budget, or timeline clashes. ALSO, dynamically define custom worker agent(s) by writing a JSON configuration to cmo_worker_config.json containing the worker\'s role, systemPrompt, and expected outputFile (as a single object or array of objects).',
      dependsOn: ['coordinator'],
      outputFile: 'marketing.md',
    },
    {
      id: 'coo_revision',
      name: 'COO Revise operations',
      agent: agents.coo,
      task: 'Read strategy.md and the conflicts report in conflicts.md. Revise operations.md to resolve the identified timeline, team capacity, or tool budget clashes. ALSO, dynamically define a custom worker agent by writing a JSON configuration to coo_worker_config.json containing the worker\'s role, systemPrompt, and expected outputFile.',
      dependsOn: ['coordinator'],
      outputFile: 'operations.md',
    },

    // --- Tier 4: Product Review Audit & Memory ---
    {
      id: 'product_reviewer',
      name: 'Product Reviewer',
      agent: agents.productReviewer,
      task: 'Perform a pre-mortem and audit of the entire company swarm plan. Read strategy.md, financials.md, marketing.md, operations.md, and all dynamically generated sub-agent deliverables. Write your blunt YC-style critique to product_review.md.',
      dependsOn: ['cfo_revision', 'cmo_revision', 'coo_revision'],
      outputFile: 'product_review.md',
    },
  ];
}

const GLM_MODEL = 'z-ai/glm-5.2';
const OPENROUTER_BASE_URL = 'https://openrouter.ai/api/v1';
const OPENROUTER_API_KEY = process.env.OPENROUTER_API_KEY || '';

/**
 * Resiliently parses dynamic worker JSON configurations from the executive output files.
 */
function parseWorkerConfig(filePath: string): any[] {
  if (!existsSync(filePath)) {
    return [];
  }
  try {
    const rawContent = readFileSync(filePath, 'utf8').trim();
    // Resilient to markdown code block wrappers
    const jsonString = rawContent.replace(/^```json\s*/i, '').replace(/```$/, '').trim();
    const parsed = JSON.parse(jsonString);
    if (Array.isArray(parsed)) {
      return parsed;
    }
    return [parsed];
  } catch (err) {
    console.warn(`⚠️ [Parser Warning] Failed to parse dynamic worker config from ${filePath}:`, err);
    return [];
  }
}

/**
 * Default fallback configurations for worker agents when dynamic configurations fail.
 */
const DEFAULT_WORKER_CONFIGS: Record<string, any[]> = {
  cfo: [
    {
      role: 'Financial Analyst',
      systemPrompt: 'You are a Financial Analyst working under the CFO. Build a detailed month-by-month financial model, cash flow scenarios, and break-even analysis in financial_model.md.',
      outputFile: 'financial_model.md'
    }
  ],
  cmo: [
    {
      role: 'Content Designer',
      systemPrompt: 'You are a Content Designer working under the CMO. Create visual design guidelines, brand palette, and post concepts in content_design.md.',
      outputFile: 'content_design.md'
    },
    {
      role: 'Content Writer',
      systemPrompt: 'You are a Content Writer working under the CMO. Write production-ready copywriting assets, LinkedIn posts, WhatsApp broadcasts, and cold outreach emails in content_copy.md.',
      outputFile: 'content_copy.md'
    }
  ],
  coo: [
    {
      role: 'Operations Planner',
      systemPrompt: 'You are an Operations Planner working under the COO. Build a detailed day-by-day checklist for Weeks 1 and 2 in weekly_plan.md.',
      outputFile: 'weekly_plan.md'
    }
  ]
};

/**
 * Helper to check if a specific phase has completed for the given goal in mem0.
 */
async function checkPhaseCompleted(goal: string, phase: string): Promise<boolean> {
  if (process.env.ENABLE_LOCAL_MEMORY !== 'true') {
    return false;
  }
  const query = `[Phase Sync] goal: "${goal}" | phase: "${phase}"`;
  const context = await getLocalMemoryContext(query, 'system_sync');
  return context.includes(`phase: "${phase}"`);
}

/**
 * Performs incremental sync of key decisions from files to mem0, and records the phase tag.
 */
async function performIncrementalSync(
  orchestrator: OpenMultiAgent,
  goal: string,
  phase: string,
  filesToSync: string[]
): Promise<void> {
  console.log(`\n🧠 [Incremental Sync] Syncing phase "${phase}" to RAG vector store...`);

  // 1. Write the phase tag memory to mem0 so we can check/resume later
  await addLocalMemory(`[Phase Sync] goal: "${goal}" | phase: "${phase}"`, 'system_sync');

  // 2. Perform decision/knowledge extraction from the files of this phase
  const contentToSync: string[] = [];
  for (const file of filesToSync) {
    if (existsSync(file)) {
      try {
        const content = readFileSync(file, 'utf8');
        contentToSync.push(`=== ${file} ===\n${content}`);
      } catch (err: any) {
        console.warn(`Warning: Failed to read ${file} for sync: ${err.message}`);
      }
    }
  }

  if (contentToSync.length === 0) {
    console.log(`ℹ️ No files found to sync for phase "${phase}".`);
    return;
  }

  try {
    const extractionAgent: AgentConfig = {
      name: 'phase_memory_extractor',
      model: 'deepseek/deepseek-chat',
      provider: 'openai',
      baseURL: 'https://openrouter.ai/api/v1',
      apiKey: process.env.OPENROUTER_API_KEY!,
      systemPrompt: 'You are a database extraction agent. Read the provided workspace documents and return a JSON list of key strategic decisions made, such as budget, pricing, target market, channels, operational steps, or timelines.',
      temperature: 0.0,
      maxTokens: 2000,
    };

    const prompt = `Review these documents from the "${phase}" phase and extract the key decisions.
      
${contentToSync.join('\n\n')}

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
        console.log(`   💾 Saving decision: "${decision}"`);
        await addLocalMemory(decision, `phase_sync_${phase}`);
      }
    }
  } catch (err: any) {
    console.warn(`Warning: Failed to extract decisions for phase "${phase}": ${err.message}`);
  }
}

/**
 * Spawns dynamic workers based on config file or fallback defaults.
 */
function spawnDynamicWorkersForRevision(
  supervisorId: string,
  remainingNodes: SwarmNode[],
  supervisorMap: Record<string, AgentConfig>
): void {
  const configPath = `${supervisorId}_worker_config.json`;

  let workerConfigs = parseWorkerConfig(configPath);
  if (workerConfigs.length === 0) {
    console.log(`ℹ️ [Swarm Orchestrator] No valid custom worker configuration found at ${configPath}. Falling back to default worker configuration.`);
    workerConfigs = DEFAULT_WORKER_CONFIGS[supervisorId] || [];
  } else {
    console.log(`🎯 [Swarm Orchestrator] Found dynamic worker configuration for ${supervisorId.toUpperCase()}:`, JSON.stringify(workerConfigs, null, 2));
  }

  const supervisorConfig = supervisorMap[supervisorId];

  // Spawn all configured dynamic workers
  workerConfigs.forEach((config, idx) => {
    const role = config.role || `${supervisorId.toUpperCase()} Worker`;
    const workerId = `dynamic_${supervisorId}_worker_${idx}`;

    const workerAgent: AgentConfig = {
      name: role.toLowerCase().replace(/\s+/g, '_'),
      model: supervisorConfig?.model || GLM_MODEL,
      provider: supervisorConfig?.provider || 'openai',
      baseURL: supervisorConfig?.baseURL || OPENROUTER_BASE_URL,
      apiKey: supervisorConfig?.apiKey || OPENROUTER_API_KEY,
      systemPrompt: config.systemPrompt,
      tools: ['glob', 'file_write', 'file_read', 'file_edit'],
      temperature: 0.2,
      maxTokens: 2000,
    };

    const supervisorPlanFile = supervisorId === 'cfo' ? 'financials.md' : supervisorId === 'cmo' ? 'marketing.md' : 'operations.md';

    const workerNode: SwarmNode = {
      id: workerId,
      name: role,
      agent: workerAgent,
      task: config.task || `Read strategy.md and ${supervisorPlanFile}, then execute your role to produce the expected output file: ${config.outputFile}`,
      dependsOn: [`${supervisorId}_revision`],
      supervisor: supervisorId,
      maxRevisions: 2,
      sharedDocs: ['strategy.md', supervisorPlanFile],
      outputFile: config.outputFile
    };

    // Add to remainingNodes if not already there
    if (!remainingNodes.some(n => n.id === workerId)) {
      remainingNodes.push(workerNode);
      console.log(`➕ [Swarm Orchestrator] Spawned dynamic worker "${role}" (ID: ${workerId}) depending on ${supervisorId}_revision`);
    }

    // Update product_reviewer dependencies to wait on this dynamic worker
    const reviewerNode = remainingNodes.find(n => n.id === 'product_reviewer');
    if (reviewerNode) {
      if (!reviewerNode.dependsOn.includes(workerId)) {
        reviewerNode.dependsOn.push(workerId);
      }
    }
  });
}

/**
 * Runs a mediated debate between executives when conflicts are detected.
 */
async function runMediatedDebates(
  orchestrator: OpenMultiAgent,
  coordinatorNode: SwarmNode,
  remainingNodes: SwarmNode[],
  supervisorMap: Record<string, AgentConfig>,
  totalTokens: { input: number; output: number }
): Promise<void> {
  if (!existsSync('conflicts.md')) {
    return;
  }
  const conflictsContent = readFileSync('conflicts.md', 'utf8');
  if (!conflictsContent.trim()) {
    return;
  }

  console.log(`🎙️ [Swarm Orchestrator] Analyzing conflicts.md for executive disputes...`);

  const detectorAgent: AgentConfig = {
    name: 'conflict_detector',
    model: GLM_MODEL,
    provider: 'openai',
    baseURL: OPENROUTER_BASE_URL,
    apiKey: OPENROUTER_API_KEY,
    systemPrompt: 'You are a conflict detection analyst. Your job is to analyze the conflicts.md report and find clashes or coordination issues that involve exactly two C-Suite executives: CFO, CMO, and COO.',
    temperature: 0.1,
    maxTokens: 2000,
  };

  const detectPrompt = `Analyze the following conflicts report and extract conflicts/disagreements/coordination gaps that specifically involve exactly two of the following C-Suite executives: CFO, CMO, COO.
For example, if CFO's financial constraints conflict with CMO's marketing plans, or CMO's target timeline conflicts with COO's operational readiness.

=== conflicts.md ===
${conflictsContent}

For each specific conflict involving exactly two of these executives, identify the two executives and a description of the clash.
Respond ONLY with a JSON array in the following format (no markdown code blocks, no other text):
[
  {
    "executiveA": "CFO",
    "executiveB": "CMO",
    "description": "CFO set a marketing budget of 5L, but CMO planned for 10L"
  }
]
If there are no conflicts involving exactly two executives, respond with: []`;

  try {
    const detectResult = await orchestrator.runAgent(detectorAgent, detectPrompt);
    totalTokens.input += detectResult.tokenUsage?.input_tokens ?? 0;
    totalTokens.output += detectResult.tokenUsage?.output_tokens ?? 0;

    let conflicts: Array<{ executiveA: string; executiveB: string; description: string }> = [];
    const rawOutput = detectResult.output.trim();
    const jsonMatch = rawOutput.match(/\[[\s\S]*\]/);
    if (jsonMatch) {
      conflicts = JSON.parse(jsonMatch[0]);
    } else {
      conflicts = JSON.parse(rawOutput);
    }

    if (conflicts.length === 0) {
      console.log(`ℹ️ [Swarm Orchestrator] No executive-to-executive conflicts detected for debate.`);
      return;
    }

    console.log(`🎙️ [Swarm Orchestrator] Found ${conflicts.length} conflict(s) requiring mediated debate.`);

    const executiveCompromises: Record<string, string[]> = {
      CFO: [],
      CMO: [],
      COO: [],
    };

    for (const conflict of conflicts) {
      const execA = conflict.executiveA.toUpperCase();
      const execB = conflict.executiveB.toUpperCase();

      if (
        (execA === 'CFO' || execA === 'CMO' || execA === 'COO') &&
        (execB === 'CFO' || execB === 'CMO' || execB === 'COO') &&
        execA !== execB
      ) {
        console.log(`🎙️ [Mediated Debate] Debate started: ${execA} vs ${execB} on "${conflict.description}"`);

        const execAAgent = supervisorMap[execA.toLowerCase()];
        const execBAgent = supervisorMap[execB.toLowerCase()];
        const coordinatorAgent = coordinatorNode.agent;

        if (execAAgent && execBAgent && coordinatorAgent) {
          let debateTranscript = `=== DEBATE TRANSCRIPT ===\nConflict: ${conflict.description}\n\n`;

          // Turn 1: Coordinator introduction
          const coordPrompt1 = `You are mediating a debate between the ${execA} and the ${execB} regarding this conflict:
"${conflict.description}"

Please start the debate by stating the conflict clearly and prompting both executives to propose a compromise. Keep it brief.`;
          const resCoord1 = await orchestrator.runAgent(coordinatorAgent, coordPrompt1);
          totalTokens.input += resCoord1.tokenUsage?.input_tokens ?? 0;
          totalTokens.output += resCoord1.tokenUsage?.output_tokens ?? 0;
          debateTranscript += `Coordinator: ${resCoord1.output}\n\n`;
          console.log(`   [Coordinator]: ${resCoord1.output.substring(0, 100)}...`);

          // Turn 2: Executive A proposal
          const execAPrompt1 = `You are the ${execA}. You are in a group debate with the Coordinator and the ${execB}.
Here is the debate transcript so far:
${debateTranscript}

Please state your perspective, defend your draft plan, and propose a specific compromise to resolve this conflict.`;
          const resA1 = await orchestrator.runAgent(execAAgent, execAPrompt1);
          totalTokens.input += resA1.tokenUsage?.input_tokens ?? 0;
          totalTokens.output += resA1.tokenUsage?.output_tokens ?? 0;
          debateTranscript += `${execA}: ${resA1.output}\n\n`;
          console.log(`   [${execA}]: ${resA1.output.substring(0, 100)}...`);

          // Turn 3: Executive B proposal
          const resBPrompt1 = `You are the ${execB}. You are in a group debate with the Coordinator and the ${execA}.
Here is the debate transcript so far:
${debateTranscript}

Please respond to the ${execA}'s proposal, defend your draft plan, and propose your own compromise/adjustment.`;
          const resB1 = await orchestrator.runAgent(execBAgent, resBPrompt1);
          totalTokens.input += resB1.tokenUsage?.input_tokens ?? 0;
          totalTokens.output += resB1.tokenUsage?.output_tokens ?? 0;
          debateTranscript += `${execB}: ${resB1.output}\n\n`;
          console.log(`   [${execB}]: ${resB1.output.substring(0, 100)}...`);

          // Turn 4: Coordinator prompt for alignment
          const coordPrompt2 = `You are mediating a debate between the ${execA} and the ${execB}.
Here is the debate transcript so far:
${debateTranscript}

Please synthesize the two proposals, highlight areas of agreement, and ask both executives to agree on a final compromise.`;
          const resCoord2 = await orchestrator.runAgent(coordinatorAgent, coordPrompt2);
          totalTokens.input += resCoord2.tokenUsage?.input_tokens ?? 0;
          totalTokens.output += resCoord2.tokenUsage?.output_tokens ?? 0;
          debateTranscript += `Coordinator: ${resCoord2.output}\n\n`;
          console.log(`   [Coordinator]: ${resCoord2.output.substring(0, 100)}...`);

          // Turn 5: Executive A final agreement
          const execAPrompt2 = `You are the ${execA}.
Here is the debate transcript so far:
${debateTranscript}

Please respond to the Coordinator's synthesized proposal and provide your final confirmation or final adjustment to the compromise.`;
          const resA2 = await orchestrator.runAgent(execAAgent, execAPrompt2);
          totalTokens.input += resA2.tokenUsage?.input_tokens ?? 0;
          totalTokens.output += resA2.tokenUsage?.output_tokens ?? 0;
          debateTranscript += `${execA}: ${resA2.output}\n\n`;
          console.log(`   [${execA}]: ${resA2.output.substring(0, 100)}...`);

          // Turn 6: Executive B final agreement
          const execBPrompt2 = `You are the ${execB}.
Here is the debate transcript so far:
${debateTranscript}

Please respond to the Coordinator's proposal and ${execA}'s statement. Provide your final confirmation or final adjustment to the compromise.`;
          const resB2 = await orchestrator.runAgent(execBAgent, execBPrompt2);
          totalTokens.input += resB2.tokenUsage?.input_tokens ?? 0;
          totalTokens.output += resB2.tokenUsage?.output_tokens ?? 0;
          debateTranscript += `${execB}: ${resB2.output}\n\n`;
          console.log(`   [${execB}]: ${resB2.output.substring(0, 100)}...`);

          // Turn 7: Coordinator final synthesis
          const coordPrompt3 = `You are the Coordinator.
Here is the final debate transcript:
${debateTranscript}

Please write the final, detailed mediated compromise that both executives have agreed to. This compromise will serve as the instruction for both executives to revise their draft plans.`;
          const resFinal = await orchestrator.runAgent(coordinatorAgent, coordPrompt3);
          totalTokens.input += resFinal.tokenUsage?.input_tokens ?? 0;
          totalTokens.output += resFinal.tokenUsage?.output_tokens ?? 0;
          debateTranscript += `Coordinator (Final Compromise): ${resFinal.output}\n\n`;
          console.log(`   [Coordinator (Final Compromise)]: ${resFinal.output.substring(0, 100)}...`);

          // Write debate transcript to a local file for transparency and records
          try {
            const debateFile = `debate_${execA.toLowerCase()}_${execB.toLowerCase()}.md`;
            writeFileSync(debateFile, debateTranscript, 'utf8');
            console.log(`💾 Saved debate log to ${debateFile}`);
          } catch (e) {
            console.warn(`Failed to write debate log file`, e);
          }

          executiveCompromises[execA].push(`Conflict: ${conflict.description}\nCompromise: ${resFinal.output}`);
          executiveCompromises[execB].push(`Conflict: ${conflict.description}\nCompromise: ${resFinal.output}`);
        }
      }
    }

    // Replace task instructions for the revision nodes
    const execNames = ['CFO', 'CMO', 'COO'] as const;
    for (const exec of execNames) {
      const compromises = executiveCompromises[exec];
      if (compromises.length > 0) {
        const lowerExec = exec.toLowerCase();
        const revNode = remainingNodes.find(n => n.id === `${lowerExec}_revision`);
        if (revNode) {
          console.log(`✍️ [Swarm Orchestrator] Updating task instruction for ${exec} revision node with mediated compromise.`);
          const workerConfigText = lowerExec === 'cmo'
            ? `ALSO, dynamically define custom worker agent(s) by writing a JSON configuration to cmo_worker_config.json containing the worker's role, systemPrompt, and expected outputFile (as a single object or array of objects).`
            : `ALSO, dynamically define a custom worker agent by writing a JSON configuration to ${lowerExec}_worker_config.json containing the worker's role, systemPrompt, and expected outputFile.`;

          revNode.task = `Read strategy.md and the following compromises reached through mediated debate:

${compromises.join('\n\n')}

Revise ${revNode.outputFile} to resolve the conflicts according to these compromises. ${workerConfigText}`;
        }
      }
    }
  } catch (err: any) {
    console.warn(`⚠️ [Swarm Orchestrator] Error during mediated debate phase: ${err.message}`);
  }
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
  
  // Set maxTokens limit on all swarm node agents and supervisors to avoid OpenRouter 402 credit errors
  for (const node of nodes) {
    if (node.agent) {
      (node.agent as any).maxTokens = node.agent.maxTokens ?? 2000;
    }
  }
  for (const key of Object.keys(supervisorMap)) {
    if (supervisorMap[key]) {
      (supervisorMap[key] as any).maxTokens = supervisorMap[key].maxTokens ?? 2000;
    }
  }
  
  let totalInputTokens = 0;
  let totalOutputTokens = 0;

  // Extract goal from nodes
  let goal = '';
  const ceoNode = nodes.find(n => n.id === 'ceo');
  if (ceoNode) {
    const match = ceoNode.task.match(/for this goal: "([^"]+)"/);
    if (match) {
      goal = match[1];
    } else {
      goal = ceoNode.task;
    }
  } else {
    goal = 'default_goal';
  }

  const syncedPhases = new Set<string>();
  let isResumed = false;

  if (process.env.ENABLE_LOCAL_MEMORY === 'true' && goal) {
    console.log(`\n🔍 [Resumption Check] Querying mem0 for completed phases of goal: "${goal}"...`);
    const strategyCompleted = await checkPhaseCompleted(goal, 'strategy written');
    const draftsCompleted = await checkPhaseCompleted(goal, 'drafts collected');
    const conflictsCompleted = await checkPhaseCompleted(goal, 'conflicts resolved');

    if (conflictsCompleted) {
      console.log(`⏯️ [Resumption] Resuming from phase: "conflicts resolved". Skipping CEO, CEO Reflection, Drafts, Coordinator, and Revisions.`);
      syncedPhases.add('strategy written');
      syncedPhases.add('drafts collected');
      syncedPhases.add('conflicts resolved');

      completedNodes.add('ceo');
      completedNodes.add('ceo_reflection');
      completedNodes.add('cfo_draft');
      completedNodes.add('cmo_draft');
      completedNodes.add('coo_draft');
      completedNodes.add('coordinator');
      completedNodes.add('cfo_revision');
      completedNodes.add('cmo_revision');
      completedNodes.add('coo_revision');

      // Reconstruct dynamic workers config and spawn them
      console.log(`🎯 [Resumption] Spawning dynamic workers from previous run...`);
      spawnDynamicWorkersForRevision('cfo', remainingNodes, supervisorMap);
      spawnDynamicWorkersForRevision('cmo', remainingNodes, supervisorMap);
      spawnDynamicWorkersForRevision('coo', remainingNodes, supervisorMap);

      // Check which dynamic workers were already approved
      for (const node of remainingNodes) {
        if (node.id.startsWith('dynamic_')) {
          const workerApproved = await checkPhaseCompleted(goal, `worker_${node.id}_approved`);
          if (workerApproved) {
            console.log(`   ⏭️ Skipping already approved worker: ${node.name} (${node.id})`);
            completedNodes.add(node.id);
            syncedPhases.add(`worker_${node.id}_approved`);
          }
        }
      }
      isResumed = true;
    } else if (draftsCompleted) {
      console.log(`⏯️ [Resumption] Resuming from phase: "drafts collected". Skipping CEO, CEO Reflection, and Drafts.`);
      syncedPhases.add('strategy written');
      syncedPhases.add('drafts collected');

      completedNodes.add('ceo');
      completedNodes.add('ceo_reflection');
      completedNodes.add('cfo_draft');
      completedNodes.add('cmo_draft');
      completedNodes.add('coo_draft');
      isResumed = true;
    } else if (strategyCompleted) {
      console.log(`⏯️ [Resumption] Resuming from phase: "strategy written". Skipping CEO and CEO Reflection.`);
      syncedPhases.add('strategy written');

      completedNodes.add('ceo');
      completedNodes.add('ceo_reflection');
      isResumed = true;
    } else {
      console.log(`ℹ️ [Resumption Check] No previous completed phases found. Starting fresh run.`);
    }
  }

  // Remove already completed nodes from remainingNodes
  if (completedNodes.size > 0) {
    for (const nodeId of completedNodes) {
      const idx = remainingNodes.findIndex(n => n.id === nodeId);
      if (idx !== -1) {
        remainingNodes.splice(idx, 1);
      }
    }
  }

  // Clean up stale configurations from previous runs only if not resuming
  if (!isResumed) {
    const configFiles = ['cfo_worker_config.json', 'cmo_worker_config.json', 'coo_worker_config.json'];
    for (const file of configFiles) {
      if (existsSync(file)) {
        try {
          unlinkSync(file);
        } catch (err) {
          // Safe to ignore
        }
      }
    }
  }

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

            // Sync approved worker output incrementally
            if (node.id.startsWith('dynamic_') && gateResult.success) {
              await performIncrementalSync(orchestrator, goal, `worker_${node.id}_approved`, [node.outputFile ?? `${node.id}.md`]);
              syncedPhases.add(`worker_${node.id}_approved`);
            }
          } else {
            console.log(`👤 [Running Agent] ${node.name} executing...`);
            let taskToRun = node.task;
            if (node.id === 'ceo_reflection') {
              console.log(`🧠 [CEO Self-Reflection] Querying mem0 for past similar strategies and their outcomes...`);
              const strategyDraft = existsSync('strategy.md') ? readFileSync('strategy.md', 'utf8') : '';
              const memoryContext = await getLocalMemoryContext(strategyDraft, 'ceo');
              if (memoryContext) {
                console.log(`💡 [CEO Self-Reflection] mem0 returned context:\n${memoryContext}\n`);
              } else {
                console.log(`💡 [CEO Self-Reflection] No historical insights found in mem0.`);
              }
              taskToRun = `
You are the CEO. You have drafted the following strategy:

=== strategy.md ===
${strategyDraft}

=== HISTORICAL INSIGHTS FROM MEMORY ===
${memoryContext || "No historical insights found for similar strategies."}

Please self-reflect and evaluate your drafted strategy against these historical insights.
Check if the drafted strategy repeats past mistakes or conflicts with previous outcomes.
If necessary, rewrite/edit strategy.md using your file tools to avoid past mistakes.

If you decide that no changes are necessary because the current strategy doesn't repeat past mistakes, do not modify strategy.md.
If you decide to rewrite or modify the strategy to avoid past mistakes, write the finalized, corrected strategy to strategy.md.
Regardless of whether you rewrote it or not, output a brief YC-style reflection summary detailing:
1. Whether any past mistakes or risks were identified from the historical insights.
2. Whether strategy.md was rewritten or kept as-is, and why.
3. If rewritten, what specific adjustments were made to avoid past mistakes.
`;
            }
            const result = await orchestrator.runAgent(node.agent, taskToRun);
            totalInputTokens += result.tokenUsage?.input_tokens ?? 0;
            totalOutputTokens += result.tokenUsage?.output_tokens ?? 0;
            console.log(`✅ [Agent Completed] ${node.name} finished execution.`);

            // Run mediated debate mechanism if coordinator completes
            if (node.id === 'coordinator') {
              const debateTokens = { input: 0, output: 0 };
              await runMediatedDebates(orchestrator, node, remainingNodes, supervisorMap, debateTokens);
              totalInputTokens += debateTokens.input;
              totalOutputTokens += debateTokens.output;
            }

            // Dynamically instantiate and execute worker agents after revision nodes
            if (node.id === 'cfo_revision' || node.id === 'cmo_revision' || node.id === 'coo_revision') {
              const supervisorId = node.id.split('_')[0]; // 'cfo', 'cmo', 'coo'
              spawnDynamicWorkersForRevision(supervisorId, remainingNodes, supervisorMap);
            }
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

    // Trigger phase syncs if completed
    if (completedNodes.has('ceo_reflection') && !syncedPhases.has('strategy written')) {
      await performIncrementalSync(orchestrator, goal, 'strategy written', ['strategy.md']);
      syncedPhases.add('strategy written');
    }

    if (
      completedNodes.has('cfo_draft') &&
      completedNodes.has('cmo_draft') &&
      completedNodes.has('coo_draft') &&
      !syncedPhases.has('drafts collected')
    ) {
      await performIncrementalSync(orchestrator, goal, 'drafts collected', ['financials.md', 'marketing.md', 'operations.md']);
      syncedPhases.add('drafts collected');
    }

    if (
      completedNodes.has('coordinator') &&
      completedNodes.has('cfo_revision') &&
      completedNodes.has('cmo_revision') &&
      completedNodes.has('coo_revision') &&
      !syncedPhases.has('conflicts resolved')
    ) {
      await performIncrementalSync(orchestrator, goal, 'conflicts resolved', ['financials.md', 'marketing.md', 'operations.md', 'conflicts.md']);
      syncedPhases.add('conflicts resolved');
    }
  }

  // Clean up configs at the end of a successful run
  const cleanupFiles = ['cfo_worker_config.json', 'cmo_worker_config.json', 'coo_worker_config.json'];
  for (const file of cleanupFiles) {
    if (existsSync(file)) {
      try {
        unlinkSync(file);
      } catch (err) {
        // Safe to ignore
      }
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
