import React, { useState } from 'react';
import { Image, Text, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { Button, Panel, ui, useAction } from '../../../components/shared/Panel';
import useSalonForm from '../../../hooks/useSalonForm';
import { saveBrandImage } from '../../../services/salonBranding';
import { photoProblem } from '../../../utils/salonApplication';
import { publicPhotos } from '../../../utils/salonMap';
import { toast } from '../../../utils/toast';

export default function BrandImages({ ownerId, branchId, salon, close, onSaved }) {
  const action = useAction();
  useSalonForm({ busy: action.busy, close });
  return (
    <Panel title="Salon photos" busy={action.busy} onClose={close}>
      <ImageForm ownerId={ownerId} branchId={branchId} salon={salon} action={action} onSaved={onSaved} />
      {!!action.error && <Text style={ui.error}>{action.error}</Text>}
    </Panel>
  );
}

function ImageForm({ ownerId, branchId, salon, action, onSaved }) {
  const [draft, setDraft] = useState(null);
  const choose = kind => action.run(async () => {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.85,
    });
    if (result.canceled) return;
    const asset = result.assets?.[0];
    const problem = photoProblem(asset);
    if (problem) throw new Error(problem);
    setDraft({ kind, asset });
  });
  const save = () => action.run(async () => {
    await saveBrandImage(ownerId, branchId, draft.kind, draft.asset);
    onSaved();
    toast.success('Salon image updated.');
  });
  if (draft) return (
    <View style={ui.card}>
      <Text style={ui.heading}>{draft.kind === 'cover' ? 'Cover photo' : 'Salon logo'}</Text>
      {draft.asset ? <>
        <Image source={{ uri: draft.asset.uri }} style={{ width: '100%', aspectRatio: 1, borderRadius: 14 }} />
        <Text style={ui.muted}>Customers will be able to see this image.</Text>
      </> : <Text style={ui.text}>Remove your replacement and return to the original image or default?</Text>}
      <Button title={action.busy ? 'Saving…' : draft.asset ? 'Save image' : 'Restore default'} disabled={action.busy} onPress={save} />
      <Button title="Cancel" disabled={action.busy} onPress={() => { action.setError(''); setDraft(null); }} />
    </View>
  );
  return (
    <View style={{ gap: 12 }}>
      <Text style={ui.muted}>These photos are public. Choose a JPG, PNG or WebP up to 5 MB.</Text>
      {['cover', 'logo'].map(kind => {
        const cover = kind === 'cover';
        const uri = cover ? publicPhotos({ coverPhoto: salon.coverPhoto })[0] : salon.logo;
        return (
          <View key={kind} style={ui.card}>
            {!!uri && <Image source={{ uri }} style={{ width: 82, height: 82, borderRadius: cover ? 12 : 41 }} />}
            <Button title={cover ? 'Change cover photo' : 'Change salon logo'} disabled={action.busy} onPress={() => choose(kind)} />
            {(cover ? salon.hasCustomCover : !!uri) && <Button title={cover ? 'Reset cover' : 'Reset logo'}
              disabled={action.busy} onPress={() => setDraft({ kind, asset: null })} />}
          </View>
        );
      })}
    </View>
  );
}
