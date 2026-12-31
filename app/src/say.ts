import type { Step } from './brain';
export const mins = (s: number) => { const m = Math.max(1, Math.round(s / 60)); return m < 60 ? (m === 1 ? 'دقيقة' : m === 2 ? 'دقيقتين' : m < 11 ? `${m} دقايق` : `${m} دقيقة`) : `${Math.floor(m / 60)} س${m % 60 ? ` ${m % 60} د` : ''}`; };
export const km = (m: number): [string, string] => m < 30 ? ['هسه', ''] : m < 1000 ? [String(m < 300 ? Math.round(m / 10) * 10 : Math.round(m / 50) * 50), 'متر'] : [(m / 1000).toFixed(m < 1e4 ? 1 : 0), 'كم'];
export const kmt = (m: number) => m < 30 ? 'قريب' : km(m).join(' ');
const ORD = ['', 'الأول', 'الثاني', 'الثالث', 'الرابع', 'الخامس', 'السادس'];
export const road = (n: string) => { const [a, r] = n.split('\t'); return a ? a + (r ? ` (${r})` : '') : r ? `طريق ${r}` : ''; };
export function step(s: Step): string {
  const n = road(s.n), on = n ? ` على ${n}` : '';
  switch (s.k) {
    case 'depart': return n ? `امشي على ${n}` : 'ابدي امشي'; case 'right': return `لف يمين${on}`; case 'left': return `لف يسار${on}`;
    case 'sharp-right': return `لف يمين حاد${on}`; case 'sharp-left': return `لف يسار حاد${on}`; case 'keep-right': return `خليك عاليمين${on}`; case 'keep-left': return `خليك عاليسار${on}`;
    case 'exit-right': return `اطلع من المخرج اليمين${on}`; case 'exit-left': return `اطلع من المخرج اليسار${on}`; case 'uturn': return `استدير وارجع${on}`;
    case 'roundabout': return /^(ساحة|تقاطع|فلكة|دوار)/.test(n) ? `ب${n} اطلع من المخرج ${ORD[s.x] ?? s.x}` : `بالفلكة اطلع من المخرج ${ORD[s.x] ?? s.x}${on}`;
    case 'arrive': return 'وصلت وجهتك'; default: return n;
  }
}
export const KIND: Record<string, string> = { accident: 'حادث', closed: 'طريق مقطوع', jam: 'ازدحام', checkpoint: 'تأخير بسيطرة', hole: 'حفرة أو طسة', water: 'مي بالشارع' };
export const CAT: Record<string, string> = { food: 'مطعم', cafe: 'كافيه', shop: 'محل', mall: 'مول', market: 'أسواق', pharmacy: 'صيدلية', hospital: 'مستشفى', clinic: 'عيادة', mosque: 'جامع', church: 'كنيسة', school: 'مدرسة', university: 'جامعة', hotel: 'فندق', fuel: 'بانزينخانة', bank: 'مصرف', gov: 'دائرة حكومية', police: 'شرطة', park: 'متنزه', sport: 'رياضة', car: 'خدمات سيارات', office: 'شركة', beauty: 'تجميل', tourism: 'معلم', airport: 'مطار', transport: 'نقل', parking: 'باركنك', nature: 'طبيعة', entertainment: 'ترفيه', bakery: 'مخبز وحلويات', area: 'منطقة', street: 'شارع', other: 'مكان' };
let voice: SpeechSynthesisVoice | undefined; const pick = () => { voice = speechSynthesis.getVoices().filter(v => v.lang.startsWith('ar')).sort((a, b) => +b.lang.includes('IQ') - +a.lang.includes('IQ'))[0]; };
if ('speechSynthesis' in window) { pick(); speechSynthesis.onvoiceschanged = pick; }
export let speaker: ((t: string) => void) | null = null; export const setSpeaker = (f: typeof speaker) => { speaker = f; };
export function speak(t: string) {
  t = t.replace(/\(.*?\)/g, ''); if (speaker) return speaker(t); if (!('speechSynthesis' in window)) return;
  speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(t); u.lang = voice?.lang ?? 'ar-SA'; if (voice) u.voice = voice; speechSynthesis.speak(u);
}
