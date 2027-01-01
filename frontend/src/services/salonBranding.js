import api from './api';
import useAuthStore from '../store/useAuthStore';
import useOwnerSalonStore, { activeSalonId } from '../store/useOwnerSalonStore';
import { accountOf } from '../utils/bookingUtils';
import { photoMime, photoName, photoProblem } from '../utils/salonApplication';

export async function saveBrandImage(ownerId, branchId, kind, asset) {
  const current = () => ownerId && accountOf(useAuthStore.getState()) === ownerId &&
    branchId && activeSalonId(useOwnerSalonStore.getState()) === branchId;
  const { token } = useAuthStore.getState();
  if (!current() || !token || !['cover', 'logo'].includes(kind)) throw new Error('Choose your salon again.');
  const url = '/api/owner/salon/' + branchId + '/' + kind;
  const headers = { Authorization: 'Bearer ' + token };
  let response;
  if (asset) {
    const problem = photoProblem(asset);
    if (problem) throw new Error(problem);
    const form = new FormData();
    form.append('photo', { uri: asset.uri, type: photoMime(asset), name: photoName(asset) });
    response = await api.put(url, form, {
      timeout: 45000, headers: { ...headers, 'Content-Type': 'multipart/form-data' },
    });
  } else {
    response = await api.delete(url, { headers });
  }
  const saved = response.data?.data;
  if (!current() || !response.data?.success || saved?.branchId !== branchId || saved.kind !== kind ||
      (asset ? !saved.url?.startsWith('https://') : saved.url !== null)) {
    throw new Error('Could not confirm the change. Refresh the salon.');
  }
}
