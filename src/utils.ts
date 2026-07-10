import { readdir, readFile, writeFile, access } from 'node:fs/promises';
import { join, relative, dirname, resolve } from 'node:path';
import { constants as fsConstants } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { validateTaskSpec, type TaskSpec } from './types';

/**
 * Returns __dirname safely in both ESM and CommonJS execution environments.
 */
export function getCurrentDirname(importMetaUrl?: string): string {
  try {
    return __dirname;
  } catch {
    if (importMetaUrl) {
      return dirname(fileURLToPath(importMetaUrl));
    }
    throw new Error('__dirname is not defined and importMetaUrl was not provided.');
  }
}

/**
 * Checks if a path exists on the filesystem.
 */
export async function pathExists(path: string): Promise<boolean> {
  try {
    await access(path, fsConstants.F_OK);
    return true;
  } catch {
    return false;
  }
}

/**
 * Recursively scans workspace directories up to maxDepth and adds to collector.
 * Capped at maxFiles to prevent memory overhead on massive workspaces.
 */
export async function listWorkspaceFiles(
  rootDir: string,
  maxDepth = 3,
  currentDepth = 0,
  prefix = '',
  collector: string[] = [],
  maxFiles = 1000,
): Promise<void> {
  if (currentDepth > maxDepth || collector.length >= maxFiles) {
    return;
  }

  const resolvedRoot = resolve(rootDir);
  const resolvedCwd = resolve(process.cwd());
  if (!resolvedRoot.startsWith(resolvedCwd)) {
    console.warn(`Warning: Prevented directory traversal attempt: ${rootDir}`);
    return;
  }

  try {
    const entries = await readdir(rootDir, { withFileTypes: true });
    entries.sort((a, b) => a.name.localeCompare(b.name));

    for (const entry of entries) {
      if (collector.length >= maxFiles) {
        return;
      }

      if (
        entry.name === 'node_modules' ||
        entry.name === '.git' ||
        entry.name === 'dist' ||
        entry.name === 'build' ||
        entry.name === '.gemini'
      ) {
        continue;
      }

      const fullPath = join(rootDir, entry.name);
      const relPath = relative(process.cwd(), fullPath) || entry.name;
      const label = prefix + relPath;

      const display = entry.isDirectory() ? `${label}/` : label;
      console.log(display);
      collector.push(display);

      if (entry.isDirectory()) {
        await listWorkspaceFiles(fullPath, maxDepth, currentDepth + 1, prefix, collector, maxFiles);
      }
    }
  } catch (error: any) {
    console.error(`Error reading directory ${rootDir}: ${error.message}`);
  }
}

/**
 * Generates the default system monitor JS code snippet.
 */
export function buildSysMonitorScript(): string {
  return [
    "import os from 'node:os';",
    '',
    'function formatBytes(bytes) {',
    "  const units = ['B', 'KB', 'MB', 'GB', 'TB'];",
    '  let value = bytes;',
    '  let index = 0;',
    '  while (value >= 1024 && index < units.length - 1) {',
    '    value /= 1024;',
    '    index += 1;',
    '  }',
    "  return `${value.toFixed(2)} ${units[index]}`;",
    '}',
    '',
    'function sampleCpuUsage(intervalMs = 500) {',
    '  const start = os.cpus().map((cpu) => cpu.times);',
    '  return new Promise((resolve) => {',
    '    setTimeout(() => {',
    '      const end = os.cpus().map((cpu) => cpu.times);',
    '      let idleDiff = 0;',
    '      let totalDiff = 0;',
    '',
    '      for (let i = 0; i < start.length; i += 1) {',
    '        const startTimes = start[i];',
    '        const endTimes = end[i];',
    '        const startTotal = Object.values(startTimes).reduce((sum, value) => sum + value, 0);',
    '        const endTotal = Object.values(endTimes).reduce((sum, value) => sum + value, 0);',
    '        idleDiff += endTimes.idle - startTimes.idle;',
    '        totalDiff += endTotal - startTotal;',
    '      }',
    '',
    '      const usage = totalDiff === 0 ? 0 : ((totalDiff - idleDiff) / totalDiff) * 100;',
    '      resolve(usage);',
    '    }, intervalMs);',
    '  });',
    '}',
    '',
    'const cpuCount = os.cpus().length;',
    'const totalMemory = os.totalmem();',
    'const freeMemory = os.freemem();',
    'const usedMemory = totalMemory - freeMemory;',
    'const memoryUsage = (usedMemory / totalMemory) * 100;',
    'const cpuUsage = await sampleCpuUsage();',
    '',
    "console.log('System Monitor');",
    "console.log('==============');",
    'console.log(`CPU usage: ${cpuUsage.toFixed(1)}% across ${cpuCount} cores`);',
    'console.log(`RAM usage: ${memoryUsage.toFixed(1)}% (${formatBytes(usedMemory)} / ${formatBytes(totalMemory)})`);',
    'console.log(`Platform: ${process.platform} ${process.arch}`);',
    '',
  ].join('\n');
}

