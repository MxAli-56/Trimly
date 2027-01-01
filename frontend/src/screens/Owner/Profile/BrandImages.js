import React, { useState } from 'react';
import { Image, Text, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { Panel, Button, Note } from '../../../components/Owner/OwnerSheet';
import { useOwnerStyle } from './profileStyles';
import { useAction } from '../../../components/shared/Panel';
import useSalonForm from '../../../hooks/useSalonForm';
import { saveBrandImage } from '../../../services/salonBranding';
import { photoProblem } from '../../../utils/salonApplication';
import { publicPhotos } from '../../../utils/salonMap';
import { toast } from '../../../utils/toast';

export default function BrandImages({ ownerId, branchId, salon, back, close, onSaved }) {
  const { s } = useOwnerStyle();
  const action = useAction();
  useSalonForm({ busy: action.busy, close });
  return (
    <Panel title="Salon photos" back={back} busy={action.busy} onClose={close}>
      <ImageForm ownerId={ownerId} branchId={branchId} salon={salon} action={action} onSaved={onSaved} />
      {!!action.error && <Text style={s.error}>{action.error}</Text>}
    </Panel>
  );
}

function ImageForm({ ownerId, branchId, salon, action, onSaved }) {
  const { s } = useOwnerStyle();
  const [draft, setDraft] = useState(null);
  const choose = kind => action.run(async () => {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'], allowsEditing: true, aspect: kind === 'cover' ? [2, 1] : [1, 1], quality: 0.85,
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
    <View style={s.details}>
      <Text style={s.heading}>{draft.kind === 'cover' ? 'Cover photo' : 'Salon logo'}</Text>
      {draft.asset ? <>
        <Image source={{ uri: draft.asset.uri }} style={{ width: '100%', aspectRatio: draft.kind === 'cover' ? 2 : 1, borderRadius: 14 }} />
        <Text style={s.sub}>Customers will be able to see this image.</Text>
      </> : <Text style={s.text}>Remove your replacement and return to the original image or default?</Text>}
      <Button title={action.busy ? 'Saving…' : draft.asset ? 'Save image' : 'Restore default'} disabled={action.busy} onPress={save} />
      <Button secondary title="Cancel" disabled={action.busy} onPress={() => { action.setError(''); setDraft(null); }} />
    </View>
  );
  const cover = publicPhotos({ coverPhoto: salon.coverPhoto })[0];
  return <>
    <Image source={cover ? { uri: cover } : require('../../../assets/owner/cover.jpg')}
      style={{ width: '100%', aspectRatio: 2, borderRadius: 16 }} />
    {['cover', 'logo'].map(kind => {
      const isCover = kind === 'cover';
      return <View key={kind} style={{ gap: 4 }}>
        <View style={s.row}>
          {!isCover && !!salon.logo && <Image source={{ uri: salon.logo }} style={{ height: 48, width: 48, borderRadius: 24 }} />}
          <View style={s.flex}><Button icon={isCover ? 'camera-outline' : 'storefront-outline'}
            title={isCover ? 'Change cover photo' : 'Change salon logo'} disabled={action.busy} onPress={() => choose(kind)} /></View>
        </View>
        {(isCover ? salon.hasCustomCover : !!salon.logo) && <Button secondary title={isCover ? 'Reset cover' : 'Reset logo'}
          disabled={action.busy} onPress={() => setDraft({ kind, asset: null })} />}
      </View>;
    })}
    <Note>Visible to customers. JPG, PNG or WebP up to 5 MB.</Note>
  </>;
}
