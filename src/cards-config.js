/**
 * Multi-act card pool, pack branding, and shared background.
 * This file is the single data entry: swap sample photos / stories here to customize.
 *
 * Demo ships with two playable acts (4 + 6 photo cards). Add more acts by appending
 * to ACTS and listing their ids in PLAY_ORDER. Layouts for 4 / 6 / 9 cards are already
 * supported by the match UI.
 */

export const ASSET_CACHE = '20261205-template';

/** Pack cover shown on every act until you assign per-act covers */
export const PACK_COVER_IMAGE = 'assets/pack/cover.jpg';

/** Soft journal / watercolor wash shared by stage + match scenes */
export const SHARED_BACKGROUND = 'assets/backgrounds/journal.jpg';

/** @deprecated kept for older imports */
export const ACT1_BACKGROUND = SHARED_BACKGROUND;

const PHOTO_FRAME = 'linear-gradient(155deg, #f4ebe3 0%, #d9c4b4 48%, #8c6d5e 100%)';
const PHOTO_PLAQUE = 'linear-gradient(180deg, rgba(252, 246, 242, 0.94), rgba(238, 225, 216, 0.96))';

function photoCard({ id, name, tag, trait, serial, image, artPosition, frameBg, plaqueBg, edgeColor, textColor, windowBg }) {
  return {
    id,
    name,
    tag,
    trait,
    serial,
    rarity: 'photo',
    rarityMark: '',
    rarityLabel: '',
    frameBg: frameBg || PHOTO_FRAME,
    plaqueBg: plaqueBg || PHOTO_PLAQUE,
    edgeColor: edgeColor || '#8c6d5e',
    textColor: textColor || '#231712',
    windowBg: windowBg || '#1a1410',
    artPosition: artPosition || 'center 46%',
    fullArtImage: image,
  };
}

function countWord(count) {
  if (count === 4) return 'FOUR';
  if (count === 6) return 'SIX';
  if (count === 9) return 'NINE';
  return String(count);
}

function brandFor(lot, footerLeft, { count = 4 } = {}) {
  const word = countWord(count);
  return {
    logo: 'LOVE COLLECTIBLE',
    seriesCode: lot,
    tearHint: '◀ TEAR SEAL ⟶',
    footerLeft,
    footerRight: `${count} PHOTO CARDS`,
    microSpec: `MEMORY EDITION · ${word} PHOTO CARDS`,
    backHeadline: `${count} Memory Photos\nThis Pack, Every Time`,
    backSpec: `AUTHENTIC MYLAR FOIL PACK · LOT ${lot.replace(' · ', '-')}`,
  };
}

