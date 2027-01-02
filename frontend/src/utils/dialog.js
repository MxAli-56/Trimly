// The app's one dialog queue, called like Alert.alert(title, message, buttons, options).
// components/shared/DialogHost draws it in Trimly's own style.
import { Alert } from 'react-native';

let queue = [];
let hosts = 0;
let lastId = 0;
const listeners = new Set();
const emit = () => listeners.forEach(listener => listener());

export function showDialog(title, message, buttons, options) {
  // Before anything can draw it, the system dialog is better than losing the question.
  if (!hosts) return Alert.alert(title, message, buttons, options);
  // The same question is never stacked twice.
  if (queue.some(item => item.title === title && item.message === message)) return;
  lastId += 1;
  queue = [...queue, { id: lastId, title, message, options,
    buttons: buttons?.length ? buttons : [{ text: 'OK' }] }];
  emit();
}

export const closeDialog = id => {
  queue = queue.filter(item => item.id !== id);
  emit();
};
export const currentDialog = () => queue[0] || null;
export const subscribeDialog = listener => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
export const addDialogHost = () => {
  hosts += 1;
  return () => { hosts -= 1; };
};
