import { StyleSheet } from 'react-native';
import { ui } from './luxury';

import { themes } from './themes';
import { useTheme } from './useTheme';

function build({ owner: c, luxury }) {
  const { gold, ink } = c;
  const row = { flexDirection: 'row', alignItems: 'center', gap: 10 };
  const paper = {
    backgroundColor: c.paper, borderRadius: 17, borderWidth: 1, borderColor: c.line,
    backgroundImage: c.panel,
    boxShadow: c.shadow,
  };
  const dark = {
    ...paper,
    ...luxury.glass, borderColor: gold,
  };
  const text = { color: c.text, fontWeight: '700', fontSize: 16 };
  const heading = { ...text, fontSize: 25, fontWeight: '800', flexShrink: 1 };
  return StyleSheet.create({
    root: { flex: 1, backgroundColor: ink },
    flex: { flex: 1 },
    row, paper, dark, text, heading,
    selectedSalon: { backgroundColor: ink, backgroundImage: c.action, borderColor: gold },
    onSelectedSalon: { color: c.glassMuted },
    sub: { color: c.muted, fontSize: 15, fontWeight: '600', flexShrink: 1 },
    light: { color: c.onGlass },
    center: ui.center,
    header: { ...row, justifyContent: 'space-between', paddingHorizontal: 18, paddingVertical: 8, minHeight: 60,
      backgroundColor: ink, backgroundImage: luxury.glass.backgroundImage },
    title: { ...heading, fontSize: 21, color: c.onGlass },
    hero: { justifyContent: 'space-between', gap: 74, padding: 20, paddingTop: 40, paddingBottom: 49, backgroundColor: ink },
    shade: { ...StyleSheet.absoluteFill, backgroundImage: c.shade },
    identity: { ...row, paddingRight: '18%' },
    badge: { ...ui.center, width: 72, height: 72, borderRadius: 36, borderWidth: 2, borderColor: gold,
      backgroundColor: ink, overflow: 'hidden' },
    initials: { fontSize: 25, color: gold, fontWeight: '800' },
    name: { ...heading, color: c.onGlass, fontSize: 23, textShadowColor: c.black, textShadowRadius: 5 },
    status: { ...row, gap: 4, alignSelf: 'flex-start', marginTop: 9, borderRadius: 16,
      backgroundColor: c.approvedFill, paddingHorizontal: 10, paddingVertical: 4 },
    approved: { color: c.approved, fontWeight: '800', fontSize: 14 },
    pill: { ...row, ...ui.center, gap: 6, minHeight: 44, paddingVertical: 8, paddingHorizontal: 12,
      backgroundColor: c.paper, borderRadius: 30, borderWidth: 1, borderColor: c.glassMuted, flexShrink: 1 },
    glass: { backgroundColor: c.tint, borderColor: c.glassRule },
    pillText: { ...text, flexShrink: 1, textAlign: 'center', fontSize: 14 },
    sheet: { marginTop: -30, borderTopLeftRadius: 30, borderTopRightRadius: 30, padding: 17, gap: 28,
      backgroundColor: c.canvas, backgroundImage: c.wash },
    section: { gap: 14 },
    sectionTitle: { ...row, justifyContent: 'space-between', minHeight: 40 },
    more: { ...row, gap: 3, minHeight: 44 },
    tile: { ...dark, flex: 1, padding: 13, gap: 3 },
    art: { filter: c.artFilter, height: 69, width: '100%', alignSelf: 'flex-end', marginBottom: 5 },
    tileText: { ...text, color: c.onGlass, fontSize: 18 },
    caption: { color: c.glassMuted, fontSize: 15 },
    action: { ...paper, ...row, minHeight: 56, paddingRight: 11, gap: 6 },
    icon: { ...ui.center, ...luxury.glass, width: 44, height: 44, marginLeft: 7, borderRadius: 12 },
    content: { ...row, flex: 1, flexWrap: 'wrap', justifyContent: 'space-between', gap: 5, paddingVertical: 12, paddingLeft: 7 },
    details: { ...paper, padding: 19, gap: 20 },
    facts: { ...row, justifyContent: 'space-between', flexWrap: 'wrap' },
    grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 12 },
    amenity: { ...paper, ...row, width: '48%', minHeight: 66, padding: 12, borderRadius: 13 },
    photo: { width: '31%', aspectRatio: 1, backgroundColor: c.soft, borderRadius: 14, overflow: 'hidden' },
    overlay: { ...StyleSheet.absoluteFill, ...ui.center, backgroundColor: c.overlay },
    account: { ...dark, ...ui.center, padding: 21, gap: 10, borderWidth: 2, borderRadius: 22 },
    accountText: { ...heading, textAlign: 'center', color: c.onGlass },
    logout: { ...row, ...ui.center, borderRadius: 17, minHeight: 62, borderWidth: 1, borderColor: c.danger },
    danger: { ...text, fontSize: 19, color: c.danger },
    column: { flexDirection: 'column', alignItems: 'stretch' },
    scrim: { flex: 1, ...ui.center, backgroundColor: c.overlay },
    dialog: { width: '88%', maxWidth: 410, maxHeight: '92%', flexGrow: 0, backgroundColor: c.canvas, backgroundImage: c.wash, borderRadius: 28 },
    dialogBody: { alignItems: 'center', gap: 15, padding: 21 },
    exitIcon: { ...ui.center, width: 64, height: 64, borderRadius: 32, backgroundColor: c.warning },
    question: { ...heading, textAlign: 'center', fontSize: 23 },
    explain: { fontSize: 17, lineHeight: 24, textAlign: 'center', color: c.muted },
    dialogButton: { ...ui.center, minHeight: 50, padding: 10, borderRadius: 28, backgroundColor: c.soft },
    confirm: { backgroundColor: c.danger, backgroundImage: c.destructiveFill },
    page: { flex: 1, backgroundColor: c.canvas, backgroundImage: c.wash },
    rule: { height: 1, backgroundColor: c.line, alignSelf: 'stretch' },
    split: { alignSelf: 'stretch', width: 1, backgroundColor: c.line },
    line: { borderTopWidth: 1, borderTopColor: c.line, paddingTop: 12 },
    body: { padding: 16, paddingBottom: 38, gap: 16 },
    field: { ...paper, backgroundColor: c.paper, color: c.text, minHeight: 52, padding: 13, fontSize: 17, borderRadius: 14 },
    button: { ...ui.action, backgroundColor: ink, backgroundImage: c.action, paddingHorizontal: 16, paddingVertical: 13 },
    buttonText: { ...text, color: c.onGlass, textAlign: 'center' },
    error: { color: c.danger, fontSize: 15 },
    handle: { width: 50, height: 6, borderRadius: 4, alignSelf: 'center', backgroundColor: c.line, marginVertical: 10 },
    panel: { ...ui.sheet, backgroundColor: c.canvas, backgroundImage: c.wash, maxHeight: '94%' },
    close: { ...ui.iconButton, backgroundColor: c.paper, boxShadow: c.shadow },
    banner: { ...dark, ...row, padding: 16, minHeight: 110 },
    // Set both axes so bundled assets cannot impose their intrinsic pixel height on a row.
    illustration: { width: 80, height: 80, maxWidth: '30%', flexShrink: 0, filter: c.artFilter },
    passwordNotice: { ...paper, ...row, gap: 14, padding: 14 },
    lockTile: { ...dark, ...ui.center, width: 72, height: 72, flexShrink: 0 },
    lockImage: { width: 58, height: 58, filter: c.artFilter },
    stackedNotice: { flexDirection: 'column', gap: 12 },
    centeredNotice: { textAlign: 'center', alignSelf: 'stretch' },
    fullWidth: { alignSelf: 'stretch' },
  });
}

const light = build(themes.light);
const graphite = build(themes.graphite);
export function useOwnerStyle() {
  const theme = useTheme();
  const c = theme.owner;
  return { s: theme === themes.graphite ? graphite : light, c, gold: c.gold, bronze: c.bronze };
}

// Compatibility exports for callers outside the themed screens.
export const { gold, bronze } = themes.light.owner;
export default light;
