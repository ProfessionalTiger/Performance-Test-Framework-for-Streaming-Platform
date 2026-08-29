import http from 'k6/http';
import { group, check, sleep } from 'k6';
import { SharedArray } from 'k6/data';
import papaparse from 'https://jslib.k6.io/papaparse/5.1.1/index.js';
import tempo from 'https://jslib.k6.io/http-instrumentation-tempo/1.0.0/index.js';
import pyroscope from 'https://jslib.k6.io/http-instrumentation-pyroscope/1.0.1/index.js';

// ============================================================================
// 0. DYNAMIC CSV DATA PARSING
// ============================================================================
// SharedArray loads users.csv into memory once across all distributed VUs.
// Expects CSV headers: username,password OR phone_number,password
const csvData = new SharedArray('user_credentials', function () {
    const fileData = open('./users.csv');
    return papaparse.parse(fileData, { header: true, skipEmptyLines: true }).data;
});

// Helper function to safely fetch a user sequentially by VU ID
function getUserCredential() {
    const userIndex = (__VU - 1) % csvData.length;
    return csvData[userIndex];
}

// ============================================================================
// 1. CONFIGURATION: LOAD PROFILE + PERSONA SELECTION
// ============================================================================
const LOAD_PROFILES = {
    single: {
        executor: 'shared-iterations',
        vus: 1,
        iterations: 1,
    },
    smoke: {
        executor: 'constant-vus',
        vus: 1,
        duration: '1m',
        gracefulStop: '0s',
    },
    baseline: {
        executor: 'ramping-vus',
        startVUs: 1,
        stages: [
            { duration: '2m', target: 50 },
            { duration: '5m', target: 50 },
            { duration: '2m', target: 0 },
        ],
    },
    load: {
        executor: 'ramping-vus',
        startVUs: 1,
        stages: [
            { duration: '5m', target: 500 },
            { duration: '10m', target: 500 },
            { duration: '5m', target: 0 },
        ],
    },
    stress: {
        executor: 'ramping-vus',
        startVUs: 1,
        stages: [
            { duration: '5m', target: 1000 },
            { duration: '5m', target: 2500 },
            { duration: '10m', target: 5000 },
            { duration: '10m', target: 5000 },
            { duration: '5m', target: 0 },
        ],
    },
    spike: {
        executor: 'ramping-vus',
        startVUs: 1,
        stages: [
            { duration: '30s', target: 1 },
            { duration: '10s', target: 3000 },
            { duration: '3m', target: 3000 },
            { duration: '10s', target: 1 },
            { duration: '1m', target: 1 },
            { duration: '30s', target: 0 },
        ],
    },
};

const PERSONA_EXECS = {
    normalVOD: 'normalVODOnlyPersona',
    liveSports: 'liveSportsOnlyPersona',
    guest: 'guestOnlyPersona',
};
const DEFAULT_PERSONA_EXEC = 'mixedTrafficPersona';

function selectScenarios() {
    const profileName = __ENV.PROFILE || 'smoke';
    const profile = LOAD_PROFILES[profileName];

    if (!profile) {
        throw new Error(
            `Unknown PROFILE "${profileName}". Valid values: ${Object.keys(LOAD_PROFILES).join(', ')}`
        );
    }

    const personaName = __ENV.PERSONA;
    let execFn = DEFAULT_PERSONA_EXEC;

    if (personaName) {
        if (!PERSONA_EXECS[personaName]) {
            throw new Error(
                `Unknown PERSONA "${personaName}". Valid values: ${Object.keys(PERSONA_EXECS).join(', ')}`
            );
        }
        execFn = PERSONA_EXECS[personaName];
    }

    const scenarioKey = `${profileName}_${personaName || 'mixed'}`;
    return {
        [scenarioKey]: Object.assign({}, profile, { exec: execFn }),
    };
}

export const options = {
    thresholds: {
        http_req_failed: ['rate<0.01'],
        http_req_duration: ['p(95)<2000'],
    },
    scenarios: selectScenarios(),
};

tempo.instrumentHTTP({ propagator: 'w3c' });
pyroscope.instrumentHTTP();

// ============================================================================
// 2. FEATURE FUNCTIONS
// ============================================================================
const BASE_URL = 'https://myco.io';
const LOGIN_ACTION_HASH = '25e1b108f109a90f8362f2a9b8b5887da48a1bd3';

function safeJson(res) {
    try {
        return res.json();
    } catch (e) {
        return null;
    }
}

export function loginFeature(user) {
    let authHeaders = null;

    group('Feature: Login', function () {
        // Step 1: Pre-flight request to establish cookie store and grab CSRF token
        const initialRes = http.get(`${BASE_URL}/`);
        
        const jar = http.cookieJar();
        const cookies = jar.cookiesForURL(BASE_URL);
        
        // NextAuth stores token as __Host-next-auth.csrf-token cookie
        const csrfCookieObj = cookies['__Host-next-auth.csrf-token'];
        const csrfCookie = (csrfCookieObj && csrfCookieObj.length > 0) ? csrfCookieObj[0] : '';
        const csrfToken = csrfCookie.split('%7C')[0] || '';

        // Step 2: Server Action payload format
        const payload = JSON.stringify([
            {
                identifier: user.phone_number || user.identifier || user.username,
                password: user.password,
            }
        ]);

        const params = {
            headers: {
                'accept': 'text/x-component',
                'content-type': 'text/plain;charset=UTF-8',
                'next-action': LOGIN_ACTION_HASH,
                'next-url': '/',
                'origin': BASE_URL,
                'referer': `${BASE_URL}/`,
                'X-CSRF-Token': csrfToken,
            },
            redirects: 0, 
        };

        const res = http.post(`${BASE_URL}/`, payload, params);

        // Debug logging for non-200 or RSC action failures
        if (res.status !== 200 || res.body.includes('digest')) {
            const userRef = user ? (user.phone_number || user.identifier || user.username) : 'undefined';
            console.error(`VU ${__VU} [User: ${userRef}] Failed! Code: ${res.status}`);
            if (res.body) {
                console.error(`Response Snippet: ${res.body.substring(0, 200)}`);
            }
        }

        const isSuccess = check(res, {
            'login HTTP status is 200': (r) => r.status === 200,
            'no server action digest error': (r) => !r.body || !r.body.includes('digest'),
        });

        if (isSuccess) {
            authHeaders = {
                'Cookie': res.headers['Set-Cookie'] || '',
            };
        }
    });

    return authHeaders;
}

