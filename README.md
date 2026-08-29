# k6 Performance Test - Myco Smoke Workload

This repository contains a k6 performance test suite for the Myco streaming platform. The test simulates realistic user behavior patterns across multiple load profiles and user personas.

## Overview

The `K6_Performance_Script_main.js` script performs comprehensive performance testing on the Myco streaming application by:

- Simulating multiple user personas with different usage patterns
- Testing critical features: Login, Search, VOD Playback, and Live Stream
- Supporting various load profiles from smoke tests to stress tests
- Using CSV-based user credentials for distributed load simulation
- Collecting performance metrics with instrumentation for Tempo and Pyroscope
- Enforcing performance thresholds for HTTP response times and failure rates

## End-to-End Test Scenario Logic

This automated test simulates how the Myco streaming platform performs under real-world usage. Instead of sending artificial traffic to a single page, it replicates actual human behavior:

- **Logging In** - Authenticated user flows with CSRF token handling via NextAuth
- **Searching** - Users discovering content by querying the search API
- **Playing Videos** - VOD (Video-on-Demand) playback scenarios
- **Watching Live Sports** - Live stream scenarios with metadata fetching
- **Browsing as Guest** - Unauthenticated users accessing content

This ensures the platform stays fast and stable when real users flood the site.

## Architecture & Implementation

### Modular Function Architecture

The script is organized into four distinct layers:

1. **Test Scenarios (selectScenarios)**: Handles execution profiles ranging from 1 VU smoke runs to 5,000 VU stress/load profiles
2. **Personas (mixedTrafficPersona, normalVODOnlyPersona, etc.)**: Models realistic traffic mixes (50% VOD Users, 30% Live Sports Viewers, 20% Guest Browsers)
3. **Business Actions (loginFeature, searchFeature, vodPlaybackFeature, liveStreamFeature)**: Encapsulates reusable user operations and step logic
4. **API/HTTP Layer**: Manages low-level Next.js React Server Component (RSC) requests, NextAuth dynamic CSRF tokens (`__Host-next-auth.csrf-token`), and custom headers (`next-action`)

### Key Features

- **Separation of Concerns**: Keep user journeys (what users do) separate from load profiles (how many users and at what rate), allowing smoke, load, stress, and soak tests to reuse identical user behaviors
- **Native k6 Scenarios**: Dynamic scenario selection driven by environment variables, enabling automatic pod-level execution management across distributed Kubernetes runs
- **Seamless Distributed Scaling**: The structured functions remain unchanged whether executing 1 VU locally or scaling across distributed load generators to 100,000+ VUs

### Implementation Workflow

#### Smoke Test Target
Validates end-to-end user journeys for a single VU with `PROFILE=smoke`:

- **Registered User - VOD Flow**: Fetches dynamic CSRF token → Executes Next.js Server Action login → Searches content → Calls VOD API → Logout
- **Registered User - Live Stream Flow**: Authenticates user → Fetches video metadata from `/api/video-meta/` → Validates `.m3u8` stream playback URL → Logout
- **Unregistered/Guest User Flow**: Executes search and stream playback without session cookies

#### Scale Out
Expands execution scenarios targeting high-concurrency milestones (10K, 50K, 100K VUs) using the identical underlying action codebase by supplying environment flags like `PROFILE=load` or `PROFILE=stress`.

## Prerequisites

### Required Software

