const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const API_URL = 'http://localhost:8080/api/heavy?load=1000000';
const CONNECTIONS = 10;
const DURATION = 10;
const SCALES = [1, 3, 5];

const results = [];

console.log('🚀 Starting Benchmark Test Suite...');
console.log(`Endpoint: ${API_URL}`);
console.log(`Connections: ${CONNECTIONS}, Duration: ${DURATION}s`);
console.log('----------------------------------------------------');

for (const scale of SCALES) {
  console.log(`\n⏳ Scaling backend to ${scale} replicas...`);
  
  // Scale the cluster
  execSync(`docker compose -p challenge-2-system-design up -d --scale status-service=${scale}`, {
    stdio: 'inherit',
    cwd: path.resolve(__dirname, '..')
  });

  // Wait a few seconds for new containers to be healthy
  console.log('🕒 Waiting 15s for new containers to become healthy...');
  execSync('node -e "setTimeout(() => process.exit(0), 15000)"');

  console.log(`\n🔥 Running benchmark for Scale = ${scale}...`);
  try {
    // Run autocannon and get JSON output
    const output = execSync(`npx --yes autocannon -c ${CONNECTIONS} -d ${DURATION} -j "${API_URL}"`, {
      encoding: 'utf-8'
    });
    
    const data = JSON.parse(output);
    results.push({
      scale,
      requests: data.requests.total,
      rps: data.requests.average,
      p50: data.latency.p50,
      p90: data.latency.p90,
      p95: data.latency.p95,
      p99: data.latency.p99,
      errors: data.errors,
      raw: data
    });
    
    console.log(`✅ Scale ${scale} result:`);
    console.log(`   RPS: ${data.requests.average.toFixed(2)} req/s`);
    console.log(`   p95 Latency: ${data.latency.p95} ms`);
    console.log(`   p99 Latency: ${data.latency.p99} ms`);
  } catch (error) {
    console.error(`❌ Benchmark failed for scale ${scale}:`, error.message);
  }
}

console.log('\n====================================================');
console.log('📊 BENCHMARK SUMMARY (MARKDOWN TABLE)');
console.log('====================================================');
console.log('| Replicas | Requests/sec (RPS) | p50 (ms) | p90 (ms) | p95 (ms) | p99 (ms) | Errors |');
console.log('|:---:|:---:|:---:|:---:|:---:|:---:|:---:|');

for (const res of results) {
  console.log(`| ${res.scale} | ${res.rps.toFixed(2)} | ${res.p50} | ${res.p90} | ${res.p95} | ${res.p99} | ${res.errors} |`);
}

// Save raw results
const rawDataPath = path.resolve(__dirname, 'benchmark-results.json');
fs.writeFileSync(rawDataPath, JSON.stringify(results, null, 2));
console.log(`\n💾 Raw results saved to ${rawDataPath}`);

// Scale down to 1 when done
console.log('\n🧹 Cleaning up... Scaling back to 1 replica.');
execSync(`docker compose -p challenge-2-system-design up -d --scale status-service=1`, {
  stdio: 'ignore',
  cwd: path.resolve(__dirname, '..')
});
console.log('✅ Done!');
