const http = require('http');

function fetchJson(url) {
  return new Promise((resolve, reject) => {
    http.get(url, (res) => {
      let data = '';
      res.on('data', (chunk) => data += chunk);
      res.on('end', () => {
        try {
          resolve(JSON.parse(data));
        } catch (e) {
          reject(e);
        }
      });
    }).on('error', reject);
  });
}

async function testApi() {
  const API_BASE_URL = 'http://localhost:5000/api';
  try {
    const health = await fetchJson(`${API_BASE_URL}/health`);
    console.log('Health Check:', health);

    const sectors = await fetchJson(`${API_BASE_URL}/sectors`);
    console.log('Sectors Count:', sectors.data?.length);

    if (sectors.data?.length > 0) {
      const sector = sectors.data[0];
      console.log('Testing Geofence Bins for sector:', sector.name, sector._id);
      const bins = await fetchJson(`${API_BASE_URL}/geofence/sector/${sector._id}/bins`);
      console.log('Bins in Geofence:', bins.data?.length || bins.length);
    }
  } catch (err) {
    console.error('API Test Failed:', err.message);
  }
}

testApi();
