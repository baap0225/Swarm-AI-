export interface TaskSpec {
  id?: string;
  title: string;
  description: string;
  expected_output?: string;
  assignee?: string;
  dependsOn?: string[];
  maxRetries?: number;
  retryDelayMs?: number;
  retryBackoff?: number;
}

/**
 * Validates a task object at runtime.
 * Throws a TypeError if any required fields are missing or type-mismatched.
 */
export function validateTaskSpec(task: unknown): asserts task is TaskSpec {
  if (typeof task !== 'object' || task === null) {
    throw new TypeError('Task must be a non-null object');
  }

  const t = task as Record<string, unknown>;

  if (typeof t.title !== 'string' || t.title.trim() === '') {
    throw new TypeError('Task must have a non-empty string "title"');
  }

  if (typeof t.description !== 'string' || t.description.trim() === '') {
    throw new TypeError('Task must have a non-empty string "description"');
  }

  if (t.id !== undefined && typeof t.id !== 'string') {
    throw new TypeError('Task "id" must be a string if provided');
  }

  if (t.expected_output !== undefined && typeof t.expected_output !== 'string') {
    throw new TypeError('Task "expected_output" must be a string if provided');
  }

  if (t.assignee !== undefined && typeof t.assignee !== 'string') {
    throw new TypeError('Task "assignee" must be a string if provided');
  }

  if (t.dependsOn !== undefined) {
    if (!Array.isArray(t.dependsOn)) {
      throw new TypeError('Task "dependsOn" must be an array of strings if provided');
    }
    for (const dep of t.dependsOn) {
      if (typeof dep !== 'string') {
        throw new TypeError('Task "dependsOn" elements must be strings');
      }
    }
  }

  if (t.maxRetries !== undefined && typeof t.maxRetries !== 'number') {
    throw new TypeError('Task "maxRetries" must be a number if provided');
  }

  if (t.retryDelayMs !== undefined && typeof t.retryDelayMs !== 'number') {
    throw new TypeError('Task "retryDelayMs" must be a number if provided');
  }

  if (t.retryBackoff !== undefined && typeof t.retryBackoff !== 'number') {
    throw new TypeError('Task "retryBackoff" must be a number if provided');
  }
}