export const ACTS = [
  {
    id: 'act0',
    index: 0,
    title: 'Demo Act 0',
    subtitle: 'Demo',
    storyKicker: 'Demo Act 0',
    story: '把这张故事换成你自己的正文。撕开卡包、翻开照片、拖拽配对完成后，这里会出现在右侧故事栏里——由虚到实慢慢浮现。',
    cover: PACK_COVER_IMAGE,
    coverSource: 'sample abstract cover',
    background: SHARED_BACKGROUND,
    playable: true,
    brand: brandFor('DEMO · 00', 'S00 // DEMO'),
    cards: [
      photoCard({
        id: 'sample-act0-01',
        name: '把这张换成你的照片',
        tag: 'SAMPLE',
        trait: '示例卡面 01',
        serial: '001/004',
        image: 'assets/cards/sample-act0-01.jpg',
        artPosition: 'center 46%',
      }),
      photoCard({
        id: 'sample-act0-02',
        name: '第二张示例照片',
        tag: 'SAMPLE',
        trait: '示例卡面 02',
        serial: '002/004',
        image: 'assets/cards/sample-act0-02.jpg',
        artPosition: 'center 46%',
        frameBg: 'linear-gradient(155deg, #f3e2c4 0%, #d0895c 48%, #7a3d22 100%)',
        edgeColor: '#8c4e28',
      }),
      photoCard({
        id: 'sample-act0-03',
        name: '第三张示例照片',
        tag: 'SAMPLE',
        trait: '示例卡面 03',
        serial: '003/004',
        image: 'assets/cards/sample-act0-03.jpg',
        artPosition: 'center 46%',
        frameBg: 'linear-gradient(155deg, #d9e4f8 0%, #6f7fb8 48%, #2c3a6e 100%)',
        edgeColor: '#3a4a78',
      }),
      photoCard({
        id: 'sample-act0-04',
        name: '第四张示例照片',
        tag: 'SAMPLE',
        trait: '示例卡面 04',
        serial: '004/004',
        image: 'assets/cards/sample-act0-04.jpg',
        artPosition: 'center 46%',
        frameBg: 'linear-gradient(155deg, #f6d9b8 0%, #d86a2c 48%, #8a2c12 100%)',
        edgeColor: '#8a3a14',
      }),
    ],
  },
  {
    id: 'act1',
    index: 1,
    title: 'Demo Act 1',
    subtitle: 'Start',
    storyKicker: 'Demo Act 1',
    story: '这里写你的故事正文。这一幕有六张卡，用来示范 6 卡布局。通关全部示范幕之后，会进入爱心粒子墙终章——握拳或点屏幕会弹出拍立得照片。',
    cover: PACK_COVER_IMAGE,
    coverSource: 'sample abstract cover',
    background: SHARED_BACKGROUND,
    playable: true,
    brand: brandFor('START · 01', 'S01 // START', { count: 6 }),
    cards: [
      photoCard({
        id: 'sample-act1-01',
        name: '把这张换成你的照片',
        tag: 'DEMO',
        trait: '示例卡面 A',
        serial: '001/006',
        image: 'assets/cards/sample-act1-01.jpg',
      }),
      photoCard({
        id: 'sample-act1-02',
        name: '示例照片二',
        tag: 'DEMO',
        trait: '示例卡面 B',
        serial: '002/006',
        image: 'assets/cards/sample-act1-02.jpg',
        frameBg: 'linear-gradient(155deg, #f3e2c4 0%, #e0b56a 48%, #8a5a1e 100%)',
        edgeColor: '#8c5e14',
      }),
      photoCard({
        id: 'sample-act1-03',
        name: '示例照片三',
        tag: 'DEMO',
        trait: '示例卡面 C',
        serial: '003/006',
        image: 'assets/cards/sample-act1-03.jpg',
        edgeColor: '#5c564e',
      }),
      photoCard({
        id: 'sample-act1-04',
        name: '示例照片四',
        tag: 'DEMO',
        trait: '示例卡面 D',
        serial: '004/006',
        image: 'assets/cards/sample-act1-04.jpg',
        frameBg: 'linear-gradient(155deg, #f8d7e6 0%, #e89ab8 48%, #a13d68 100%)',
        edgeColor: '#8c3a58',
      }),
      photoCard({
        id: 'sample-act1-05',
        name: '示例照片五',
        tag: 'DEMO',
        trait: '示例卡面 E',
        serial: '005/006',
        image: 'assets/cards/sample-act1-05.jpg',
        frameBg: 'linear-gradient(155deg, #e8f4f8 0%, #7ab8d0 48%, #2a6888 100%)',
        edgeColor: '#2a6888',
      }),
      photoCard({
        id: 'sample-act1-06',
        name: '示例照片六',
        tag: 'DEMO',
        trait: '示例卡面 F',
        serial: '006/006',
        image: 'assets/cards/sample-act1-06.jpg',
        frameBg: 'linear-gradient(155deg, #e4f0e0 0%, #4a8a58 48%, #1a4a28 100%)',
        edgeColor: '#1a4a28',
      }),
    ],
  },
];

/** Play order: clear every listed act, then the heart-wall ending unlocks. */
const PLAY_ORDER = ['act0', 'act1'];
export const PLAYABLE_ACTS = PLAY_ORDER.map((id) => ACTS.find((act) => act.id === id)).filter((act) => act?.playable);

/** Binder + ending wall pull from every playable card */
export const CARD_POOL = PLAYABLE_ACTS.flatMap((act) => act.cards);

export const PACK_BRAND = PLAYABLE_ACTS[0].brand;

export const PACK_THEMES = [
  { name: 'COBALT', code: 'CBL-01', color: '#1e38dc', highlight: '#7ba2ff', shadow: '#081042' },
  { name: 'CRIMSON', code: 'CRM-02', color: '#cc292b', highlight: '#ff8566', shadow: '#3d070c' },
  { name: 'VIOLET', code: 'VLT-03', color: '#5928db', highlight: '#b594ff', shadow: '#180742' },
  { name: 'EMERALD', code: 'EMR-04', color: '#0b7d5e', highlight: '#63ebb9', shadow: '#04291f' },
  { name: 'OBSIDIAN', code: 'OBS-05', color: '#1d2336', highlight: '#8a9bc4', shadow: '#070912' },
  { name: 'ROSE', code: 'RSE-06', color: '#c42b74', highlight: '#ff91c7', shadow: '#3d0823' },
];

export const RARITY_META = {
  common: { rank: 1, aura: 'rgba(180, 195, 220, 0.0)', shockColor: '#ffffff', autoFlip: true },
  rare: { rank: 2, aura: '#7c6bff', shockColor: '#9b8cff', autoFlip: false },
  holo: { rank: 3, aura: '#3ad8ff', shockColor: '#5ce6ff', autoFlip: false },
  ultra: { rank: 4, aura: '#ffbe2e', shockColor: '#ffd454', autoFlip: false },
  secret: { rank: 5, aura: '#ff5cd6', shockColor: '#ff7ae6', autoFlip: false },
  photo: { rank: 2, aura: 'rgba(0, 0, 0, 0)', shockColor: '#ffffff', autoFlip: false },
};

export const MASCOT_CONFIG = {
  image: PLAYABLE_ACTS[0].cover,
  rigged: false,
};
