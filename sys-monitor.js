import os from 'node:os';

function formatBytes(bytes) {
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let value = bytes;
  let index = 0;
  while (value >= 1024 && index < units.length - 1) {
    value /= 1024;
    index += 1;
  }
  return `${value.toFixed(2)} ${units[index]}`;
}

function sampleCpuUsage(intervalMs = 500) {
  const start = os.cpus().map((cpu) => cpu.times);
  return new Promise((resolve) => {
    setTimeout(() => {
      const end = os.cpus().map((cpu) => cpu.times);
      let idleDiff = 0;
      let totalDiff = 0;

      for (let i = 0; i < start.length; i += 1) {
        const startTimes = start[i];
        const endTimes = end[i];
        const startTotal = Object.values(startTimes).reduce((sum, value) => sum + value, 0);
        const endTotal = Object.values(endTimes).reduce((sum, value) => sum + value, 0);
        idleDiff += endTimes.idle - startTimes.idle;
        totalDiff += endTotal - startTotal;
      }

      const usage = totalDiff === 0 ? 0 : ((totalDiff - idleDiff) / totalDiff) * 100;
      resolve(usage);
    }, intervalMs);
  });
}

const cpuCount = os.cpus().length;
const totalMemory = os.totalmem();
const freeMemory = os.freemem();
const usedMemory = totalMemory - freeMemory;
const memoryUsage = (usedMemory / totalMemory) * 100;
const cpuUsage = await sampleCpuUsage();

console.log('System Monitor');
console.log('==============');
console.log(`CPU usage: ${cpuUsage.toFixed(1)}% across ${cpuCount} cores`);
console.log(`RAM usage: ${memoryUsage.toFixed(1)}% (${formatBytes(usedMemory)} / ${formatBytes(totalMemory)})`);
console.log(`Platform: ${process.platform} ${process.arch}`);
