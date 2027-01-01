const test = require('node:test');
const assert = require('node:assert/strict');
const { loader } = require('./support/ui.cjs');

const asset = { uri: 'file:///salon.jpg', mimeType: 'image/jpeg', fileSize: 2000 };

function harness() {
  const requests = [];
  let selected = 'one';
  const respond = async (url, form) => {
    requests.push(url);
    return { data: { success: true, data: {
      branchId: selected, kind: url.split('/').pop(), url: form ? 'https://example.org/photo.jpg' : null,
    } } };
  };
  const load = loader({
    'services/api': { put: respond, delete: url => respond(url) },
    'store/useAuthStore': { getState: () => ({ user: { _id: 'owner' }, token: 'session' }) },
    'store/useOwnerSalonStore': {
      __esModule: true, default: { getState: () => ({ selected }) }, activeSalonId: state => state.selected,
    },
  });
  const { saveBrandImage } = load('services/salonBranding');
  return { save: (kind, photo) => saveBrandImage('owner', 'one', kind, photo),
    requests, switchSalon: () => { selected = 'other'; } };
}

test('cover, logo and reset use the selected salon and separate slots', async () => {
  const h = harness();
  await h.save('cover', asset);
  await h.save('logo', asset);
  await h.save('logo', null);
  assert.deepEqual(h.requests, ['cover', 'logo', 'logo'].map(kind => '/api/owner/salon/one/' + kind));
});

test('invalid images, private slots and a changed salon are rejected before upload', async () => {
  const h = harness();
  await assert.rejects(h.save('cover', { ...asset, fileSize: 6000000 }), /large/);
  await assert.rejects(h.save('cover', { ...asset, mimeType: 'image/gif' }), /JPEG/);
  await assert.rejects(h.save('storefront', asset));
  h.switchSalon();
  await assert.rejects(h.save('logo', asset));
  assert.deepEqual(h.requests, []);
});
