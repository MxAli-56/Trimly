import { StyleSheet } from 'react-native';
import { ui } from '../../../theme/luxury';

export const bronze = '#945812';
export const gold = '#ffcf69';
const ink = '#101012';
const row = { flexDirection: 'row', alignItems: 'center', gap: 10 };
const paper = {
  backgroundColor: '#fafafa', borderRadius: 17, borderWidth: 1, borderColor: '#d4c5ab',
  backgroundImage: 'linear-gradient(130deg, #e5e5e9, #fff 85%)',
  boxShadow: '0px 4px 9px rgba(16,16,22,0.11)',
};
const dark = {
  ...paper, backgroundColor: ink, borderColor: '#dfb35d',
  backgroundImage: 'linear-gradient(145deg, #49494d, #222225 47%, #070708)',
};
const text = { color: ink, fontWeight: '700', fontSize: 16 };
const heading = { ...text, fontSize: 25, fontWeight: '800', flexShrink: 1 };
export default StyleSheet.create({
  root: { flex: 1, backgroundColor: ink },
  flex: { flex: 1 },
  row, paper, dark, text, heading,
  sub: { color: '#46464b', fontSize: 15, fontWeight: '600', flexShrink: 1 },
  light: { color: 'white' },
  center: ui.center,
  header: { ...row, justifyContent: 'space-between', paddingHorizontal: 18, paddingVertical: 8, minHeight: 60,
    backgroundColor: ink, backgroundImage: 'linear-gradient(175deg, #2c2c30, #080809)' },
  title: { ...heading, fontSize: 21, color: 'white' },
  hero: { justifyContent: 'space-between', gap: 74, padding: 20, paddingTop: 40, paddingBottom: 49, backgroundColor: ink },
  shade: { ...StyleSheet.absoluteFill, backgroundImage: 'linear-gradient(115deg, rgba(0,0,0,0.85), rgba(0,0,0,0.5) 45%, rgba(0,0,0,0.08) 78%)' },
  identity: { ...row, paddingRight: '18%' },
  badge: { ...ui.center, width: 72, height: 72, borderRadius: 36, borderWidth: 2, borderColor: gold,
    backgroundColor: ink, overflow: 'hidden' },
  initials: { fontSize: 25, color: gold, fontWeight: '800' },
  name: { ...heading, color: 'white', fontSize: 23, textShadowColor: '#000', textShadowRadius: 5 },
  status: { ...row, gap: 4, alignSelf: 'flex-start', marginTop: 9, borderRadius: 16,
    backgroundColor: '#dcffdf', paddingHorizontal: 10, paddingVertical: 4 },
  approved: { color: '#145822', fontWeight: '800', fontSize: 14 },
  pill: { ...row, ...ui.center, gap: 6, minHeight: 44, paddingVertical: 8, paddingHorizontal: 12,
    backgroundColor: '#fff', borderRadius: 30, borderWidth: 1, borderColor: '#eee', flexShrink: 1 },
  glass: { backgroundColor: 'rgba(20,20,20,0.8)', borderColor: '#dadada' },
  pillText: { ...text, flexShrink: 1, textAlign: 'center', fontSize: 14 },
  sheet: { marginTop: -30, borderTopLeftRadius: 30, borderTopRightRadius: 30, padding: 17, gap: 28,
    backgroundColor: '#e6e7ec', backgroundImage: 'linear-gradient(152deg, #acb1c0, #e1e3eb 27%, #f9f9fa 55%, #d9dce5 83%, #fff)' },
  section: { gap: 14 },
  sectionTitle: { ...row, justifyContent: 'space-between', minHeight: 40 },
  more: { ...row, gap: 3, minHeight: 44 },
  tile: { ...dark, flex: 1, padding: 13, gap: 3 },
  art: { height: 69, width: '100%', alignSelf: 'flex-end', marginBottom: 5 },
  tileText: { ...text, color: 'white', fontSize: 18 },
  caption: { color: '#eee', fontSize: 15 },
  action: { ...paper, ...row, minHeight: 56, paddingRight: 11, gap: 6,
    backgroundImage: 'linear-gradient(95deg, #151518, #38383d 12%, #dadbe1 23%, #fff 92%)' },
  icon: { ...ui.center, width: '17%', minHeight: 50 },
  content: { ...row, flex: 1, flexWrap: 'wrap', justifyContent: 'space-between', gap: 5, paddingVertical: 12, paddingLeft: 7 },
  details: { ...paper, padding: 19, gap: 20 },
  facts: { ...row, justifyContent: 'space-between', flexWrap: 'wrap' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 12 },
  amenity: { ...paper, ...row, width: '48%', minHeight: 66, padding: 12, borderRadius: 13 },
  photo: { width: '31%', aspectRatio: 1, backgroundColor: '#ccc', borderRadius: 14, overflow: 'hidden' },
  overlay: { ...StyleSheet.absoluteFill, ...ui.center, backgroundColor: 'rgba(0,0,0,0.55)' },
  account: { ...dark, ...ui.center, padding: 21, gap: 10, borderWidth: 2, borderRadius: 22 },
  accountText: { ...heading, textAlign: 'center', color: 'white' },
  logout: { ...row, ...ui.center, borderRadius: 17, minHeight: 62, borderWidth: 1, borderColor: '#b51b1b' },
  danger: { ...text, fontSize: 19, color: '#ab1616' },
  column: { flexDirection: 'column', alignItems: 'stretch' },
  scrim: { flex: 1, ...ui.center, backgroundColor: 'rgba(6,7,12,0.62)' },
  dialog: { width: '88%', maxWidth: 410, maxHeight: '92%', flexGrow: 0, backgroundColor: '#fff', borderRadius: 28 },
  dialogBody: { alignItems: 'center', gap: 15, padding: 21 },
  exitIcon: { ...ui.center, width: 64, height: 64, borderRadius: 32, backgroundColor: '#ffe5e5' },
  question: { ...heading, textAlign: 'center', fontSize: 23 },
  explain: { fontSize: 17, lineHeight: 24, textAlign: 'center', color: '#505054' },
  dialogButton: { ...ui.center, minHeight: 50, padding: 10, borderRadius: 28, backgroundColor: '#e4e4e7' },
  confirm: { backgroundColor: '#b40009' },
});
