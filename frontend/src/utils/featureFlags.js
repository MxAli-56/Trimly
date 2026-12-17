// Opt in to a proposed contract only after the backend team has verified it.
const enabled = (process.env.EXPO_PUBLIC_M5_FEATURES || '').split(',').map(v => v.trim());
export const supports = name => enabled.includes(name);
