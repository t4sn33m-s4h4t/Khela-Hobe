/**
 * Khela Hobe — the 60-card deck.
 *
 * Every card face shows ONLY an illustrated avatar and the politician's name.
 * `fame` (1–3) is hidden data used ONLY by the bot AI. It is never shown on
 * the card face. `bio` appears only in the collection detail modal.
 */

export type GroupId =
  | 'BNP'
  | 'AL'
  | 'Jamaat'
  | 'NCP'
  | 'Interim'
  | 'Jatiya Party'
  | 'Other'
  | 'Media';

export type HairStyle =
  | 'short'
  | 'side'
  | 'wavy'
  | 'curly'
  | 'bald'
  | 'hijab'
  | 'cap';

export type FacialHair = 'none' | 'moustache' | 'beard';
export type Glasses = 'none' | 'round' | 'square';

export interface AvatarConfig {
  skin: string;
  hair: HairStyle;
  hairColor: string;
  facialHair: FacialHair;
  glasses: Glasses;
  /** clothing / shoulders colour */
  shirt: string;
  /** portrait background colour */
  bg: string;
  /** hijab or prayer-cap colour */
  scarf?: string;
}

export interface CardData {
  id: string;
  name: string;
  group: GroupId;
  /** short chip label shown under the name */
  chip: string;
  /** party/group accent colour (chip + top strip) */
  color: string;
  /** hidden bot-AI weight 1–3, never rendered on the card */
  fame: 1 | 2 | 3;
  /** one neutral factual line, shown only in the detail modal */
  bio: string;
  avatar: AvatarConfig;
}

export const GROUP_META: Record<GroupId, { label: string; color: string }> = {
  BNP: { label: 'BNP', color: '#E5484D' },
  AL: { label: 'Awami League', color: '#2E9E5B' },
  Jamaat: { label: 'Jamaat', color: '#C9A227' },
  NCP: { label: 'NCP', color: '#7C5CFF' },
  Interim: { label: 'Interim Govt', color: '#38BDF8' },
  'Jatiya Party': { label: 'Jatiya Party', color: '#FACC15' },
  Other: { label: 'Other Party', color: '#94A3B8' },
  Media: { label: 'Media', color: '#FF7A59' },
};

const SKIN = {
  light: '#F0C8A0',
  mid: '#E2AC7E',
  tan: '#D69A68',
  deep: '#BE8256',
} as const;

const HAIR = {
  black: '#1B1B22',
  dark: '#2E2A26',
  grey: '#8A8D94',
  white: '#D8D8D8',
} as const;

const BG = ['#232B4A', '#2E2140', '#1F2E33', '#33241F', '#262A45', '#1E2B26'] as const;

type Av = Omit<AvatarConfig, 'bg'> & { bg?: string };

let bgCursor = 0;
function av(cfg: Av): AvatarConfig {
  const bg = cfg.bg ?? BG[bgCursor++ % BG.length];
  return { ...cfg, bg };
}

function card(
  id: string,
  name: string,
  group: GroupId,
  fame: 1 | 2 | 3,
  bio: string,
  avatar: AvatarConfig,
): CardData {
  const meta = GROUP_META[group];
  return { id, name, group, chip: meta.label, color: meta.color, fame, bio, avatar };
}

