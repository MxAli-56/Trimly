// Semantic pairs keep text readable on both the dark shell and ivory tickets.
const ink = '#100F0E';
const ivory = '#FFF5E6';
const graphite = '#343230';
const charcoal = '#22201F';
const stone = '#C9C4BE';
const slate = '#57514B';

const shared = {
  chrome: ink, onChrome: ivory, onChromeMuted: stone,
  card: ivory, onCard: ink, onCardMuted: slate, cardDivider: '#C5BDB2',
  action: ink, onAction: ivory,
  selected: ivory, onSelected: ink,
  onPhoto: '#FFFFFF', photoShade: 'rgba(0,0,0,0.75)',
  favouriteOnPhoto: '#FFAB9F', favourite: '#A23B33', location: '#2583E9',
  goldOnCard: '#81591F',
  success: '#E7EEC9', onSuccess: '#263118',
  warning: '#FFE7BA', onWarning: '#603C06',
  error: '#FDE0D8', onError: '#762319',
  info: '#DFEBFA', onInfo: '#193858',
};

// Native fonts retain the platform's fallback glyphs and font scaling.
const type = (fontSize, lineHeight, fontWeight) => ({ fontSize, lineHeight, fontWeight });
const foundation = {
  // Shared material for the customer profile and floating navigation.
  luxury: {
    canvas: '#F5F0E8', paper: '#FFFDFA', gold: '#AD824A',
    glass: {
      backgroundColor: ink, borderWidth: 1, borderColor: '#64605D',
      backgroundImage: 'linear-gradient(125deg, #070707 0%, #1C1B1A 34%, #302E2D 43%, #151413 57%, #090909 100%)',
      boxShadow: '0px 6px 14px rgba(25, 17, 8, 0.27)',
    },
    portrait: 'linear-gradient(90deg, rgba(10,10,10,0.28), transparent 28%, transparent 61%, #1C1B1A 100%)',
    fade: 'linear-gradient(180deg, #151413 0%, transparent 13%, transparent 68%, #151413 100%)',
    highlight: { backgroundColor: '#393735', borderColor: '#555250', borderWidth: 1 },
    raised: { boxShadow: '0px 5px 12px rgba(57, 36, 12, 0.14)' },
    panel: { boxShadow: '0px 3px 10px rgba(57, 36, 12, 0.09)' },
    pressed: { backgroundColor: '#ECE4D9' },
  },
  typography: {
    title: type(30, 38, '800'),
    heading: type(23, 30, '700'),
    subheading: type(18, 24, '700'),
    body: type(16, 23, '400'),
    label: type(16, 22, '600'),
    caption: type(13, 18, '500'),
  },
  spacing: { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 },
  radius: { sm: 8, md: 14, card: 22, pill: 999 },
  minTouchSize: 48,
  motion: { press: 100, transition: 220, zoom: 250, focus: 500, locate: 600 },
  shadows: {
    photoText: {
      textShadowColor: 'rgba(0,0,0,0.65)',
      textShadowOffset: { width: 0, height: 1 },
      textShadowRadius: 4,
    },
    card: {
      shadowColor: '#000000', shadowOffset: { width: 0, height: 3 },
      shadowOpacity: 0.16, shadowRadius: 8, elevation: 3,
    },
  },
};

// Owner surfaces share the same black glass in both modes. Accent pairs are
// chosen separately for dark glass and the surrounding sheet.
const owner = {
  ink, white: '#FFFFFF', black: '#000000', gold: '#C4A16A',
  onGlass: '#FDFCF9', glassMuted: '#D5D3D0', glassRule: '#FFFFFF69',
  approved: shared.onSuccess, approvedFill: shared.success, artFilter: [{ saturate: 0.57 }, { brightness: 0.94 }],
  destructiveFill: 'linear-gradient(175deg, #B31E23, #730E13)',
  action: 'linear-gradient(150deg, #303033 0%, #151413 48%, #09090B 100%)',
  shade: 'linear-gradient(110deg, rgba(6,6,6,0.90), rgba(6,6,6,0.55) 45%, rgba(0,0,0,0.08) 80%)',
  overlay: 'rgba(6,7,12,0.59)', tint: 'rgba(16,16,16,0.82)', shadow: '0px 4px 9px rgba(16,16,22,0.13)',
};
const pearl = {
  ...owner, bronze: shared.goldOnCard, text: ink, muted: '#444650', line: '#858792', soft: '#D8DBE3',
  paper: '#FAFAFB', danger: '#AB161B', warning: shared.error, neutral: '#E8E0D4',
  canvas: '#E6E7EC', wash: 'linear-gradient(128deg, #858792 0%, #B3BFD5 14%, #DEE3EF 40%, #FCFBFA 89%)',
  panel: 'linear-gradient(124deg, #D8DBE3 0%, #ECEEF3 32%, #FFFFFF 85%)',
};
const night = {
  ...owner, bronze: owner.gold, text: '#FCFAF7', muted: '#D0D1D8', line: '#898B96', soft: '#42434A',
  paper: '#292A30', danger: '#FFA6A8', warning: '#52272A', neutral: '#473C30',
  canvas: '#19191D', wash: 'linear-gradient(128deg, #42434A 0%, #353944 17%, #222329 43%, #121215 90%)',
  panel: 'linear-gradient(124deg, #42434A 0%, #383941 32%, #24252A 85%)',
};

export const themes = {
  graphite: {
    owner: night,
    map: { ground: '#19191B', blocks: '#242426', building: '#303032', road: '#515154',
      casing: '#222224', water: '#182A34', park: '#23322D' },
    ...foundation,
    colors: {
      ...shared,
      background: graphite, text: ivory, textMuted: stone,
      surface: charcoal, onSurface: ivory, onSurfaceMuted: stone,
      outline: '#938D87', danger: '#FFAC94',
    },
  },
  light: {
    owner: pearl,
    map: null, // Use the tile provider's original daytime palette.
    ...foundation,
    colors: {
      ...shared,
      background: foundation.luxury.canvas, text: ink, textMuted: slate,
      surface: foundation.luxury.paper, onSurface: ink, onSurfaceMuted: slate,
      outline: '#817870', danger: '#942D20',
    },
  },
};
