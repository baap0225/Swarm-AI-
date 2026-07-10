import { determineModelRouting } from './router';
import type { OpenMultiAgent } from './multi-agent';

describe('determineModelRouting with Confidence Classifier', () => {
  it('should route directly when confidence is >= 0.7', async () => {
    const mockOrchestrator = {
      runAgent: jest.fn().mockResolvedValue({
        success: true,
        output: JSON.stringify({
          needsSearch: false,
          needsLargeContext: false,
          isStandardTask: true,
          isInformational: false,
          isBusinessGoal: false,
          confidence: 0.9,
        }),
        tokenUsage: { input_tokens: 10, output_tokens: 5 },
      }),
    } as unknown as OpenMultiAgent;

    const result = await determineModelRouting(mockOrchestrator, 'Build a simple web page');
    expect(result.confidence).toBe(0.9);
    expect(result.isStandardTask).toBe(true);
    expect(mockOrchestrator.runAgent).toHaveBeenCalledTimes(1);
  });

  it('should invoke Clarification Agent and re-classify when confidence is < 0.7', async () => {
    const mockOrchestrator = {
      runAgent: jest.fn()
        .mockResolvedValueOnce({
          // First call: Router classifier with low confidence
          success: true,
          output: JSON.stringify({
            needsSearch: false,
            needsLargeContext: false,
            isStandardTask: false,
            isInformational: false,
            isBusinessGoal: false,
            confidence: 0.5,
          }),
          tokenUsage: { input_tokens: 10, output_tokens: 5 },
        })
        .mockResolvedValueOnce({
          // Second call: Clarification Agent generating the question
          success: true,
          output: 'Is this a coding task, a business/strategy task, or a quick info lookup?',
          tokenUsage: { input_tokens: 10, output_tokens: 5 },
        })
        .mockResolvedValueOnce({
          // Third call: Router classifier re-classifying based on reply
          success: true,
          output: JSON.stringify({
            needsSearch: false,
            needsLargeContext: false,
            isStandardTask: false,
            isInformational: false,
            isBusinessGoal: true,
            confidence: 0.9,
          }),
          tokenUsage: { input_tokens: 10, output_tokens: 5 },
        }),
    } as unknown as OpenMultiAgent;

    const askQuestion = jest.fn().mockResolvedValue('It is a business strategy task');

    const result = await determineModelRouting(mockOrchestrator, 'some ambiguous task', askQuestion);
    expect(result.confidence).toBe(0.9);
    expect(result.isBusinessGoal).toBe(true);
    expect(askQuestion).toHaveBeenCalledWith('Is this a coding task, a business/strategy task, or a quick info lookup?');
    expect(mockOrchestrator.runAgent).toHaveBeenCalledTimes(3);
  });
});
