/**
 * Real stations, heard over the internet. Each address is the broadcaster's own and is played straight from
 * its server. Only stations whose terms do not rule that out are here: see `docs/live-radio.md` for what
 * was read, and read a station's terms before adding it.
 */
export const REGIONS = {
  mk: 'North Macedonia',
  skg: 'Thessaloniki',
  usa: 'USA',
  world: 'World',
} as const;
export type Region = keyof typeof REGIONS;

export interface LiveStation {
  id: string;
  name: string;
  city: string;
  region: Region;
  /** An endless MP3 or AAC file. No playlists, as most browsers cannot play those by themselves. */
  url: string;
}

const LIST = [
  {
    id: 'antenna5',
    name: 'Antenna 5',
    city: 'Skopje',
    region: 'mk',
    url: 'https://antenna5stream.neotel.mk/live128',
  },
  { id: 'sky', name: 'Sky Radio 102.5', city: 'Skopje', region: 'mk', url: 'https://s1.skyradio.com.mk/;' },
  {
    id: 'fortuna',
    name: 'Radio Fortuna 96.8',
    city: 'Skopje',
    region: 'mk',
    url: 'https://radiofortuna.ipradio.mk/;',
  },
  { id: 'samo', name: 'Samo MK', city: 'Skopje', region: 'mk', url: 'https://radiostream.neotel.mk/samomk' },
  {
    id: 'rock1055',
    name: '1055 Rock',
    city: 'Thessaloniki',
    region: 'skg',
    url: 'https://radio.1055rock.gr:31056/live',
  },
  {
    id: 'focus',
    name: 'Focus FM 103.6',
    city: 'Thessaloniki',
    region: 'skg',
    url: 'https://ice.greekstream.net/focusfm',
  },
  {
    id: 'libero',
    name: 'Libero 107.4',
    city: 'Thessaloniki',
    region: 'skg',
    url: 'https://radio.libero.fm:10770/live',
  },
  {
    id: 'skyline',
    name: 'Skyline',
    city: 'Thessaloniki',
    region: 'skg',
    url: 'https://a10.asurahosting.com:8140/radio.mp3',
  },
  {
    id: 'kexp',
    name: 'KEXP 90.3',
    city: 'Seattle',
    region: 'usa',
    url: 'https://kexp.streamguys1.com/kexp160.aac',
  },
  {
    id: 'kutx',
    name: 'KUTX 98.9',
    city: 'Austin',
    region: 'usa',
    url: 'https://streams.kut.org/4428_192.mp3?aw_0_1st.playerid=kutx-free',
  },
  {
    id: 'wfmu',
    name: 'WFMU 91.1',
    city: 'Jersey City',
    region: 'usa',
    url: 'https://stream0.wfmu.org/freeform-128k',
  },
  {
    id: 'wfuv',
    name: 'WFUV 90.7',
    city: 'New York',
    region: 'usa',
    url: 'https://onair.wfuv.org/onair-hi',
  },
  {
    id: 'dublab',
    name: 'dublab',
    city: 'Los Angeles',
    region: 'usa',
    url: 'https://dublab.out.airtime.pro/dublab_a',
  },
  {
    id: 'paradise',
    name: 'Radio Paradise',
    city: 'California',
    region: 'world',
    url: 'https://stream.radioparadise.com/aac-128',
  },
  {
    id: 'nts',
    name: 'NTS 1',
    city: 'London',
    region: 'world',
    url: 'https://stream-relay-geo.ntslive.net/stream',
  },
  {
    id: 'dlf',
    name: 'Deutschlandfunk Kultur',
    city: 'Berlin',
    region: 'world',
    url: 'https://st02.sslstream.dlf.de/dlf/02/128/mp3/stream.mp3?aggregator=web',
  },
  {
    id: 'swissjazz',
    name: 'Radio Swiss Jazz',
    city: 'Basel',
    region: 'world',
    url: 'https://stream.srg-ssr.ch/srgssr/rsj/mp3/128',
  },
  {
    id: 'swissclassic',
    name: 'Radio Swiss Classic',
    city: 'Basel',
    region: 'world',
    url: 'https://stream.srg-ssr.ch/srgssr/rsc_de/mp3/128',
  },
] as const satisfies readonly LiveStation[];

export type LiveId = (typeof LIST)[number]['id'];
export const LIVE: readonly (LiveStation & { id: LiveId })[] = LIST;
export const LIVE_IDS: readonly LiveId[] = LIVE.map((s) => s.id);
export const liveStation = (id: LiveId): LiveStation => LIVE.find((s) => s.id === id)!;
