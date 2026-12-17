import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, View, Text, Alert } from 'react-native';
import { getBarberSocket } from '../../services/barberSocket';
import useAuthStore from '../../store/useAuthStore';
import { supports } from '../../utils/featureFlags';
import { request, requestId } from '../../services/apiRequest';
import { rowsOf, messageOf } from '../../utils/responseUtils';
import { Button, Field, Panel, Pager, State, ui, useResource, useAction } from './Panel';

const base = 'chat/conversations';
const UNSENT = 'We could not confirm delivery. Your message is kept, so you can send it again.';
export const combine = (current, batch) => {
  const byId = new Map(current.map(m => [m._id, m]));
  for (const row of batch) if (row._id) byId.set(row._id, row);
  return [...byId.values()].sort((a,b) => a.sequence - b.sequence);
};

const isId = value => typeof value === 'string' && /^[0-9a-f]{24}$/i.test(value);
const textOf = value => typeof value === 'string' ? value.trim() : '';
const isMessage = (row, id) => !!row && isId(row._id) && row.conversationId === id &&
  Number.isInteger(row.sequence) && row.sequence > 0 && !!textOf(row.text) &&
  ['CUSTOMER', 'SALON_OWNER'].includes(row.senderRole) && !Number.isNaN(Date.parse(row.createdAt));
const isDenied = error => [401,403,404].includes(error.response?.status) &&
  error.response.data?.error?.code !== 'CHAT_BLOCKED';
const retryDelay = error => {
  if (error.response?.status !== 429) return 0;
  const seconds = Number(error.response.data?.error?.retryAfter ?? error.response.headers?.['retry-after']);
  return seconds > 0 ? Math.min(Math.ceil(seconds), 3600) : 0;
};

// The token to use, or null once the signed-in account or role no longer matches the session.
const tokenFor = ({ account, role }) => {
  const { user, token } = useAuthStore.getState();
  return (user?._id || user?.id) === account && user?.roles?.includes(role) ? token : null;
};
async function call(session, method, path, input) {
  const token = tokenFor(session);
  if (!token) throw new Error('Your session has changed.');
  const data = await request(token, method, path, input);
  if (!tokenFor(session)) throw new Error('Your session has changed.');
  return data;
}
function useAlive() {
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, []);
  return alive;
}

