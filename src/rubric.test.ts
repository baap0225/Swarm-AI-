import { RubricMiddleware, DeepAgent, extractRubric } from './rubric';
import type { OpenMultiAgent } from '@jackchen_me/open-multi-agent';

describe('Rubric Grader Loop', () => {
  it('should initialize RubricMiddleware correctly with defaults', () => {
    const middleware = new RubricMiddleware();
    expect(middleware.model).toBe('deepseek/deepseek-chat');
    expect(middleware.systemPrompt).toBe('You are a code reviewer grading generated code against a rubric.');
    expect(middleware.tools).toEqual(['file_read']);
    expect(middleware.maxIterations).toBe(5);
  });

  it('should initialize RubricMiddleware correctly with custom values', () => {
    const middleware = new RubricMiddleware({
      model: 'my-grader-model',
      systemPrompt: 'custom prompt',
      tools: ['bash'],
      maxIterations: 3
    });
    expect(middleware.model).toBe('my-grader-model');
    expect(middleware.systemPrompt).toBe('custom prompt');
    expect(middleware.tools).toEqual(['bash']);
    expect(middleware.maxIterations).toBe(3);
  });

  it('should run base agent once and succeed if passed without rubric', async () => {
    const mockOrchestrator = {
      runAgent: jest.fn().mockResolvedValue({
        success: true,
        output: 'base agent output',
        tokenUsage: { input_tokens: 10, output_tokens: 5 }
      })
    } as unknown as OpenMultiAgent;

    const agent = new DeepAgent(
      mockOrchestrator,
      { name: 'test-agent', model: 'base-model', provider: 'openai', baseURL: '', apiKey: '123' },
      []
    );

    const result = await agent.invoke({ goal: 'test goal' });
    expect(result.success).toBe(true);
    expect(result.output).toBe('base agent output');
    expect(result.iterations).toBe(1);
    expect(mockOrchestrator.runAgent).toHaveBeenCalledTimes(1);
  });

  it('should loop until grader passes when rubric is provided', async () => {
    const mockOrchestrator = {
      runAgent: jest.fn()
        // Attempt 1: Base agent run
        .mockResolvedValueOnce({
          success: true,
          output: 'attempt 1 output',
          tokenUsage: { input_tokens: 10, output_tokens: 5 }
        })
        // Attempt 1: Grader run (fails)
        .mockResolvedValueOnce({
          success: true,
          output: '{"passed": false, "feedback": "please fix x"}',
          tokenUsage: { input_tokens: 20, output_tokens: 10 }
        })
        // Attempt 2: Base agent run
        .mockResolvedValueOnce({
          success: true,
          output: 'attempt 2 output',
          tokenUsage: { input_tokens: 15, output_tokens: 8 }
        })
        // Attempt 2: Grader run (passes)
        .mockResolvedValueOnce({
          success: true,
          output: '{"passed": true, "feedback": "good job"}',
          tokenUsage: { input_tokens: 25, output_tokens: 5 }
        })
    } as unknown as OpenMultiAgent;

    const middleware = new RubricMiddleware({ maxIterations: 3 });
    const agent = new DeepAgent(
      mockOrchestrator,
      { name: 'test-agent', model: 'base-model', provider: 'openai', baseURL: '', apiKey: '123' },
      [middleware]
    );

    const result = await agent.invoke({
      goal: 'test goal',
      rubric: '- item 1'
    });

    expect(result.success).toBe(true);
    expect(result.output).toBe('attempt 2 output');
    expect(result.iterations).toBe(2);
    expect(mockOrchestrator.runAgent).toHaveBeenCalledTimes(4);
  });

  describe('extractRubric', () => {
    it('should extract rubric separated by newline', () => {
      const input = 'Write a function\nRubric:\n- Must be named doubleArray';
      const result = extractRubric(input);
      expect(result.goalWithoutRubric).toBe('Write a function');
      expect(result.rubric).toBe('- Must be named doubleArray');
    });

    it('should extract rubric separated by space on same line', () => {
      const input = 'Write a function Rubric: - Must use map';
      const result = extractRubric(input);
      expect(result.goalWithoutRubric).toBe('Write a function');
      expect(result.rubric).toBe('- Must use map');
    });

    it('should be case-insensitive', () => {
      const input = 'Write a function rubric: - Must be fast';
      const result = extractRubric(input);
      expect(result.goalWithoutRubric).toBe('Write a function');
      expect(result.rubric).toBe('- Must be fast');
    });

    it('should return goal without rubric if no keyword found', () => {
      const input = 'Write a function without rubric';
      const result = extractRubric(input);
      expect(result.goalWithoutRubric).toBe('Write a function without rubric');
      expect(result.rubric).toBeUndefined();
    });
  });
});
