// The customer's saved card stays on this phone, in the encrypted store, one per account.
// The CVV is never saved.
import * as SecureStore from 'expo-secure-store';

const keyFor = account => 'savedCard.' + String(account).replace(/[^A-Za-z0-9._-]/g, '');

export async function readCard(account) {
  if (!account) return null;
  try {
    const card = JSON.parse(await SecureStore.getItemAsync(keyFor(account)));
    return card?.cardNumber ? card : null;
  } catch {
    return null;
  }
}

export const saveCard = (account, { cardholder, cardNumber, expiry }) =>
  SecureStore.setItemAsync(keyFor(account), JSON.stringify({ cardholder, cardNumber, expiry }));

export const forgetCard = account => SecureStore.deleteItemAsync(keyFor(account));