export const CARDS: CardData[] = [
  // ---- Founders & era-defining leaders ----
  card('mujib', 'Sheikh Mujibur Rahman', 'AL', 3,
    'Founding father of Bangladesh; proclaimed independence in 1971.',
    av({ skin: SKIN.mid, hair: 'short', hairColor: HAIR.grey, facialHair: 'moustache', glasses: 'none', shirt: '#3A3F55', scarf: undefined })),
  card('zia', 'Ziaur Rahman', 'BNP', 3,
    'Army officer who read the declaration of independence; founded the BNP in 1978.',
    av({ skin: SKIN.mid, hair: 'short', hairColor: HAIR.black, facialHair: 'moustache', glasses: 'none', shirt: '#2E4038' })),
  card('ershad', 'Hussain Muhammad Ershad', 'Jatiya Party', 3,
    'Army chief turned president (1982–1990); founded the Jatiya Party.',
    av({ skin: SKIN.mid, hair: 'short', hairColor: HAIR.grey, facialHair: 'moustache', glasses: 'round', shirt: '#4A3A1E' })),
  card('khaleda', 'Khaleda Zia', 'BNP', 3,
    "Bangladesh's first woman prime minister; long-time BNP chairperson.",
    av({ skin: SKIN.light, hair: 'hijab', hairColor: HAIR.grey, facialHair: 'none', glasses: 'none', shirt: '#5B2A35', scarf: '#8A4B5E' })),
  card('hasina', 'Sheikh Hasina', 'AL', 3,
    'Prime minister 1996–2001 and 2009–2024; left office during the July 2024 uprising.',
    av({ skin: SKIN.light, hair: 'short', hairColor: HAIR.grey, facialHair: 'none', glasses: 'round', shirt: '#2F5D43' })),
  card('tarique', 'Tarique Rahman', 'BNP', 3,
    'BNP chairman; became prime minister after the February 2026 election.',
    av({ skin: SKIN.mid, hair: 'side', hairColor: HAIR.black, facialHair: 'none', glasses: 'none', shirt: '#40222A' })),

  // ---- BNP ----
  card('fakhrul', 'Mirza Fakhrul Islam Alamgir', 'BNP', 2,
    'BNP secretary general and its most visible spokesperson for a decade.',
    av({ skin: SKIN.mid, hair: 'short', hairColor: HAIR.grey, facialHair: 'none', glasses: 'square', shirt: '#33354A' })),
  card('salahuddin', 'Salahuddin Ahmed', 'BNP', 2,
    'Senior BNP leader and member of its standing committee.',
    av({ skin: SKIN.mid, hair: 'short', hairColor: HAIR.dark, facialHair: 'none', glasses: 'square', shirt: '#2E3A2E' })),
  card('khasru', 'Amir Khasru Mahmud Chowdhury', 'BNP', 2,
    'BNP standing committee member; former commerce minister.',
    av({ skin: SKIN.tan, hair: 'short', hairColor: HAIR.grey, facialHair: 'none', glasses: 'square', shirt: '#3A2F2F' })),
  card('rizvi', 'Ruhul Kabir Rizvi', 'BNP', 2,
    'BNP senior joint secretary general; the face of its daily press briefings.',
    av({ skin: SKIN.mid, hair: 'short', hairColor: HAIR.white, facialHair: 'moustache', glasses: 'round', shirt: '#2E2E3A' })),
  card('abbas', 'Mirza Abbas', 'BNP', 2,
    'BNP standing committee member; former mayor of Dhaka.',
    av({ skin: SKIN.tan, hair: 'short', hairColor: HAIR.grey, facialHair: 'none', glasses: 'none', shirt: '#3A2E2E' })),
  card('mosharraf', 'Khandaker Mosharraf Hossain', 'BNP', 2,
    'BNP standing committee member and former minister.',
    av({ skin: SKIN.mid, hair: 'short', hairColor: HAIR.grey, facialHair: 'none', glasses: 'square', shirt: '#2E3540' })),
  card('gayeshwar', 'Gayeshwar Chandra Roy', 'BNP', 1,
    'Veteran BNP standing committee member from the Hindu community.',
    av({ skin: SKIN.tan, hair: 'short', hairColor: HAIR.white, facialHair: 'none', glasses: 'round', shirt: '#40382A' })),
  card('tuku', 'Iqbal Hasan Mahmud Tuku', 'BNP', 1,
    'BNP leader and former state minister for power.',
    av({ skin: SKIN.mid, hair: 'side', hairColor: HAIR.black, facialHair: 'moustache', glasses: 'none', shirt: '#2A3440' })),
  card('zubaida', 'Zubaida Rahman', 'BNP', 2,
    'Physician; wife of Tarique Rahman; returned to Bangladesh in 2025.',
    av({ skin: SKIN.light, hair: 'hijab', hairColor: HAIR.black, facialHair: 'none', glasses: 'none', shirt: '#40222A', scarf: '#6B3A4A' })),

  // ---- Jamaat ----
  card('shafiqur', 'Shafiqur Rahman', 'Jamaat', 2,
    'Ameer of Jamaat-e-Islami; led the party to its best-ever result in 2026.',
    av({ skin: SKIN.mid, hair: 'cap', hairColor: HAIR.white, facialHair: 'beard', glasses: 'none', shirt: '#3A3320', scarf: '#E8E2D0' })),
  card('porwar', 'Mia Golam Porwar', 'Jamaat', 2,
    'Jamaat secretary general and senior leader.',
    av({ skin: SKIN.tan, hair: 'cap', hairColor: HAIR.grey, facialHair: 'beard', glasses: 'square', shirt: '#2E2A1E', scarf: '#E8E2D0' })),
  card('azharul', 'ATM Azharul Islam', 'Jamaat', 1,
    'Senior Jamaat leader; former assistant secretary general.',
    av({ skin: SKIN.mid, hair: 'cap', hairColor: HAIR.white, facialHair: 'beard', glasses: 'none', shirt: '#33301E', scarf: '#E8E2D0' })),
  card('azad', 'Hamidur Rahman Azad', 'Jamaat', 1,
    'Jamaat leader and former member of parliament.',
    av({ skin: SKIN.mid, hair: 'short', hairColor: HAIR.black, facialHair: 'beard', glasses: 'none', shirt: '#2E2A24' })),

  // ---- NCP / July generation ----
  card('nahid', 'Nahid Islam', 'NCP', 2,
    'July uprising coordinator; convener of the National Citizen Party.',
    av({ skin: SKIN.mid, hair: 'short', hairColor: HAIR.black, facialHair: 'none', glasses: 'round', shirt: '#2E2A4A' })),
  card('akhtar', 'Akhtar Hossain', 'NCP', 2,
    'NCP member secretary; former DUCSU social service secretary.',
    av({ skin: SKIN.tan, hair: 'short', hairColor: HAIR.black, facialHair: 'beard', glasses: 'none', shirt: '#3A2A3A' })),
  card('patwari', 'Nasir Uddin Patwari', 'NCP', 2,
    'NCP chief coordinator; a leading voice of the July uprising.',
    av({ skin: SKIN.mid, hair: 'short', hairColor: HAIR.black, facialHair: 'beard', glasses: 'square', shirt: '#2A2A3A' })),
  card('hasnat', 'Hasnat Abdullah', 'NCP', 2,
    'July uprising coordinator and NCP chief organiser (south).',
    av({ skin: SKIN.mid, hair: 'short', hairColor: HAIR.black, facialHair: 'beard', glasses: 'none', shirt: '#33272E' })),
  card('sarjis', 'Sarjis Alam', 'NCP', 2,
    'July uprising coordinator and NCP chief organiser (north).',
    av({ skin: SKIN.light, hair: 'side', hairColor: HAIR.black, facialHair: 'none', glasses: 'none', shirt: '#2E3040' })),
  card('tasnim', 'Tasnim Jara', 'NCP', 2,
    'Physician and NCP senior joint convener.',
    av({ skin: SKIN.light, hair: 'hijab', hairColor: HAIR.black, facialHair: 'none', glasses: 'none', shirt: '#3A2A44', scarf: '#5B4A72' })),
  card('samantha', 'Samantha Sharmin', 'NCP', 1,
    'NCP senior joint convener and spokesperson.',
    av({ skin: SKIN.light, hair: 'hijab', hairColor: HAIR.black, facialHair: 'none', glasses: 'none', shirt: '#33303E', scarf: '#4A3A55' })),
  card('umama', 'Umama Fatema', 'NCP', 1,
    'NCP spokesperson and student leader.',
    av({ skin: SKIN.light, hair: 'hijab', hairColor: HAIR.black, facialHair: 'none', glasses: 'round', shirt: '#2E2A3A', scarf: '#54405E' })),
  card('adeeb', 'Ariful Islam Adeeb', 'NCP', 1,
    'NCP organiser and July uprising activist.',
    av({ skin: SKIN.mid, hair: 'short', hairColor: HAIR.black, facialHair: 'beard', glasses: 'none', shirt: '#2A3038' })),

  // ---- Interim government ----
  card('yunus', 'Muhammad Yunus', 'Interim', 3,
    'Nobel Peace laureate; chief adviser of the interim government, 2024–2026.',
    av({ skin: SKIN.mid, hair: 'short', hairColor: HAIR.white, facialHair: 'moustache', glasses: 'round', shirt: '#2E3A44' })),
  card('mahfuj', 'Mahfuj Alam', 'Interim', 2,
    'July uprising coordinator; adviser in the interim government.',
    av({ skin: SKIN.mid, hair: 'short', hairColor: HAIR.black, facialHair: 'beard', glasses: 'round', shirt: '#33302A' })),
  card('asifm', 'Asif Mahmud', 'Interim', 2,
    'July uprising coordinator; adviser in the interim government.',
    av({ skin: SKIN.mid, hair: 'short', hairColor: HAIR.black, facialHair: 'none', glasses: 'none', shirt: '#2A2E3A' })),
  card('asifn', 'Asif Nazrul', 'Interim', 2,
    'Law professor and writer; law adviser in the interim government.',
    av({ skin: SKIN.tan, hair: 'short', hairColor: HAIR.grey, facialHair: 'moustache', glasses: 'square', shirt: '#333A2E' })),
  card('adilur', 'Adilur Rahman Khan', 'Interim', 1,
    'Human-rights activist; industries adviser in the interim government.',
    av({ skin: SKIN.mid, hair: 'short', hairColor: HAIR.grey, facialHair: 'none', glasses: 'square', shirt: '#2E3338' })),
  card('salehuddin', 'Salehuddin Ahmed', 'Interim', 2,
    'Economist and former central bank governor; finance adviser.',
    av({ skin: SKIN.tan, hair: 'short', hairColor: HAIR.grey, facialHair: 'none', glasses: 'square', shirt: '#2A3038' })),
  card('rizwana', 'Rizwana Hasan', 'Interim', 2,
    'Environmental lawyer; environment adviser in the interim government.',
    av({ skin: SKIN.light, hair: 'short', hairColor: HAIR.black, facialHair: 'none', glasses: 'round', shirt: '#24402E' })),

  // ---- Jatiya Party ----
  card('gmquader', 'GM Quader', 'Jatiya Party', 2,
    'Chairman of the Jatiya Party (Ershad faction).',
    av({ skin: SKIN.mid, hair: 'short', hairColor: HAIR.grey, facialHair: 'moustache', glasses: 'none', shirt: '#4A3E1E' })),
  card('chunnu', 'Mujibul Haque Chunnu', 'Jatiya Party', 1,
    'Jatiya Party secretary general.',
    av({ skin: SKIN.tan, hair: 'short', hairColor: HAIR.grey, facialHair: 'none', glasses: 'none', shirt: '#3E3418' })),
  card('anisul', 'Anisul Islam Mahmud', 'Jatiya Party', 1,
    'Senior Jatiya Party leader and former minister.',
    av({ skin: SKIN.mid, hair: 'short', hairColor: HAIR.grey, facialHair: 'none', glasses: 'square', shirt: '#40341C' })),

  // ---- Other parties ----
  card('nur', 'Nurul Haque Nur', 'Other', 2,
    'Former DUCSU vice-president; president of Gono Odhikar Parishad.',
    av({ skin: SKIN.mid, hair: 'short', hairColor: HAIR.black, facialHair: 'moustache', glasses: 'none', shirt: '#3A2E2A' })),
  card('rashed', 'Rashed Khan', 'Other', 1,
    'Gono Odhikar Parishad leader and quota-reform activist.',
    av({ skin: SKIN.mid, hair: 'short', hairColor: HAIR.black, facialHair: 'beard', glasses: 'none', shirt: '#2E2A2E' })),
  card('saki', 'Zonayed Saki', 'Other', 2,
    'Chief coordinator of Ganosamhati Andolon.',
    av({ skin: SKIN.tan, hair: 'short', hairColor: HAIR.black, facialHair: 'beard', glasses: 'square', shirt: '#33302A' })),
  card('manna', 'Mahmudur Rahman Manna', 'Other', 1,
    'President of Nagorik Oikya; veteran left-leaning politician.',
    av({ skin: SKIN.mid, hair: 'short', hairColor: HAIR.grey, facialHair: 'none', glasses: 'square', shirt: '#2E2E36' })),
  card('andaleeve', 'Andaleeve Rahman', 'Other', 1,
    'President of the Liberal Democratic Party (LDP).',
    av({ skin: SKIN.mid, hair: 'side', hairColor: HAIR.black, facialHair: 'moustache', glasses: 'square', shirt: '#2A2E38' })),
  card('bobby', 'Bobby Hajjaj', 'Other', 1,
    'Chairman of the Nationalist Democratic Movement (NDM).',
    av({ skin: SKIN.mid, hair: 'short', hairColor: HAIR.black, facialHair: 'beard', glasses: 'none', shirt: '#332A2E' })),
  card('reza', 'Reza Kibria', 'Other', 1,
    'Economist; former convener of Gono Odhikar Parishad.',
    av({ skin: SKIN.tan, hair: 'short', hairColor: HAIR.grey, facialHair: 'none', glasses: 'round', shirt: '#2E3038' })),

  // ---- Media ----
  card('pinaki', 'Pinaki Bhattacharya', 'Media', 2,
    'Paris-based activist and YouTuber with more than 4 million subscribers.',
    av({ skin: SKIN.mid, hair: 'short', hairColor: HAIR.black, facialHair: 'moustache', glasses: 'round', shirt: '#3A2430' })),
  card('elias', 'Elias Hossain', 'Media', 2,
    'Former Ekushey TV crime reporter; now a US-based political YouTuber.',
    av({ skin: SKIN.mid, hair: 'short', hairColor: HAIR.black, facialHair: 'beard', glasses: 'none', shirt: '#2A2430' })),
  card('kanak', 'Kanak Sarwar', 'Media', 1,
    'Veteran journalist and host of a popular exile-run talk show.',
    av({ skin: SKIN.tan, hair: 'short', hairColor: HAIR.grey, facialHair: 'none', glasses: 'square', shirt: '#2E2A34' })),
  card('zulkarnain', 'Zulkarnain Saer Khan', 'Media', 1,
    'Investigative journalist known by the pen name Sami.',
    av({ skin: SKIN.mid, hair: 'short', hairColor: HAIR.black, facialHair: 'beard', glasses: 'round', shirt: '#24303A' })),
  card('tasneem', 'Tasneem Khalil', 'Media', 1,
    'Journalist and editor of Netra News.',
    av({ skin: SKIN.mid, hair: 'short', hairColor: HAIR.black, facialHair: 'none', glasses: 'square', shirt: '#2A2E36' })),
  card('mahmudur', 'Mahmudur Rahman', 'Media', 2,
    'Editor of the daily Amar Desh.',
    av({ skin: SKIN.tan, hair: 'short', hairColor: HAIR.grey, facialHair: 'none', glasses: 'square', shirt: '#33302E' })),
  card('farhad', 'Farhad Mazhar', 'Media', 1,
    'Philosopher, poet and activist; a familiar face on talk shows.',
    av({ skin: SKIN.mid, hair: 'short', hairColor: HAIR.white, facialHair: 'beard', glasses: 'round', shirt: '#2E2A28' })),

  // ---- More well-known names ----
  card('joy', 'Sajeeb Wazed Joy', 'AL', 2,
    'IT adviser to the former prime minister; son of Sheikh Hasina.',
    av({ skin: SKIN.mid, hair: 'short', hairColor: HAIR.black, facialHair: 'none', glasses: 'square', shirt: '#2F3A2E' })),
  card('obaidul', 'Obaidul Quader', 'AL', 2,
    'Former general secretary of the Awami League.',
    av({ skin: SKIN.tan, hair: 'short', hairColor: HAIR.grey, facialHair: 'none', glasses: 'square', shirt: '#2E4038' })),
  card('saima', 'Saima Wazed', 'AL', 1,
    'Psychologist; WHO regional director for South-East Asia.',
    av({ skin: SKIN.light, hair: 'hijab', hairColor: HAIR.black, facialHair: 'none', glasses: 'none', shirt: '#3A2A3E', scarf: '#5E3A4E' })),
  card('rehana', 'Sheikh Rehana', 'AL', 1,
    'Younger daughter of Sheikh Mujibur Rahman.',
    av({ skin: SKIN.light, hair: 'short', hairColor: HAIR.grey, facialHair: 'none', glasses: 'none', shirt: '#3E2A30' })),
  card('farooki', 'Mostofa Sarwar Farooki', 'Interim', 2,
    'Filmmaker; cultural affairs adviser in the interim government.',
    av({ skin: SKIN.mid, hair: 'short', hairColor: HAIR.black, facialHair: 'beard', glasses: 'round', shirt: '#2A2A30' })),
  card('ishraque', 'Ishraque Hossain', 'BNP', 2,
    'BNP leader; former mayoral candidate for Dhaka South.',
    av({ skin: SKIN.mid, hair: 'side', hairColor: HAIR.black, facialHair: 'moustache', glasses: 'none', shirt: '#33262A' })),
  card('tabith', 'Tabith Awal', 'BNP', 1,
    'BNP leader and former mayoral candidate for Dhaka North.',
    av({ skin: SKIN.mid, hair: 'short', hairColor: HAIR.black, facialHair: 'none', glasses: 'none', shirt: '#2A2E34' })),
  card('aliriaz', 'Ali Riaz', 'Interim', 1,
    'Political scientist; headed the constitutional reform commission.',
    av({ skin: SKIN.tan, hair: 'short', hairColor: HAIR.grey, facialHair: 'none', glasses: 'square', shirt: '#2E2E3A' })),
];

export const CARD_MAP: Map<string, CardData> = new Map(CARDS.map((c) => [c.id, c]));

export function getCard(id: string): CardData {
  const c = CARD_MAP.get(id);
  if (!c) throw new Error(`Unknown card id: ${id}`);
  return c;
}

export const ALL_CARD_IDS: string[] = CARDS.map((c) => c.id);

export const GROUPS: GroupId[] = [
  'BNP',
  'AL',
  'Jamaat',
  'NCP',
  'Interim',
  'Jatiya Party',
  'Other',
  'Media',
];
