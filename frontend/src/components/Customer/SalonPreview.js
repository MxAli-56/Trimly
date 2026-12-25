import React, { useState } from 'react';
import { Image, Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useThemedStyles } from '../../theme/useTheme';
import { ActionButton } from '../ui/Controls';
import { ratingLabel } from '../../utils/recommendations';
import { salonCoordinates, salonPlace, sizedPhoto } from '../../utils/salonMap';
import SalonThumb from './SalonThumb';

function PreviewPhotos({ photos, name, onOpen, height }) {
  const s = useThemedStyles(makeStyles);
  const [failed, setFailed] = useState([]);
  const available = photos.map(url => [sizedPhoto(url, 760, 460), url]
    .find(uri => !failed.includes(uri))).filter(Boolean);
  if (!available.length) return <SalonThumb name={name} size={56} />;
  const tile = index => (
    <View style={s.tile}>
      <Image source={{ uri: available[index] }} resizeMode="cover" style={s.image}
        onError={() => setFailed(old => [...old, available[index]])} accessible={false} />
      {index === 2 && available.length > 3 && (
        <Text style={s.more}>+{available.length - 3}</Text>
      )}
    </View>
  );
  return (
    <Pressable style={[s.gallery, { height }]} onPress={onOpen} accessibilityRole="button"
      accessibilityLabel={`View photos of ${name || 'the salon'}`}>
      {tile(0)}
      {available.length > 1 && (
        <View style={s.side}>
          {tile(1)}
          {available.length > 2 && tile(2)}
        </View>
      )}
    </Pressable>
  );
}

// The name, favourite and close actions stay on the draggable heading.
export default function SalonPreview({ salon, photos = [], distance, onOpen, photoHeight = 124 }) {
  const s = useThemedStyles(makeStyles);
  const place = salonPlace(salon);
  const address = salon.address && salon.address !== place ? salon.address : '';
  const facts = (
    <View style={s.facts}>
      <View style={s.line}>
        <Ionicons name="star" size={15} color={s.rating.color} />
        <Text style={s.rating}>{ratingLabel(salon.avgRating, salon.ratingCount)}</Text>
        <Text style={[s.badge, salon.isOpen ? s.open : s.closed]}>{salon.isOpen ? 'Open' : 'Closed'}</Text>
      </View>
      <Text style={s.detail}>{[place, distance].filter(Boolean).join('  ·  ')}</Text>
      {!!address && <Text style={s.detail} numberOfLines={2}>{address}</Text>}
      {!salonCoordinates(salon) && <Text style={s.detail}>This salon has no map position yet.</Text>}
    </View>
  );
  return (
    <View style={s.preview}>
      {photos.length && photoHeight > 0 ? (
        <PreviewPhotos key={salon._id} name={salon.name} photos={photos} height={photoHeight} onOpen={onOpen} />
      ) : null}
      <View style={s.line}>
        {(!photos.length || !photoHeight) && <SalonThumb name={salon.name} photos={photos} size={56} />}
        {facts}
      </View>
      <ActionButton label="View salon details" icon="arrow-forward" onPress={onOpen} />
    </View>
  );
}

const makeStyles = ({ colors: c, typography: t, spacing: p, radius }) => ({
  preview: { paddingHorizontal: p.lg, paddingBottom: p.lg, gap: p.md },
  gallery: { flexDirection: 'row', gap: p.xs },
  side: { flex: 0.5, gap: p.xs },
  tile: { flex: 1, borderRadius: radius.md, overflow: 'hidden', backgroundColor: c.chrome },
  image: { width: '100%', height: '100%' },
  more: { ...t.label, color: c.onPhoto, backgroundColor: c.photoShade,
    position: 'absolute', bottom: p.xs, right: p.xs, paddingHorizontal: p.sm, borderRadius: radius.sm },
  facts: { flex: 1, gap: p.xs },
  line: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: p.sm },
  rating: { ...t.label, color: c.onCard, flexShrink: 1 },
  detail: { ...t.caption, color: c.onCardMuted },
  badge: { ...t.caption, paddingHorizontal: p.sm, paddingVertical: 2, borderRadius: radius.pill },
  open: { backgroundColor: c.success, color: c.onSuccess },
  closed: { backgroundColor: c.error, color: c.onError },
});
