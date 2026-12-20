const API_URL = 'https://YOUR-BACKEND.onrender.com'; // set after deploying

function deviceId() {
  let id = localStorage.getItem('ll_device_id');
  if (!id) { id = crypto.randomUUID(); localStorage.setItem('ll_device_id', id); }
  return id;
}

async function api(path, method = 'GET', body) {
  try {
    const res = await fetch(API_URL + path, {
      method,
      headers: { 'Content-Type': 'application/json', 'x-device-id': deviceId() },
      body: body ? JSON.stringify(body) : undefined
    });
    if (!res.ok) throw new Error(res.status);
    return await res.json();
  } catch (e) {
    return null; // offline or server down: app keeps using localStorage
  }
}

const LifeLineSync = {
  saveMedical: d => { localStorage.setItem('ll_medical', JSON.stringify(d)); return api('/api/medical', 'PUT', d); },
  saveContacts: l => { localStorage.setItem('ll_contacts', JSON.stringify(l)); return api('/api/contacts', 'PUT', l); },
  logSOS: (lat, lng, message) => api('/api/sos', 'POST', { lat, lng, message }),
  saveKit: items => { localStorage.setItem('ll_kit', JSON.stringify(items)); return api('/api/kit', 'PUT', items); },
  async loadGuides() {
    const g = await api('/api/guides');
    if (g && g.length) localStorage.setItem('ll_guides', JSON.stringify(g));
    return g || JSON.parse(localStorage.getItem('ll_guides') || '[]');
  },
  deleteMyData: () => api('/api/me', 'DELETE')
};