- **k6** (v0.47.0 or later)
  - [Installation Guide](https://k6.io/docs/getting-started/installation/)
  
### Dependencies (Loaded from CDN)

The script automatically loads the following libraries:

- **papaparse** - CSV parsing library
- **http-instrumentation-tempo** - Distributed tracing instrumentation
- **http-instrumentation-pyroscope** - Continuous profiling instrumentation

## Setup

### 1. Install k6

```bash
# Windows (using Chocolatey)
choco install k6

# Or download directly from https://k6.io/docs/getting-started/installation/
```

### 2. Prepare User Credentials

Create a `users.csv` file in the same directory as the test script with the following format:

```csv
username,password
user1@example.com,password123
user2@example.com,password456
user3@example.com,password789
```

**Supported columns:**
- `username` - User's email or username
- `phone_number` - Alternative to username (phone-based login)
- `identifier` - Generic identifier field
- `password` - User's password

The script will cycle through the CSV data based on Virtual User (VU) IDs. Each VU will be assigned a user sequentially: VU 1 → User 1, VU 2 → User 2, VU 1 (again) → User 1, etc.

### 3. Update Target URL

The test is configured to run against `https://myco.io`. To use a different endpoint, modify the `BASE_URL` constant in the script:

```javascript
const BASE_URL = 'https://your-target-url.com';
```

## Comprehensive Command Reference

This section provides all available commands for running different test scenarios. Follow the instructions below to execute tests based on your needs.

### Single Iteration Tests (Smoke Test - 1 VU with 1 Iteration)

```bash
# Default mixed traffic (50% VOD, 30% Live Sports, 20% Guest)
k6 run -e PROFILE=single K6_Performance_Script_main.js

# Normal VOD only
k6 run -e PROFILE=single -e PERSONA=normalVOD K6_Performance_Script_main.js

# Live Sports only
k6 run -e PROFILE=single -e PERSONA=liveSports K6_Performance_Script_main.js

# Guest users only
k6 run -e PROFILE=single -e PERSONA=guest K6_Performance_Script_main.js
```

### Smoke Tests (1 VU with Multiple Iterations for 1 minute)

```bash
# Default mixed traffic (50% VOD, 30% Live Sports, 20% Guest)
k6 run -e PROFILE=smoke K6_Performance_Script_main.js

# Live Sports only
k6 run -e PROFILE=smoke -e PERSONA=liveSports K6_Performance_Script_main.js

# Normal VOD only
k6 run -e PROFILE=smoke -e PERSONA=normalVOD K6_Performance_Script_main.js

# Guest users only
k6 run -e PROFILE=smoke -e PERSONA=guest K6_Performance_Script_main.js
```

### Baseline Tests (Ramp from 1 to 50 VUs over 9 minutes)

```bash
# Default mixed traffic
k6 run -e PROFILE=baseline K6_Performance_Script_main.js

# Live Sports only
k6 run -e PROFILE=baseline -e PERSONA=liveSports K6_Performance_Script_main.js

# Normal VOD only
k6 run -e PROFILE=baseline -e PERSONA=normalVOD K6_Performance_Script_main.js

# Guest users only
k6 run -e PROFILE=baseline -e PERSONA=guest K6_Performance_Script_main.js
```

### Load Tests (Ramp from 1 to 500 VUs over 20 minutes)

```bash
# Default mixed traffic
k6 run -e PROFILE=load K6_Performance_Script_main.js

# Live Sports only
k6 run -e PROFILE=load -e PERSONA=liveSports K6_Performance_Script_main.js

# Normal VOD only
k6 run -e PROFILE=load -e PERSONA=normalVOD K6_Performance_Script_main.js

# Guest users only
k6 run -e PROFILE=load -e PERSONA=guest K6_Performance_Script_main.js
```

### Stress Tests (Ramp up to 5,000 VUs over 35 minutes)

```bash
# Default mixed traffic
k6 run -e PROFILE=stress K6_Performance_Script_main.js

# Live Sports only
k6 run -e PROFILE=stress -e PERSONA=liveSports K6_Performance_Script_main.js
```

### Spike Tests (Sudden spike to 3,000 VUs over 6 minutes)

```bash
# Default mixed traffic
k6 run -e PROFILE=spike K6_Performance_Script_main.js

# Live Sports only
k6 run -e PROFILE=spike -e PERSONA=liveSports K6_Performance_Script_main.js
```

## Running Tests

All the specific commands for different test types are provided in the **Comprehensive Command Reference** section above. Choose the appropriate command based on your testing needs.

### Output Options

To save results for analysis:

```bash
# Save results to JSON format
k6 run --out json=results.json K6_Performance_Script_main.js

# Save results to CSV format
k6 run --out csv=results.csv K6_Performance_Script_main.js

# Combine with any profile and persona
k6 run -e PROFILE=load --out json=load_results.json K6_Performance_Script_main.js
```

## Load Profiles

The script includes six predefined load profiles:

### 0. **Single** (1 VU with 1 Iteration)
- **VUs:** 1
- **Iterations:** 1
- **Purpose:** Test a single complete user journey end-to-end
- **Command:** `k6 run -e PROFILE=single K6_Performance_Script_main.js`

### 1. **Smoke** (Default)
- **VUs:** 1
- **Duration:** 1 minute
- **Purpose:** Quick validation that the test runs without errors
- **Command:** `k6 run -e PROFILE=smoke K6_Performance_Script_main.js`

### 2. **Baseline**
- **VUs:** Ramps from 1 to 50
- **Duration:** 9 minutes total (2m ramp-up, 5m sustain, 2m ramp-down)
- **Purpose:** Establish baseline performance metrics
- **Command:** `k6 run -e PROFILE=baseline K6_Performance_Script_main.js`

### 3. **Load**
- **VUs:** Ramps from 1 to 500
- **Duration:** 20 minutes total (5m ramp-up, 10m sustain, 5m ramp-down)
- **Purpose:** Assess performance under typical production load
- **Command:** `k6 run -e PROFILE=load K6_Performance_Script_main.js`

### 4. **Stress**
- **VUs:** Ramps from 1 to 5,000
- **Duration:** 35 minutes total
- **Stages:**
  - 5 min: ramp to 1,000 VUs
  - 5 min: sustain at 1,000 VUs
  - 10 min: ramp to 5,000 VUs
  - 10 min: sustain at 5,000 VUs
  - 5 min: ramp down to 0
- **Purpose:** Identify system breaking points and bottlenecks
- **Command:** `k6 run -e PROFILE=stress K6_Performance_Script_main.js`

### 5. **Spike**
- **VUs:** Sudden spike to 3,000
- **Duration:** 6 minutes total
- **Stages:**
  - 30 sec: ramp to 1 VU (warm-up)
  - 10 sec: sudden spike to 3,000 VUs
  - 3 min: sustain at 3,000 VUs
  - 10 sec: sudden drop to 1 VU
  - 1 min: cool-down
  - 30 sec: ramp to 0
- **Purpose:** Test system resilience to sudden traffic spikes
- **Command:** `k6 run -e PROFILE=spike K6_Performance_Script_main.js`

## User Personas

Each persona simulates a different user behavior pattern:

### 1. **Mixed Traffic** (Default)
Represents a realistic mix of all user types:
- **50%** Normal VOD users
- **30%** Live sports users
- **20%** Guest users

### 2. **Normal VOD Only**
Authenticated users watching video-on-demand content:
1. Login
2. Wait 1 second
3. Search for "Landa Bazar"
4. Wait 2 seconds
5. Load VOD playback page
6. Wait 5 seconds
7. Logout

### 3. **Live Sports Only**
Authenticated users watching live streams:
1. Login
2. Wait 1 second
3. Fetch live stream metadata
4. Wait 10 seconds
5. Logout

### 4. **Guest Only**
Unauthenticated users browsing content:
1. Wait 1 second
2. Search for "Landa Bazar"
3. Wait 2 seconds
4. Access live stream (without authentication)
5. Wait 10 seconds

## Features Tested

### Login
- Establishes session cookies and retrieves CSRF tokens
- Submits credentials via Next.js Server Action
- Validates authentication success

### Search
- Performs content search with query parameters
- Validates response status

### VOD Playback
- Loads video metadata and playback page
- Ensures video data is returned

### Logout
- Clears session cookies
- Validates logout success

### Live Stream
- Retrieves live stream metadata
- Extracts streaming URL (.m3u8)

## Performance Thresholds

The following performance thresholds are enforced and will cause the test to fail if not met:

```javascript
thresholds: {
    http_req_failed: ['rate<0.01'],        // Error rate < 1%
    http_req_duration: ['p(95)<2000'],     // 95th percentile response time < 2 seconds
}
```

| Metric | Threshold | Description |
|--------|-----------|-------------|
| HTTP Request Failure Rate | < 1% | No more than 1% of requests should fail |
| p95 Response Time | < 2 seconds | 95% of requests should complete within 2 seconds |

## Instrumentation

### Tempo (Distributed Tracing)
- **Purpose:** Traces requests through distributed systems
- **Propagator:** W3C trace context standard
- **Output:** Can be exported to Grafana Tempo

### Pyroscope (Continuous Profiling)
- **Purpose:** Profiles CPU and memory usage during tests
- **Output:** Can be exported to Grafana Pyroscope

## Output and Results

### Console Output
During test execution, k6 displays:
- Current VU count and iteration status
- Real-time performance metrics
- Pass/fail status for checks
- Errors and warnings

### Detailed Results
View aggregated results after test completion:

```bash
# JSON output for programmatic analysis
k6 run --out json=results.json K6_Performance_Script_main.js

# CSV output for spreadsheet analysis
k6 run --out csv=results.csv K6_Performance_Script_main.js
```

### Key Metrics Reported
- `http_reqs` - Total HTTP requests
- `http_req_duration` - Response time (min, avg, max, p90, p95, p99)
- `http_req_failed` - Number of failed requests
- `http_req_sending` - Time spent sending request
- `http_req_waiting` - Time spent waiting for response (TTFB)
- `http_req_receiving` - Time spent receiving response
- `iteration_duration` - Total time per iteration
- `iterations` - Total iterations completed

## Troubleshooting

### Issue: "Unknown PROFILE" Error
**Solution:** Ensure the profile name is one of: `single`, `smoke`, `baseline`, `load`, `stress`, or `spike`.

```bash
k6 run -e PROFILE=baseline K6_Performance_Script_main.js
```

### Issue: "Unknown PERSONA" Error
**Solution:** Use one of: `normalVOD`, `liveSports`, or `guest`.

```bash
k6 run -e PERSONA=normalVOD K6_Performance_Script_main.js
```

### Issue: Authentication Failures
**Possible Causes:**
- Invalid credentials in `users.csv`
- Target URL is incorrect or unreachable
- CSRF token retrieval failed
- Session cookies not being set properly

**Solutions:**
- Verify credentials are correct and account is active
- Test URL connectivity: `curl https://myco.io`
- Check network conditions and firewall rules
- Review error logs for detailed response messages

### Issue: High Failure Rates
**Possible Causes:**
- System is overloaded
- Database connection limits reached
- Network latency is too high
- Backend services are down

**Solutions:**
- Reduce load profile (use lower VU count)
- Increase ramp-up duration to distribute load gradually
- Check backend service health and logs
- Monitor system resources (CPU, memory, disk)

## Performance Optimization Tips

1. **Incremental Load Testing**
   - Start with smoke test → baseline → load → stress
   - Identify breaking points gradually

2. **Monitor System Resources**
   - Watch CPU, memory, and disk usage
   - Monitor network throughput and latency

3. **Use Think Time**
   - The test includes `sleep()` calls to simulate user think time
   - Adjust these values to match real user behavior

4. **Run from Multiple Locations**
   - Use k6 Cloud for geographically distributed tests
   - Simulates real-world user distribution

5. **Baseline Comparison**
   - Run baseline tests regularly
   - Track performance trends over time

## Example Test Scenarios

### Scenario 1: Daily Sanity Check
```bash
k6 run -e PROFILE=smoke K6_Performance_Script_main.js
```

### Scenario 2: Pre-Deployment Validation
```bash
k6 run -e PROFILE=baseline -e PERSONA=mixedTraffic K6_Performance_Script_main.js
```

### Scenario 3: Capacity Planning
```bash
k6 run -e PROFILE=load --out csv=load_test_results.csv K6_Performance_Script_main.js
```

### Scenario 4: Stress Testing (Identify Breaking Point)
```bash
k6 run -e PROFILE=stress --out json=stress_results.json K6_Performance_Script_main.js
```

### Scenario 5: Spike Response Testing
```bash
k6 run -e PROFILE=spike K6_Performance_Script_main.js
```

## Advanced Usage

### Custom Load Profile
To create a custom load profile, add it to the `LOAD_PROFILES` object:

```javascript
const LOAD_PROFILES = {
    myCustom: {
        executor: 'ramping-vus',
        startVUs: 1,
        stages: [
            { duration: '1m', target: 100 },
            { duration: '5m', target: 100 },
            { duration: '1m', target: 0 },
        ],
    },
    // ... other profiles
};
```

Then run with: `k6 run -e PROFILE=myCustom K6_Performance_Script_main.js`

### Custom Checks
Modify the `check()` functions to add custom validation logic for your specific requirements.

### Extending Personas
Add new personas by defining a function and adding it to `PERSONA_EXECS`.

## Additional Resources

- [k6 Documentation](https://k6.io/docs/)
- [k6 API Reference](https://k6.io/docs/javascript-api/)
- [HTTP Requests Guide](https://k6.io/docs/using-k6/http-requests/)
- [Checks and Thresholds](https://k6.io/docs/using-k6/checks/)
- [Virtual Users and Arrival Rates](https://k6.io/docs/using-k6/scenarios/)
- [Tempo Integration](https://k6.io/docs/results-output/real-time/tempo/)
- [Pyroscope Integration](https://k6.io/docs/results-output/real-time/pyroscope/)

## Reference Documentation

For detailed implementation workflows and execution scenarios, refer to:
- **Script_Details_Execution Guide.docx** - Complete guide covering:
  - End-to-End Test Scenario Logic
  - Implementation Workflow (Smoke Test Target, Scale Out)
  - Detailed execution setup and scenarios
  - Command examples for all test types

## Support & Contribution

For issues, questions, or contributions:
1. Review test logs for error messages
2. Check the troubleshooting section above
3. Verify environment configuration
4. Contact the performance testing team

## License

Internal Use Only - Myco Performance Testing
