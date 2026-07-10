import { greet } from './index';
import { injectPonytailTasks } from './src/utils';
import type { TaskSpec } from './src/types';

describe('greet function', () => {
  test('Standard Greeting - Alice', () => {
    expect(greet('Alice')).toBe('Hello, Alice!');
  });

  test('Standard Greeting - Bob', () => {
    expect(greet('Bob')).toBe('Hello, Bob!');
  });

  test('Empty String', () => {
    expect(greet('')).toBe('Hello, stranger!');
  });

  test('Null Input', () => {
    // @ts-expect-error Testing invalid runtime input type
    expect(() => greet(null)).toThrow(TypeError);
  });

  test('Integer Input', () => {
    // @ts-expect-error Testing invalid runtime input type
    expect(() => greet(123)).toThrow(TypeError);
  });
});

describe('injectPonytailTasks function', () => {
  test('does not modify task list when ponytail is disabled', () => {
    const tasks: TaskSpec[] = [
      { id: 'task_1', title: 'Architecture & Planning', description: 'desc', assignee: 'architect' },
      { id: 'task_2', title: 'Implementation & Coding', description: 'desc', assignee: 'developer', dependsOn: ['task_1'] },
    ];
    const result = injectPonytailTasks(tasks, false);
    expect(result).toEqual(tasks);
  });

  test('injects ponytail task and updates dependencies when enabled', () => {
    const tasks: TaskSpec[] = [
      { id: 'task_1', title: 'Architecture & Planning', description: 'desc', assignee: 'architect' },
      { id: 'task_2', title: 'Implementation & Coding', description: 'desc', assignee: 'developer', dependsOn: ['task_1'] },
      { id: 'task_3', title: 'Code Review & QA', description: 'desc', assignee: 'reviewer', dependsOn: ['task_2'] },
    ];
    const result = injectPonytailTasks(tasks, true);
    expect(result.length).toBe(4);
    
    // Check Ponytail task injection
    expect(result[0].id).toBe('task_1');
    expect(result[1].id).toBe('task_2');
    
    expect(result[2].id).toBe('task_2_ponytail');
    expect(result[2].assignee).toBe('ponytail');
    expect(result[2].dependsOn).toEqual(['task_2']);
    
    // Check downstream task dependency update
    expect(result[3].id).toBe('task_3');
    expect(result[3].dependsOn).toEqual(['task_2_ponytail']);
  });
});

