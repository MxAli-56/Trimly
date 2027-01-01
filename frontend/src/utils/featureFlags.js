// Metro development sessions include salon registration for team testing.
// Dated discounts ship by default. Older deployments can pause writes explicitly.
const development = typeof __DEV__ !== 'undefined' && __DEV__ === true;
const enabled = (process.env.EXPO_PUBLIC_M5_FEATURES || '').split(',').map(v => v.trim());
export const supports = name => name === 'discountApplication'
  ? process.env.EXPO_PUBLIC_DISABLE_OWNER_DISCOUNTS !== 'true'
  : (development && name === 'salonOnboarding') || enabled.includes(name);
