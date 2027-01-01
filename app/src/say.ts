import type { Step } from './brain';
/** Arabic counting: one, dual, 3-10 plural, 11+ singular accusative */
const num = (n: number, one: string, two: string, few: string, many: string) => { const r = n % 100; return n === 1 ? one : n === 2 ? two : r >= 3 && r <= 10 ? `${n} ${few}` : `${n} ${many}`; };
export const mins = (s: number, gen = false) => { const m = Math.max(1, Math.round(s / 60)); return m < 60 ? num(m, 'دقيقة', gen ? 'دقيقتين' : 'دقيقتان', 'دقائق', 'دقيقة') : `${Math.floor(m / 60)} س${m % 60 ? ` ${m % 60} د` : ''}`; };
export const count = (n: number) => num(n, 'بلاغ واحد', 'بلاغان', 'بلاغات', 'بلاغًا'), people = (n: number) => num(n, 'شخص واحد', 'شخصان', 'أشخاص', 'شخصًا');
export const km = (m: number): [string, string] => m < 30 ? ['الآن', ''] : m < 1000 ? [String(m < 300 ? Math.round(m / 10) * 10 : Math.round(m / 50) * 50), 'متر'] : [(m / 1000).toFixed(m < 1e4 ? 1 : 0), 'كم'];
export const kmt = (m: number) => m < 30 ? 'قريب' : km(m).join(' ');
const ORD = ['', 'الأول', 'الثاني', 'الثالث', 'الرابع', 'الخامس', 'السادس'];
export const road = (n: string) => { const [a, r] = n.split('\t'); return a ? a + (r ? ` (${r})` : '') : r ? `طريق ${r}` : ''; };
export function step(s: Step, foot = false): string {
  const n = road(s.n), to = n ? ` إلى ${n}` : '', via = n ? ` باتجاه ${n}` : '', ex = `اسلك المخرج ${ORD[s.x] ?? s.x}`;
  if (foot) { if (s.k === 'roundabout') return `اعبر ${/^(ساحة|تقاطع|فلكة|دوار)/.test(n) ? n : 'الساحة'} بحذر`; if (s.k === 'depart') return n ? `امشِ على ${n}` : 'ابدأ المشي'; if (s.k.startsWith('exit') || s.k.startsWith('keep')) return n ? `تابع المشي على ${n}` : 'تابع المشي'; }
  switch (s.k) {
    case 'depart': return n ? `ابدأ السير على ${n}` : 'ابدأ السير'; case 'right': return `انعطف يمينًا${to}`; case 'left': return `انعطف يسارًا${to}`;
    case 'sharp-right': return `انعطف يمينًا بشدة${to}`; case 'sharp-left': return `انعطف يسارًا بشدة${to}`; case 'keep-right': return `التزم اليمين${via}`; case 'keep-left': return `التزم اليسار${via}`;
    case 'exit-right': return `اسلك المخرج الأيمن${via}`; case 'exit-left': return `اسلك المخرج الأيسر${via}`; case 'uturn': return `استدر للخلف${via}`;
    case 'roundabout': return /^(ساحة|تقاطع|فلكة|دوار)/.test(n) ? `عند ${n}، ${ex}` : `عند الدوار، ${ex}${via}`;
    case 'stop': return `توقّف عند ${s.n}`; case 'arrive': return 'وصلت إلى وجهتك'; default: return n;
  }
}
const DAY: Record<string, string> = { Mo: 'الاثنين', Tu: 'الثلاثاء', We: 'الأربعاء', Th: 'الخميس', Fr: 'الجمعة', Sa: 'السبت', Su: 'الأحد' };
/** only the common shapes of opening_hours; anything unusual is left out rather than shown wrong */
export function hours(s: string): string { if (/^24\/7$/.test(s.trim())) return 'مفتوح على مدار الساعة'; const m = /^(?:(Mo|Tu|We|Th|Fr|Sa|Su)-(Mo|Tu|We|Th|Fr|Sa|Su) )?(\d\d:\d\d)-(\d\d:\d\d)$/.exec(s.trim()); return m ? `${m[1] && m[1] + m[2] !== 'MoSu' ? `${DAY[m[1]]} إلى ${DAY[m[2]]} ` : 'يوميًا '}من ${m[3]} إلى ${m[4]}` : ''; }
export const KIND: Record<string, string> = { accident: 'حادث', closed: 'طريق مغلق', jam: 'ازدحام', checkpoint: 'تأخير عند سيطرة', hole: 'حفرة أو مطب', water: 'مياه في الشارع' };
export const CAT: Record<string, string> = { gate: 'مدخل', food: 'مطعم', cafe: 'مقهى', shop: 'متجر', mall: 'مركز تجاري', market: 'سوق', pharmacy: 'صيدلية', hospital: 'مستشفى', clinic: 'عيادة', mosque: 'جامع', church: 'كنيسة', school: 'مدرسة', university: 'جامعة', hotel: 'فندق', fuel: 'محطة وقود', bank: 'مصرف', gov: 'دائرة حكومية', police: 'شرطة', park: 'متنزه', sport: 'رياضة', car: 'خدمات سيارات', office: 'شركة', beauty: 'تجميل', tourism: 'معلم', airport: 'مطار', transport: 'نقل', parking: 'موقف سيارات', nature: 'طبيعة', entertainment: 'ترفيه', bakery: 'مخبز وحلويات', area: 'منطقة', building: 'مبنى', street: 'شارع', other: 'مكان' };
let voice: SpeechSynthesisVoice | undefined; const pick = () => { voice = speechSynthesis.getVoices().filter(v => v.lang.startsWith('ar')).sort((a, b) => +b.lang.includes('IQ') - +a.lang.includes('IQ'))[0]; };
if ('speechSynthesis' in window) { pick(); speechSynthesis.onvoiceschanged = pick; }
export let speaker: ((t: string) => void) | null = null; export const setSpeaker = (f: typeof speaker) => { speaker = f; };
export function speak(t: string) {
  t = t.replace(/\(.*?\)/g, ''); if (speaker) return speaker(t); if (!('speechSynthesis' in window)) return;
  speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(t); u.lang = voice?.lang ?? 'ar-SA'; if (voice) u.voice = voice; speechSynthesis.speak(u);
}
