import { useEffect, useRef, useState } from 'react';
import { formatCardNumber, formatCvv, formatExpiry, validateCard } from '../utils/cardForm';
import { forgetCard, readCard, saveCard } from '../services/savedCard';
import useAuthStore from '../store/useAuthStore';
import { accountId } from '../utils/noticeRoute';
import { toast } from '../utils/toast';

const empty = { cardholder: '', cardNumber: '', expiry: '', cvv: '' };
const formats = { cardNumber: formatCardNumber, expiry: formatExpiry, cvv: formatCvv };

// Demo values belong only to this mounted form. Submitters get a boolean, never a payload.
export default function usePaymentForm() {
  const [values, setValues] = useState(empty);
  const [errors, setErrors] = useState({});
  const [save, setSave] = useState(false);
  const [saved, setSaved] = useState(false);
  const stored = useRef(null);
  const account = useAuthStore(state => accountId(state.user));

  // A saved card fills the form again; only the CVV is typed each time.
  useEffect(() => {
    let live = true;
    readCard(account).then(card => {
      if (!live || !card) return;
      stored.current = card;
      setSaved(true);
      setSave(true);
      setValues(previous => previous.cardNumber || previous.cardholder ? previous : { ...empty, ...card });
    });
    return () => { live = false; };
  }, [account]);

  const edit = key => input => {
    const value = formats[key] ? formats[key](input) : input;
    setValues(previous => ({ ...previous, [key]: value }));
    setErrors(previous => previous[key] ? { ...previous, [key]: undefined } : previous);
  };
  const clear = () => {
    setValues(stored.current ? { ...empty, ...stored.current } : empty);
    setErrors({});
  };
  const validate = () => {
    const issues = validateCard(values);
    setErrors(issues);
    const ok = Object.keys(issues).length === 0;
    if (!ok) toast.error('Please check your card details.');
    return ok;
  };
  // Called on Pay: keeps the card if the box is ticked.
  const remember = async () => {
    if (!account || !save) return;
    const { cardholder, cardNumber, expiry } = values;
    try {
      await saveCard(account, values);
      stored.current = { cardholder, cardNumber, expiry };
      setSaved(true);
      setValues({ ...empty, ...stored.current });
    } catch {
      toast.warning('The card could not be saved on this phone.');
    }
  };
  const forget = async () => {
    try {
      await forgetCard(account);
    } catch {
      toast.error('Could not remove the saved card. Please try again.');
      return;
    }
    stored.current = null;
    setSaved(false);
    setSave(false);
    setValues(empty);
    setErrors({});
  };
  // Unticking removes a card that was saved before.
  const toggleSave = () => {
    if (save && saved) return forget();
    setSave(value => !value);
  };
  return { values, errors, edit, clear, validate, save, saved, toggleSave, remember };
}
