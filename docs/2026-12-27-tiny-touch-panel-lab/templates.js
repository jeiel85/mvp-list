// Built-in starter templates. Each one is lint-clean at its recommended resolution.
import { APP_VERSION, clampWidget, createWidget, defaultDevice } from './logic.js';

const C = {
  card: '#111821',
  panel: '#1c2530',
  text: '#e8eef5',
  muted: '#cbd5e1',
  primary: '#1d4ed8',
  white: '#ffffff',
  sky: '#7dd3fc',
  blue: '#38bdf8',
  green: '#34d399',
  lime: '#22c55e',
  amber: '#f59e0b',
  paleBlue: '#bfdbfe',
};

function w(type, id, x, y, width, height, extra = {}) {
  return createWidget(type, { ...extra, id: `tpl-${id}`, x, y, w: width, h: height });
}

const LIGHTING = {
  id: 'lighting',
  name: '조명 제어',
  summary: '거실 조명 3개와 전체 소등 버튼, 밝기 슬라이더를 한 화면에 모았어요.',
  device: { ...defaultDevice(), w: 320, h: 240, shape: 'rect', grid: 8 },
  pages: [
    {
      name: '조명',
      widgets: [
        w('label', 'title', 16, 12, 288, 32, { text: '거실 조명', fontSize: 18 }),
        w('toggle', 'main', 16, 56, 136, 56, { text: '메인 등', value: true, accent: C.lime }),
        w('toggle', 'mood', 168, 56, 136, 56, { text: '간접 등', value: false, accent: C.lime }),
        w('toggle', 'stand', 16, 124, 136, 56, { text: '스탠드', value: true, accent: C.lime }),
        w('button', 'alloff', 168, 124, 136, 56, { text: '전체 끄기', bg: C.primary, fg: C.white, accent: C.paleBlue }),
        w('slider', 'bright', 16, 192, 288, 44, { text: '밝기', value: 60, unit: '%', fontSize: 14, accent: C.blue }),
      ],
    },
  ],
};

const CLIMATE = {
  id: 'climate',
  name: '실내 온도',
  summary: '거실·침실 온도와 습도, 공기질 게이지를 보여 주는 센서 대시보드예요.',
  device: { ...defaultDevice(), w: 320, h: 240, shape: 'rect', grid: 8 },
  pages: [
    {
      name: '우리 집',
      widgets: [
        w('label', 'title', 16, 12, 288, 32, { text: '우리 집 온도', fontSize: 18 }),
        w('sensor', 'living', 16, 56, 136, 80, { text: '거실', unit: '°C', value: 23.5, fontSize: 13, accent: C.sky }),
        w('sensor', 'bed', 168, 56, 136, 80, { text: '침실', unit: '°C', value: 21.8, fontSize: 13, accent: C.sky }),
        w('sensor', 'humid', 16, 148, 136, 76, { text: '습도', unit: '%', value: 48, fontSize: 13, accent: C.sky }),
        w('gauge', 'air', 200, 140, 96, 96, { text: '공기질', unit: '%', value: 72, fontSize: 13, accent: C.green }),
      ],
    },
  ],
};

const MEDIA = {
  id: 'media',
  name: '미디어 플레이어',
  summary: '재생 버튼과 볼륨 슬라이더, 최근 재생 미니 차트가 있는 가로형 화면이에요.',
  device: { ...defaultDevice(), w: 480, h: 320, shape: 'rect', grid: 8 },
  pages: [
    {
      name: '플레이어',
      widgets: [
        w('label', 'title', 24, 20, 432, 40, { text: '지금 재생 중', fontSize: 20 }),
        w('label', 'track', 24, 68, 432, 48, { text: '빗소리와 재즈', fontSize: 22 }),
        w('button', 'prev', 24, 136, 120, 64, { text: '이전', fontSize: 18, bg: C.panel, fg: C.text, accent: C.blue }),
        w('button', 'play', 168, 136, 144, 64, { text: '재생', fontSize: 20, bg: C.primary, fg: C.white, accent: C.paleBlue }),
        w('button', 'next', 336, 136, 120, 64, { text: '다음', fontSize: 18, bg: C.panel, fg: C.text, accent: C.blue }),
        w('slider', 'volume', 24, 216, 288, 56, { text: '볼륨', value: 65, unit: '%', fontSize: 15, accent: C.blue }),
        w('chart', 'history', 336, 216, 120, 84, { text: '최근 재생', unit: '곡', fontSize: 13, accent: C.amber }),
      ],
    },
  ],
};

const SECURITY = {
  id: 'security',
  name: '현관 보안',
  summary: '240×240 원형 화면에 맞춘 현관 잠금·조명·온도 위젯이에요.',
  device: { ...defaultDevice(), w: 240, h: 240, shape: 'round', grid: 8 },
  pages: [
    {
      name: '현관',
      widgets: [
        w('label', 'title', 72, 20, 96, 26, { text: '현관', fontSize: 16 }),
        w('toggle', 'lock', 64, 50, 112, 48, { text: '잠금', value: true, fontSize: 14, accent: C.lime }),
        w('button', 'light', 64, 104, 112, 48, { text: '현관등', fontSize: 14, bg: C.primary, fg: C.white, accent: C.paleBlue }),
        w('sensor', 'temp', 64, 158, 112, 62, { text: '온도', unit: '°C', value: 23.5, fontSize: 12, accent: C.sky }),
      ],
    },
  ],
};

export const TEMPLATES = [LIGHTING, CLIMATE, MEDIA, SECURITY];

export function projectFromTemplate(template) {
  const source = typeof template === 'string' ? TEMPLATES.find((t) => t.id === template) : template;
  if (!source) throw new Error('템플릿을 찾을 수 없어요.');
  const device = { ...source.device };
  const pages = source.pages.map((page, pageIndex) => ({
    id: `page-${pageIndex + 1}`,
    name: page.name,
    widgets: page.widgets.map((widget) => clampWidget({ ...widget }, device, device.grid)),
  }));
  return { version: APP_VERSION, device, pages };
}