function Thread({ thread, session, close }) {
  const id = thread._id;
  const path = base + '/' + id;
  const [messages, setMessages] = useState([]);
  const [more, setMore] = useState(false);
  const [text, setText] = useState('');
  const [blocked, setBlocked] = useState(!!thread.isBlocked);
  const [canSend, setCanSend] = useState(thread.canSend === true);
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(true);
  const [revoked, setRevoked] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [read, setRead] = useState(0);
  const latest = useRef(0);
  const attempt = useRef(null);
  const cooldown = useRef(null);
  const alive = useAlive();
  const action = useAction();

  useEffect(() => () => clearTimeout(cooldown.current), []);

  // A message the server already holds settles an uncertain send.
  const accept = rows => {
    setMessages(old => combine(old, rows));
    const pending = attempt.current;
    if (pending && rows.some(m => m.senderRole === session.role && m.clientMessageId === pending.clientMessageId)) {
      attempt.current = null;
      setText('');
      action.setError('');
    }
  };
  const revoke = () => {
    attempt.current = null;
    setMessages([]);
    setText('');
    setRevoked(true);
  };

  useEffect(() => {
    if (revoked) return undefined;
    let live = true;
    let fetching = false;
    let again = false;
    let failed = false;
    let proven = false; // Set once the socket has actually delivered a salon event.
    let pauseUntil = 0;
    let socket = null;
    const active = () => !['background', 'inactive'].includes(AppState.currentState);
    const sync = async () => {
      if (!live || !active() || Date.now() < pauseUntil) return;
      if (fetching) { again = true; return; }
      fetching = true;
      try {
        do {
          again = false;
          const cursor = latest.current;
          const data = await call(session, 'GET', path + '/messages', {limit:20, ...(cursor && {after:cursor})});
          if (!live) return;
          const rows = rowsOf(data, 'messages');
          const valid = rows.filter(row => isMessage(row, id));
          accept(valid);
          // Never move the cursor past a row that could not be read.
          if (valid.length !== rows.length) {
            setNotice('Some messages could not be loaded.');
            return;
          }
          if (!cursor) setMore(!!data.hasMore);
          latest.current = Math.max(cursor, ...valid.map(m => m.sequence));
          if (cursor && data.hasMore && latest.current > cursor) again = true;
          failed = false;
          setNotice('');
        } while (again && live && active());
      } catch (error) {
        if (!live) return;
        if (isDenied(error)) { revoke(); return; }
        failed = true;
        pauseUntil = Date.now() + retryDelay(error) * 1000;
        setNotice(messageOf(error));
      } finally { fetching = false; if (live) setLoading(false); }
    };
    const join = () => {
      socket.emit('salon:join', {conversationId:id, after:latest.current});
      sync();
    };
    const notify = row => {
      if (row?.conversationId !== id) return;
      proven = true;
      sync();
    };
    const drop = () => { proven = false; };
    const detach = () => {
      socket?.off('salon:message', notify);
      socket?.off('connect', join);
      socket?.off('disconnect', drop);
    };
    const attach = () => {
      const next = getBarberSocket() || null;
      if (next === socket) return;
      detach();
      proven = false;
      socket = next;
      if (!socket) return;
      socket.on('salon:message', notify);
      socket.on('connect', join);
      socket.on('disconnect', drop);
      if (socket.connected) join();
    };
    attach();
    if (!socket?.connected) sync();
    const timer = setInterval(() => {
      attach();
      if (failed || !proven || !socket?.connected) sync();
    }, 10000);
    const sub = AppState.addEventListener('change', state => { if (state === 'active') sync(); });
    return () => {
      live = false;
      clearInterval(timer);
      sub.remove();
      detach();
      if (socket?.connected) socket.emit('salon:leave', {conversationId:id});
    };
  }, [session.account, session.role, id, revoked]);

  const act = work => action.run(async () => {
    try { await work(); }
    catch (error) {
      if (!alive.current) return;
      if (isDenied(error)) revoke();
      else if (error.response?.data?.error?.code === 'CHAT_BLOCKED') setCanSend(false);
      else throw error;
    }
  });

  const previous = () => act(async () => {
    const before = messages[0].sequence;
    const data = await call(session, 'GET', path + '/messages', { before, limit:20 });
    if (!alive.current) return;
    const rows = rowsOf(data, 'messages');
    const valid = rows.filter(row => isMessage(row, id) && row.sequence < before);
    accept(valid);
    if (valid.length !== rows.length) throw new Error('Some messages could not be loaded.');
    setMore(!!data.hasMore && valid.length > 0);
  });
  const change = next => {
    if (attempt.current && next.trim() !== attempt.current.text) attempt.current = null;
    setText(next);
  };
  const send = () => act(async () => {
    const value = text.trim();
    if (!value || value.length > 1000 || blocked || !canSend || waiting) return;
    if (!attempt.current) attempt.current = { text:value, clientMessageId:requestId() };
    const sent = attempt.current;
    try {
      const row = await call(session, 'POST', path + '/messages', sent);
      if (!alive.current) return;
      if (!isMessage(row, id) || row.clientMessageId !== sent.clientMessageId || row.senderRole !== session.role) {
        throw new Error(UNSENT);
      }
      attempt.current = null;
      accept([row]);
      setText('');
    } catch (error) {
      // A sync may already have confirmed this message.
      if (attempt.current !== sent) return;
      const status = error.response?.status;
      if (status === 429) {
        const seconds = retryDelay(error);
        if (seconds && alive.current) {
          setWaiting(true);
          cooldown.current = setTimeout(() => setWaiting(false), seconds * 1000);
        }
        throw new Error(seconds ? 'Too many messages. Try again in ' + seconds + ' seconds.'
          : 'Too many messages. Please wait before sending again.');
      }
      if (!status || status >= 500) throw new Error(UNSENT);
      throw error;
    }
  });
  const toggle = () => act(async () => {
    if (!supports('chatSafety')) return;
    const data = await call(session, 'PATCH', path + '/block', {blocked:!blocked});
    if (data.conversationId !== id || typeof data.isBlocked !== 'boolean' || typeof data.canSend !== 'boolean') {
      throw new Error('The change could not be confirmed.');
    }
    setBlocked(data.isBlocked);
    setCanSend(data.canSend);
  });
  const report = messageId => Alert.alert('Report this message?', 'Send to moderation for review.', [
    {text:'Back',style:'cancel'}, {text:'Report',onPress:() => act(async () => {
      if (!alive.current) return;
      const data = await call(session, 'POST', path + '/report', {messageId, reason:'Unwanted message'});
      if (!isId(data.reportId) || data.status !== 'RECEIVED') throw new Error('The report could not be confirmed.');
      if (alive.current) Alert.alert('Report received');
    })},
  ]);
  const last = messages[messages.length - 1];
  const markRead = () => act(async () => {
    const through = last.sequence;
    const data = await call(session, 'PATCH', path + '/read', {throughSequence:through});
    if (data.conversationId !== id || !Number.isInteger(data.throughSequence) ||
        data.throughSequence < through || !Number.isInteger(data.unreadCount)) {
      throw new Error('Read status could not be confirmed.');
    }
    setRead(current => Math.max(current, through));
  });

  if (revoked) {
    return <Panel title="Salon chat" onClose={close}>
      <Text style={ui.muted}>This conversation is no longer available.</Text>
    </Panel>;
  }
  const name = textOf(thread.counterpartName) || textOf(thread.branchName);
  return <Panel title={name || 'Salon chat'} onClose={close} busy={action.busy}>
    {loading && <Text style={ui.muted}>Loading messages…</Text>}
    {!!notice && <Text style={ui.error}>{notice}</Text>}
    {more && messages.length > 0 && <Button title="Earlier messages" disabled={action.busy} onPress={previous} />}
    {!loading && !notice && !messages.length && <Text style={ui.muted}>Start the conversation.</Text>}
    {messages.map(row => {
      const mine = row.senderRole === session.role;
      return <View key={row._id} style={[ui.card, {alignSelf:mine ? 'flex-end' : 'flex-start',maxWidth:'92%'}]}>
        <Text style={ui.gold}>{mine ? 'You' : name || 'Them'} · {new Date(row.createdAt).toLocaleString()}</Text>
        <Text style={ui.text}>{row.text}</Text>
        {!mine && supports('chatSafety') && <Button title="Report" disabled={action.busy}
          onPress={() => report(row._id)} />}
      </View>;
    })}
    {!!last && last.sequence > read && <Button title="Mark through here as read" disabled={action.busy}
      onPress={markRead} />}
    {!!action.error && <Text style={ui.error}>{action.error}</Text>}
    {blocked || !canSend ? <Text style={ui.muted}>Sending is unavailable.</Text> : <>
      <Field placeholder="Write a message" value={text} editable={!action.busy}
        onChangeText={change} maxLength={1000} multiline />
      <Button title="Send" onPress={send} disabled={action.busy || waiting || !text.trim()} />
    </>}
    {supports('chatSafety') && <Button disabled={action.busy} title={blocked ? 'Unblock' : 'Block'} onPress={toggle} />}
  </Panel>;
}

