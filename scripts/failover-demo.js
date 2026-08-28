const { execSync, spawn } = require('child_process');
const http = require('http');
const path = require('path');

const API_URL = 'http://localhost:8080/api/heavy?load=100000'; // lighter load for continuous ping
const REQ_INTERVAL_MS = 200; // 5 reqs per second
const TEST_DURATION_MS = 20000; // 20s total

console.log('🚀 Starting Zero-Downtime Failover Demo...');
console.log(`Endpoint: ${API_URL}`);
console.log('----------------------------------------------------');

// Ensure we have 3 replicas running
console.log('🔄 Scaling backend to 3 replicas for failover test...');
execSync('docker compose -p challenge-2-system-design up -d --scale status-service=3', {
  stdio: 'ignore',
  cwd: path.resolve(__dirname, '..')
});

// Wait for them to be healthy
console.log('🕒 Waiting 10s for new containers to become healthy...');
execSync('node -e "setTimeout(() => process.exit(0), 10000)"');

console.log('\n🔫 Starting continuous traffic (5 req/sec)...');

let requestCount = 0;
let errorCount = 0;
const timeline = [];
const startTestTime = Date.now();

// Function to make a single request
const makeRequest = () => {
  const reqStart = Date.now();
  
  http.get(API_URL, (res) => {
    let data = '';
    res.on('data', chunk => data += chunk);
    res.on('end', () => {
      const latency = Date.now() - reqStart;
      const status = res.statusCode;
      
      let servedBy = 'unknown';
      try {
        const parsed = JSON.parse(data);
        servedBy = parsed.servedBy;
      } catch (e) {}

      const timeOffset = ((Date.now() - startTestTime) / 1000).toFixed(1);
      const logLine = `[T+${timeOffset}s] Status: ${status} | Latency: ${latency}ms | Node: ${servedBy}`;
      
      if (status !== 200) errorCount++;
      
      timeline.push(logLine);
      console.log(logLine);
    });
  }).on('error', (err) => {
    const latency = Date.now() - reqStart;
    const timeOffset = ((Date.now() - startTestTime) / 1000).toFixed(1);
    const logLine = `[T+${timeOffset}s] ❌ ERROR: ${err.message} | Latency: ${latency}ms`;
    errorCount++;
    timeline.push(logLine);
    console.log(logLine);
  });
};

// Interval to fire requests
const intervalId = setInterval(makeRequest, REQ_INTERVAL_MS);

// Plan the assassination at T+5s
setTimeout(() => {
  console.log('\n====================================================');
  console.log('💥 ASSASSINATION TRIGGERED: Killing one container...');
  console.log('====================================================\n');
  
  // Find a running container
  try {
    const output = execSync('docker ps --filter "name=challenge-2-system-design-status-service" --format "{{.ID}}"').toString().trim();
    const containers = output.split('\n').filter(Boolean);
    if (containers.length > 0) {
      const target = containers[0];
      execSync(`docker kill ${target}`);
      const timeOffset = ((Date.now() - startTestTime) / 1000).toFixed(1);
      const killLog = `[T+${timeOffset}s] 💀 KILLED CONTAINER: ${target}`;
      timeline.push(killLog);
      console.log(killLog);
    }
  } catch (e) {
    console.error('Failed to kill container:', e.message);
  }
}, 5000);

// End the test at T+20s
setTimeout(() => {
  clearInterval(intervalId);
  console.log('\n====================================================');
  console.log('🛑 FAILOVER TEST COMPLETED');
  console.log('====================================================');
  
  console.log(`Total Requests: ${timeline.filter(l => l.includes('Status') || l.includes('ERROR')).length}`);
  console.log(`Total Errors (502/504): ${errorCount}`);
  
  if (errorCount === 0) {
    console.log('✅ SUCCESS: 100% Availability! Zero Downtime achieved during failover.');
  } else {
    console.log('❌ FAILED: Some requests dropped during failover.');
  }
  
  // Restore cluster state
  console.log('\n🧹 Cleaning up... Restoring cluster to 1 replica.');
  execSync('docker compose -p challenge-2-system-design up -d --scale status-service=1', {
    stdio: 'ignore',
    cwd: path.resolve(__dirname, '..')
  });
  console.log('✅ Done!');
}, TEST_DURATION_MS);
