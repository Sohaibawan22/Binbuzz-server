const http = require('http');

function postJson(url, data) {
  return new Promise((resolve, reject) => {
    const postData = JSON.stringify(data);
    const urlObj = new URL(url);
    const options = {
      hostname: urlObj.hostname,
      port: urlObj.port,
      path: urlObj.pathname,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(postData)
      }
    };

    const req = http.request(options, (res) => {
      let responseBody = '';
      res.on('data', (chunk) => responseBody += chunk);
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, data: JSON.parse(responseBody) });
        } catch (e) {
          reject(new Error(`Failed to parse response: ${responseBody}`));
        }
      });
    });

    req.on('error', reject);
    req.write(postData);
    req.end();
  });
}

async function testCreateSector() {
  const API_BASE_URL = 'http://localhost:5000/api';
  const testName = 'Test Sector ' + Date.now();
  const testCoords = [
    { lat: 32.58, lng: 71.57 },
    { lat: 32.59, lng: 71.57 },
    { lat: 32.59, lng: 71.58 },
    { lat: 32.58, lng: 71.58 }
  ];

  try {
    console.log(`Creating sector: ${testName}`);
    const result = await postJson(`${API_BASE_URL}/sectors`, {
      name: testName,
      boundaryCoords: testCoords
    });
    console.log('Result Status:', result.status);
    console.log('Result Data:', result.data);
  } catch (err) {
    console.error('Test Failed:', err.message);
  }
}

testCreateSector();