function Inbox({ session, close }) {
  const [page, change] = useState(1);
  const [thread, open] = useState(null);
  const result = useResource(useCallback(async () => {
    const data = await call(session, 'GET', base, {page,limit:10});
    const seen = new Set();
    const rows = rowsOf(data, 'conversations').filter(row => {
      if (!isId(row?._id) || seen.has(row._id)) return false;
      seen.add(row._id);
      return true;
    });
    return {rows, pages:data.totalPages};
  }, [session.account, session.role, page]));
  const pages = result.data?.pages;
  if (pages >= 1 && page > pages) change(pages);
  if (thread) {
    return <Thread key={thread._id} thread={thread} session={session}
      close={() => {open(null);result.reload();}} />;
  }
  return <Panel title="Salon messages" onClose={close}>
    <State result={result}>
      {result.data?.rows.length === 0 && <Text style={ui.muted}>No conversations yet.</Text>}
      {result.data?.rows.map(row => <View key={row._id} style={ui.card}>
        <Text style={ui.gold}>{textOf(row.branchName) || 'Salon'}
          {Number.isInteger(row.unreadCount) && row.unreadCount > 0 ? ' · ' + row.unreadCount + ' unread' : ''}</Text>
        {!!textOf(row.lastMessage?.text) && <Text style={ui.text} numberOfLines={2}>{row.lastMessage.text}</Text>}
        <Button title={textOf(row.counterpartName) || 'Open conversation'} onPress={() => open(row)} />
      </View>)}
      <Pager page={page} change={change} pages={pages} />
    </State>
  </Panel>;
}

// Remounted for every account, role and booking, so nothing carries over between them.
function Entry({ session, bookingId }) {
  const [active, open] = useState(null);
  const alive = useAlive();
  const action = useAction();
  const close = () => open(null);
  return <View style={{marginVertical:8}}>
    <Button title={bookingId ? 'Message salon' : 'Salon messages'} disabled={action.busy}
      onPress={() => action.run(async () => {
        if (!bookingId) return open('list');
        const data = await call(session, 'POST', base, {bookingId});
        if (!alive.current) return;
        if (!isId(data._id)) throw new Error('Conversation unavailable.');
        open(data);
      })} />
    {!!action.error && <Text style={ui.error}>{action.error}</Text>}
    {active === 'list' ? <Inbox session={session} close={close} /> :
      !!active && <Thread key={active._id} thread={active} session={session} close={close} />}
  </View>;
}

export default function SalonChat({ bookingId, owner = false }) {
  const role = owner ? 'SALON_OWNER' : 'CUSTOMER';
  const token = useAuthStore(s => s.token);
  const account = useAuthStore(s => s.user?._id || s.user?.id);
  const allowed = useAuthStore(s => !!s.user?.roles?.includes(role));
  if (!supports('salonChat') || !token || !account || !allowed) return null;
  // Owners only open threads from their own inbox.
  if (bookingId !== undefined && (owner || !isId(bookingId))) return null;
  return <Entry key={account + ':' + role + ':' + (bookingId || 'inbox')}
    session={{ account, role }} bookingId={bookingId} />;
}
