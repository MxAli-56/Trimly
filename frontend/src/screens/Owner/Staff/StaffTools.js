import React, { useCallback, useState } from 'react';
import { Alert, View, Text } from 'react-native';
import useAuthStore from '../../../store/useAuthStore';
import { request } from '../../../services/apiRequest';
import { supports } from '../../../utils/featureFlags';
import { rowsOf } from '../../../utils/responseUtils';
import { Button, Field, Panel, Pager, State, useResource, useAction, ui } from '../../../components/shared/Panel';

function Requests({ token, refresh }) {
  const [page, change] = useState(1);
  const action = useAction();
  const result = useResource(useCallback(async () => {
    const data = await request(token, 'GET', 'owner/schedule/requests', { page, limit: 10 });
    return { rows: rowsOf(data, 'requests'), pages: data.totalPages };
  }, [token, page]));
  const decide = (row, approve) => {
    const days = row.requestedChanges.map(day => day.dayOfWeek);
    Alert.alert(approve ? 'Approve all days?' : 'Reject all days?', row.barberName, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Confirm', onPress: () => action.run(async () => {
        await request(token, 'PATCH', 'owner/schedule/approve-request/' + row._id, {
          approvedDays: approve ? days : [], rejectedDays: approve ? [] : days,
        });
        await result.reload();
        refresh();
      }) },
    ]);
  };
  return <>
    {!!action.error && <Text style={ui.error}>{action.error}</Text>}
    <State result={result}>
      {result.data?.rows.length === 0 && <Text style={ui.muted}>No pending requests.</Text>}
      {result.data?.rows.map(row => <View style={ui.card} key={row._id}>
        <Text style={ui.label}>{row.barberName}</Text>
        {row.requestedChanges?.map(day => <Text style={ui.text} key={day.dayOfWeek}>
          {day.dayOfWeek} · {day.isWorkingDay ? day.startTime + ' – ' + day.endTime : 'Off'}
          {day.breakStart ? ' · Break ' + day.breakStart + ' – ' + day.breakEnd : ''}
        </Text>)}
        {[true, false].map(approve => <Button key={String(approve)}
          title={approve ? 'Approve all' : 'Reject all'} danger={!approve}
          disabled={action.busy || !row.requestedChanges?.length}
          onPress={() => decide(row, approve)} />)}
      </View>)}
      <Pager page={page} change={change} pages={result.data?.pages} />
    </State>
  </>;
}

function StaffForm({ token, id, person, mode, close, refresh, onRemoved }) {
  const [bio, setBio] = useState(person?.bio || '');
  const [skills, setSkills] = useState(person?.specialties?.join(', ') || '');
  const [reason, setReason] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const action = useAction();
  const edit = mode === 'Edit profile';
  const remove = mode === 'Remove barber';
  const invite = mode === 'Invite barber';
  const save = () => action.run(async () => {
    const path = 'owner/barbers/' + id;
    if (edit) {
      await request(token, 'PATCH', path, { bio: bio.trim(),
        specialties: skills.split(',').map(s => s.trim()).filter(Boolean) });
    } else if (invite) {
      const phoneNumber = phone.replace(/\s/g, '').replace(/^\+92/, '0');
      if (!name.trim() || !/^\S+@\S+\.\S+$/.test(email.trim()) || !/^03\d{9}$/.test(phoneNumber)) {
        throw new Error('Enter a name, email and Pakistani mobile number.');
      }
      await request(token, 'POST', 'owner/barbers/invite', { name: name.trim(), email: email.trim(), phoneNumber });
    } else if (remove) {
      if (reason.trim().length < 3) throw new Error('Enter a reason of at least three characters.');
      await request(token, 'PATCH', path + '/remove', { reason: reason.trim() });
    } else {
      await request(token, 'POST', path + '/password-reset', {});
    }
    close();
    if (remove) onRemoved();
    else {
      refresh();
      Alert.alert(edit ? 'Profile updated' : invite ? 'Invitation pending' : 'Reset requested');
    }
  });
  return <Panel title={mode} onClose={close} busy={action.busy}>
    {!!person && <Text style={ui.label}>{person.name}</Text>}
    {edit && <>
      <Field placeholder="Bio" multiline value={bio} onChangeText={setBio} />
      <Field placeholder="Specialties, separated by commas" value={skills} onChangeText={setSkills} />
    </>}
    {invite && <>
      <Field placeholder="Name" value={name} onChangeText={setName} />
      <Field placeholder="Email" autoCapitalize="none" keyboardType="email-address" value={email} onChangeText={setEmail} />
      <Field placeholder="Mobile number" keyboardType="phone-pad" value={phone} onChangeText={setPhone} />
    </>}
    {remove && <Field placeholder="Reason for removal" value={reason} onChangeText={setReason} />}
    {!!action.error && <Text style={ui.error}>{action.error}</Text>}
    <Button title={action.busy ? 'Saving…' : edit ? 'Save profile' : mode}
      disabled={action.busy} danger={remove} onPress={() => {
        if (edit || invite) save();
        else Alert.alert(mode + '?', person.name, [{text:'Cancel', style:'cancel'},
          {text:'Confirm', onPress:save, style:remove ? 'destructive' : 'default'}]);
      }} />
  </Panel>;
}

export function StaffTools(props) {
  const [mode, setMode] = useState('');
  const token = useAuthStore(s => s.token);
  const close = () => setMode('');
  const tools = props.person ? [
    ['staffEdit', 'Edit profile'], ['staffReset', 'Request password reset'], ['staffRemove', 'Remove barber'],
  ] : [['scheduleRequests', 'Schedule requests'], ['staffInvite', 'Invite barber']];
  const visible = tools.filter(([feature]) => supports(feature));
  if (!visible.length || !token) return null;
  return <View style={ui.line}>
    {visible.map(([key, title]) => <Button key={key} title={title} onPress={() => setMode(title)} />)}
    {mode === 'Schedule requests' ? <Panel title={mode} onClose={close}>
      <Requests token={token} refresh={props.refresh} />
    </Panel> : !!mode && <StaffForm {...props} mode={mode} token={token} close={close} />}
  </View>;
}
