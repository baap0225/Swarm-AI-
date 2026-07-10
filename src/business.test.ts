import { buildVirtualCompanySwarm, runParallelSwarm } from './swarm_orchestrator';
import type { AgentConfig, OpenMultiAgent } from './multi-agent';
import { writeFileSync, existsSync, unlinkSync } from 'node:fs';

const dummyAgent: AgentConfig = {
  name: 'dummy',
  model: 'dummy-model',
  provider: 'openai',
  baseURL: '',
  apiKey: '',
  systemPrompt: '',
};

describe('Swarm C-Suite Orchestrator & Topology', () => {
  const mockAgents = {
    ceo: { ...dummyAgent, name: 'ceo' },
    cfo: { ...dummyAgent, name: 'cfo' },
    cmo: { ...dummyAgent, name: 'cmo' },
    coo: { ...dummyAgent, name: 'coo' },
    productReviewer: { ...dummyAgent, name: 'productReviewer' },
    coordinator: { ...dummyAgent, name: 'coordinator' },
    contentDesigner: { ...dummyAgent, name: 'contentDesigner' },
    contentWriter: { ...dummyAgent, name: 'contentWriter' },
    financialAnalyst: { ...dummyAgent, name: 'financialAnalyst' },
    opsPlanner: { ...dummyAgent, name: 'opsPlanner' },
  };

  it('should build the virtual company swarm with correct dependency references', () => {
    const nodes = buildVirtualCompanySwarm('Test business goal', mockAgents);
    
    expect(nodes).toBeInstanceOf(Array);
    expect(nodes.length).toBe(10); // ceo, ceo_reflection, cfo_draft, cmo_draft, coo_draft, coordinator, cfo_rev, cmo_rev, coo_rev, product_reviewer

    // CEO should have no dependencies
    const ceoNode = nodes.find(n => n.id === 'ceo');
    expect(ceoNode).toBeDefined();
    expect(ceoNode?.dependsOn).toEqual([]);

    // CEO Reflection should depend on CEO
    const ceoReflectionNode = nodes.find(n => n.id === 'ceo_reflection');
    expect(ceoReflectionNode).toBeDefined();
    expect(ceoReflectionNode?.dependsOn).toEqual(['ceo']);

    // Drafts should depend on CEO Reflection
    const cfoDraft = nodes.find(n => n.id === 'cfo_draft');
    expect(cfoDraft?.dependsOn).toEqual(['ceo_reflection']);

    // Coordinator should depend on drafts
    const coordNode = nodes.find(n => n.id === 'coordinator');
    expect(coordNode?.dependsOn).toEqual(['cfo_draft', 'cmo_draft', 'coo_draft']);

    // Revisions should depend on coordinator
    const cfoRev = nodes.find(n => n.id === 'cfo_revision');
    expect(cfoRev?.dependsOn).toEqual(['coordinator']);

    // Product reviewer should depend on revisions initially
    const boardNode = nodes.find(n => n.id === 'product_reviewer');
    expect(boardNode?.dependsOn).toEqual([
      'cfo_revision',
      'cmo_revision',
      'coo_revision',
    ]);
  });

  it('should run parallel swarm execution batches in correct order and invoke quality gates', async () => {
    const mockOrchestrator = {
      runAgent: jest.fn().mockResolvedValue({
        success: true,
        output: '{"passed": true, "decision": "APPROVE", "reason": "Good", "decisions": []}',
        tokenUsage: { input_tokens: 10, output_tokens: 5 }
      }),
    } as unknown as OpenMultiAgent;

    const nodes = buildVirtualCompanySwarm('Test goal', mockAgents);
    
    // We only take the C-Suite parts for this quick test to avoid complete filesystem writes
    const mainNodes = nodes.filter(n => ['ceo', 'ceo_reflection', 'cfo_draft', 'coordinator', 'cfo_revision'].includes(n.id));
    // Re-wire dependencies for subset
    mainNodes.find(n => n.id === 'coordinator')!.dependsOn = ['cfo_draft'];

    const supervisorMap = {
      ceo: mockAgents.ceo,
      cfo: mockAgents.cfo,
    };

    const result = await runParallelSwarm(mockOrchestrator, mainNodes, supervisorMap);
    expect(result.success).toBe(true);
    expect(mockOrchestrator.runAgent).toHaveBeenCalled();

    // Clean up default spawned files if any
    if (existsSync('financial_model.md')) {
      unlinkSync('financial_model.md');
    }
  });

  it('should dynamically spawn custom worker agents from JSON configurations and execute them in order', async () => {
    const mockOrchestrator = {
      runAgent: jest.fn().mockImplementation(async (agentConfig, task) => {
        if (agentConfig.name === 'cfo' && task.includes('cfo_worker_config.json')) {
          writeFileSync('cfo_worker_config.json', JSON.stringify({
            role: 'Custom Fin Planner',
            systemPrompt: 'Custom prompt text for testing',
            outputFile: 'custom_financial_model.md'
          }));
        }
        return {
          success: true,
          output: '{"passed": true, "decision": "APPROVE", "reason": "Good", "decisions": []}',
          tokenUsage: { input_tokens: 10, output_tokens: 5 }
        };
      }),
    } as unknown as OpenMultiAgent;

    const nodes = buildVirtualCompanySwarm('Test goal', mockAgents);
    
    // Take the revision and product_reviewer nodes to verify dynamic behavior
    const mainNodes = nodes.filter(n => ['cfo_revision', 'product_reviewer'].includes(n.id));
    // Re-wire dependencies so cfo_revision runs first
    mainNodes.find(n => n.id === 'cfo_revision')!.dependsOn = [];
    const reviewerNode = mainNodes.find(n => n.id === 'product_reviewer')!;
    reviewerNode.dependsOn = ['cfo_revision'];

    const supervisorMap = {
      cfo: mockAgents.cfo,
    };

    const result = await runParallelSwarm(mockOrchestrator, mainNodes, supervisorMap);
    expect(result.success).toBe(true);

    // Verify cfo_worker_config.json was read/deleted
    expect(existsSync('cfo_worker_config.json')).toBe(false);

    // Clean up generated files
    if (existsSync('custom_financial_model.md')) {
      unlinkSync('custom_financial_model.md');
    }
  });

  it('should trigger mediated debate between CFO and CMO when conflicts are found and modify their tasks', async () => {
    // Write a dummy conflicts.md
    writeFileSync('conflicts.md', 'Dummy conflicts report indicating clash between CFO and CMO.', 'utf8');

    const mockOrchestrator = {
      runAgent: jest.fn().mockImplementation(async (agentConfig, task) => {
        if (agentConfig.name === 'conflict_detector') {
          return {
            success: true,
            output: JSON.stringify([
              {
                executiveA: 'CFO',
                executiveB: 'CMO',
                description: 'CFO set a marketing budget of 5L, but CMO planned for 10L'
              }
            ]),
            tokenUsage: { input_tokens: 10, output_tokens: 5 }
          };
        }
        // For other agents/turns
        return {
          success: true,
          output: 'Compromise agreed to set marketing budget to 7.5L.',
          tokenUsage: { input_tokens: 10, output_tokens: 5 }
        };
      }),
    } as unknown as OpenMultiAgent;

    const nodes = buildVirtualCompanySwarm('Test goal', mockAgents);
    // Filter to coordinator and revision nodes
    const mainNodes = nodes.filter(n => ['coordinator', 'cfo_revision', 'cmo_revision'].includes(n.id));
    // Clear dependencies so coordinator runs immediately
    mainNodes.find(n => n.id === 'coordinator')!.dependsOn = [];

    const supervisorMap = {
      cfo: mockAgents.cfo,
      cmo: mockAgents.cmo,
      coo: mockAgents.coo,
    };

    const result = await runParallelSwarm(mockOrchestrator, mainNodes, supervisorMap);
    expect(result.success).toBe(true);

    // Verify task descriptions of CFO and CMO are modified to include the compromises
    const cfoRevNode = mainNodes.find(n => n.id === 'cfo_revision');
    const cmoRevNode = mainNodes.find(n => n.id === 'cmo_revision');
    
    expect(cfoRevNode?.task).toContain('compromises reached through mediated debate');
    expect(cfoRevNode?.task).toContain('Compromise agreed to set marketing budget to 7.5L.');
    expect(cmoRevNode?.task).toContain('compromises reached through mediated debate');
    expect(cmoRevNode?.task).toContain('Compromise agreed to set marketing budget to 7.5L.');

    // Clean up
    if (existsSync('conflicts.md')) {
      unlinkSync('conflicts.md');
    }
    if (existsSync('debate_cfo_cmo.md')) {
      unlinkSync('debate_cfo_cmo.md');
    }
    if (existsSync('cfo_worker_config.json')) {
      unlinkSync('cfo_worker_config.json');
    }
    if (existsSync('cmo_worker_config.json')) {
      unlinkSync('cmo_worker_config.json');
    }
  });

  it('should resume from "drafts collected" phase and skip CEO and draft nodes', async () => {
    const mockOrchestrator = {
      runAgent: jest.fn().mockResolvedValue({
        success: true,
        output: '{"passed": true, "decision": "APPROVE"}',
        tokenUsage: { input_tokens: 10, output_tokens: 5 }
      }),
    } as unknown as OpenMultiAgent;

    // Enable memory & mock getLocalMemoryContext to return 'drafts collected'
    process.env.ENABLE_LOCAL_MEMORY = 'true';
    const memory = require('./memory');
    const originalGetLocalMemoryContext = memory.getLocalMemoryContext;
    memory.getLocalMemoryContext = jest.fn().mockImplementation(async (query: string, userId?: string) => {
      if (userId === 'system_sync') {
        // Return both 'strategy written' and 'drafts collected' completion tags
        return '[Phase Sync] goal: "Test goal" | phase: "strategy written" | phase: "drafts collected"';
      }
      return '';
    });

    const nodes = buildVirtualCompanySwarm('Test goal', mockAgents);
    // Let's filter nodes to CEO, CFO/CMO/COO drafts, and Coordinator
    const mainNodes = nodes.filter(n => ['ceo', 'ceo_reflection', 'cfo_draft', 'cmo_draft', 'coo_draft', 'coordinator'].includes(n.id));

    const supervisorMap = {
      ceo: mockAgents.ceo,
      cfo: mockAgents.cfo,
      cmo: mockAgents.cmo,
      coo: mockAgents.coo,
    };

    const result = await runParallelSwarm(mockOrchestrator, mainNodes, supervisorMap);
    expect(result.success).toBe(true);

    // Verify CEO and Draft nodes were NOT executed (since they were marked completed and skipped)
    // The only node that should have executed is 'coordinator' (which depends on drafts)
    expect(mockOrchestrator.runAgent).toHaveBeenCalledTimes(1);
    
    const callArgs = (mockOrchestrator.runAgent as jest.Mock).mock.calls[0];
    expect(callArgs[0].name).toBe('coordinator'); // The coordinator runs!

    // Reset env and mocks
    process.env.ENABLE_LOCAL_MEMORY = 'false';
    memory.getLocalMemoryContext = originalGetLocalMemoryContext;
  });
});