export function logoutFeature(headers = {}) {
    group('Feature: Logout', function () {
        const params = {
            headers: Object.assign({
                'accept': '*/*',
                'accept-language': 'en-US,en;q=0.9',
                'cache-control': 'no-cache',
                'next-router-state-tree': '%5B%22%22%2C%7B%22children%22%3A%5B%22__PAGE__%22%2C%7B%7D%5D%7D%2Cnull%2Cnull%2Ctrue%5D',
                'next-url': '/',
                'pragma': 'no-cache', // Fixed missing single quotes around no-cache
                'priority': 'u=1, i',
                'referer': `${BASE_URL}/`,
                'rsc': '1',
                'sec-ch-ua': '"Not=A?Brand";v="99", "Google Chrome";v="151", "Chromium";v="151"',
                'sec-ch-ua-mobile': '?0',
                'sec-ch-ua-platform': '"Windows"',
                'sec-fetch-dest': 'empty',
                'sec-fetch-mode': 'cors',
                'sec-fetch-site': 'same-origin',
                'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/151.0.0.0 Safari/537.36',
            }, headers),
        };

        const res = http.get(`${BASE_URL}/logout?_rsc=9ehs5`, params);

        check(res, {
            'logout status is 200': (r) => r.status === 200,
        });
    });
}

export function searchFeature(searchQuery, headers = {}) {
    group('Feature: Search', function () {
        const res = http.get(
            http.url`${BASE_URL}/search?value=${encodeURIComponent(searchQuery)}&_rsc=9ehs5`,
            { headers }
        );

        check(res, {
            'search status is 200': (r) => r.status === 200,
        });
    });
}

export function vodPlaybackFeature(headers = {}) {
    group('Feature: VOD Playback', function () {
        const videoUrl = `${BASE_URL}/videohome/683074438dfcfbbcde5c20d6`;
        const res = http.get(`${videoUrl}?_rsc=lof2d`, { headers });

        check(res, {
            'video home page loaded': (r) => r.status === 200,
            'video home response is non-empty': (r) => r.body && r.body.length > 0,
        });
    });
}

export function liveStreamFeature(headers = {}) {
    let streamUrl = null;

    group('Feature: Live Stream', function () {
        const videoId = '685bab0f8593d91eb46a15be';

        const res = http.get(`${BASE_URL}/api/video-meta/${videoId}`, {
            headers,
            tags: { name: 'GET /api/video-meta' },
        });

        const metadataOK = check(res, {
            'video metadata status is 200': (r) => r.status === 200,
            'metadata success': (r) => r.status === 200 && r.json('success') === true,
        });

        if (!metadataOK) return;

        streamUrl = res.json('data.0.videoPath');

        check(res, {
            'live stream URL returned': () =>
                typeof streamUrl === 'string' && streamUrl.includes('.m3u8'),
        });
    });

    return streamUrl;
}

// ============================================================================
// 3. USER PERSONAS
// ============================================================================

function normalVODUserPersona(user) {
    const authHeaders = loginFeature(user) || {};
    sleep(1);
    searchFeature('Landa Bazar', authHeaders);
    sleep(2);
    vodPlaybackFeature(authHeaders);
    sleep(5);
    logoutFeature(authHeaders);
    sleep(1);
}

function liveSportsUserPersona(user) {
    const authHeaders = loginFeature(user) || {};
    sleep(1);
    liveStreamFeature(authHeaders);
    sleep(10);
    logoutFeature(authHeaders);
    sleep(1);
}

function guestUserPersona() {
    group('Persona: Guest User', function () {
        sleep(1);
        searchFeature('Landa Bazar');
        sleep(2);
        liveStreamFeature();
        sleep(10);
    });
}

// ============================================================================
// 4. SCENARIO ENTRYPOINTS
// ============================================================================

export function mixedTrafficPersona() {
    const rand = Math.random();

    if (rand < 0.5) {
        // 50% Traffic (0.0 to 0.499...)
        normalVODUserPersona(getUserCredential());
    } else if (rand < 0.8) {
        // 30% Traffic (0.5 to 0.799...)
        liveSportsUserPersona(getUserCredential());
    } else {
        // 20% Traffic (0.8 to 0.999...)
        guestUserPersona();
    }
}

export function normalVODOnlyPersona() {
    normalVODUserPersona(getUserCredential());
}

export function liveSportsOnlyPersona() {
    liveSportsUserPersona(getUserCredential());
}

export function guestOnlyPersona() {
    guestUserPersona();
}
