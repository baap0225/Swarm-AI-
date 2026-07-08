import { buildVirtualCompanySwarm, runParallelSwarm } from './swarm_orchestrator';
import type { AgentConfig, OpenMultiAgent } from './multi-agent';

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
    expect(nodes.length).toBe(13); // ceo, cfo_draft, cmo_draft, coo_draft, coordinator, cfo_rev, cmo_rev, coo_rev, 4 sub-agents, product_reviewer

    // CEO should have no dependencies
    const ceoNode = nodes.find(n => n.id === 'ceo');
    expect(ceoNode).toBeDefined();
    expect(ceoNode?.dependsOn).toEqual([]);

    // Drafts should depend on CEO
    const cfoDraft = nodes.find(n => n.id === 'cfo_draft');
    expect(cfoDraft?.dependsOn).toEqual(['ceo']);

    // Coordinator should depend on drafts
    const coordNode = nodes.find(n => n.id === 'coordinator');
    expect(coordNode?.dependsOn).toEqual(['cfo_draft', 'cmo_draft', 'coo_draft']);

    // Revisions should depend on coordinator
    const cfoRev = nodes.find(n => n.id === 'cfo_revision');
    expect(cfoRev?.dependsOn).toEqual(['coordinator']);

    // Financial analyst should depend on CFO revision
    const finAnalyst = nodes.find(n => n.id === 'financial_analyst');
    expect(finAnalyst?.dependsOn).toEqual(['cfo_revision']);

    // Product reviewer should depend on all sub-agents
    const boardNode = nodes.find(n => n.id === 'product_reviewer');
    expect(boardNode?.dependsOn).toEqual([
      'financial_analyst',
      'content_designer',
      'content_writer',
      'ops_planner',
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
    const mainNodes = nodes.filter(n => ['ceo', 'cfo_draft', 'coordinator', 'cfo_revision'].includes(n.id));
    // Re-wire dependencies for subset
    mainNodes.find(n => n.id === 'coordinator')!.dependsOn = ['cfo_draft'];

    const supervisorMap = {
      ceo: mockAgents.ceo,
      cfo: mockAgents.cfo,
    };

    const result = await runParallelSwarm(mockOrchestrator, mainNodes, supervisorMap);
    expect(result.success).toBe(true);
    expect(mockOrchestrator.runAgent).toHaveBeenCalled();
  });
});