/**
 * Ensures baseline demo artifacts are present in the workspace.
 */
export async function ensureDemoArtifacts(workspaceLines: string[]): Promise<void> {
  const mapPath = join(process.cwd(), 'vibe-workspace-map.md');
  const sysMonitorPath = join(process.cwd(), 'sys-monitor.js');
  const runMePath = join(process.cwd(), 'RUNME.md');

  const mapLines = Array.from(
    new Set([
      ...workspaceLines,
      'RUNME.md',
      'sys-monitor.js',
      'vibe-workspace-map.md',
    ]),
  );
  const mapContent = ['# Workspace map', '', ...mapLines.map((line) => `- ${line}`)].join('\n');
  const runMeContent = [
    '# Run instructions',
    '',
    '1. Open a terminal in this folder.',
    '2. Run: node sys-monitor.js',
    '3. Read the printed CPU and RAM usage summary.',
  ].join('\n');

  try {
    await writeFile(mapPath, mapContent, 'utf8');
    console.log(`${(await pathExists(mapPath)) ? 'Updated' : 'Created'} ${relative(process.cwd(), mapPath)}`);

    if (!(await pathExists(sysMonitorPath))) {
      await writeFile(sysMonitorPath, buildSysMonitorScript(), 'utf8');
      console.log(`Created ${relative(process.cwd(), sysMonitorPath)}`);
    }

    if (!(await pathExists(runMePath))) {
      await writeFile(runMePath, runMeContent, 'utf8');
      console.log(`Created ${relative(process.cwd(), runMePath)}`);
    }
  } catch (error: any) {
    console.error(`Failed to ensure demo artifacts: ${error.message}`);
  }
}

/**
 * Loads tasks from tasks.json, performing validation checks.
 */
export async function loadTasksFromFile(): Promise<TaskSpec[] | null> {
  const tasksPath = join(process.cwd(), 'tasks.json');

  if (!(await pathExists(tasksPath))) {
    return null;
  }

  try {
    const raw = await readFile(tasksPath, 'utf8');
    const parsed = JSON.parse(raw);

    if (!Array.isArray(parsed)) {
      throw new Error('tasks.json must contain an array of task objects.');
    }

    for (const item of parsed) {
      validateTaskSpec(item);
    }

    return parsed as TaskSpec[];
  } catch (error: any) {
    console.error(`Failed to load or validate tasks.json: ${error.message}`);
    throw error;
  }
}

/**
 * Maps task dependencies to titles and expands expectations.
 */
export function normalizeTasks(taskList: TaskSpec[]): TaskSpec[] {
  const idToTitle = new Map<string, string>();

  for (const task of taskList) {
    if (task.id) {
      idToTitle.set(task.id, task.title);
    }
  }

  return taskList.map((task) => {
    const normalizedDependsOn = task.dependsOn?.map((dep) => idToTitle.get(dep) ?? dep);
    const description = task.expected_output
      ? `${task.description}\n\nExpected output: ${task.expected_output}`
      : task.description;

    return {
      ...task,
      dependsOn: normalizedDependsOn,
      description,
    };
  });
}

/**
 * Injects Ponytail necessity sweep tasks immediately after any developer task,
 * and updates dependency routing accordingly.
 */
export function injectPonytailTasks(tasks: TaskSpec[], ponytailEnabled: boolean): TaskSpec[] {
  if (!ponytailEnabled) {
    return tasks;
  }

  const result: TaskSpec[] = [];
  const dependencyMap = new Map<string, string>();

  for (const task of tasks) {
    const originalId = task.id || `task_${Math.random().toString(36).substring(2, 9)}`;
    const currentTask = { ...task, id: originalId };

    if (currentTask.dependsOn) {
      currentTask.dependsOn = currentTask.dependsOn.map(dep => dependencyMap.get(dep) ?? dep);
    }

    result.push(currentTask);

    if (currentTask.assignee === 'developer') {
      const ponytailTaskId = `${originalId}_ponytail`;
      
      dependencyMap.set(originalId, ponytailTaskId);
      dependencyMap.set(currentTask.title, `Ponytail Necessity Sweep (${currentTask.title})`);

      result.push({
        id: ponytailTaskId,
        title: `Ponytail Necessity Sweep (${currentTask.title})`,
        description: `Perform a code necessity sweep on the implementation. Read the requirements/specifications and examine the code files modified or created by the developer in the task: "${currentTask.title}".
For each function, block, or non-trivial line, ask a single yes/no necessity check against the current task requirement: "Is this line/block required to satisfy the stated requirement, or is it speculative/redundant/dead code?"
Strip or flag anything answered "no" — auto-remove clearly unnecessary lines (unused imports, redundant checks, speculative abstractions not requested).
Do this as a single batched pass per code file.
Output a "## Removed for necessity" note listing what was cut and why, for the user to review.`,
        assignee: 'ponytail',
        dependsOn: [originalId],
      });
    }
  }

  return result;
}

