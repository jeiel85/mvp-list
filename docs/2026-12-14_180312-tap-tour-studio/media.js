const MAX_EDGE = 1400;
const MAX_FILE_BYTES = 20 * 1024 * 1024;

export function isImageFile(file) {
  return Boolean(file && typeof file.type === 'string' && file.type.indexOf('image/') === 0);
}

export function fileTooLarge(file) {
  return Boolean(file && file.size > MAX_FILE_BYTES);
}

export function readAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error || new Error('read failed'));
    reader.readAsDataURL(file);
  });
}

export function loadImage(src) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('decode failed'));
    image.src = src;
  });
}

export async function prepareImage(file) {
  const original = await readAsDataUrl(file);
  if (!/^data:image\//.test(original)) throw new Error('not an image');
  const image = await loadImage(original);
  const width = image.naturalWidth || image.width;
  const height = image.naturalHeight || image.height;
  if (!width || !height) return original;

  const scale = Math.min(1, MAX_EDGE / Math.max(width, height));
  if (scale >= 1 && original.length < 1200000) return original;

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext('2d');
  if (!context) return original;
  context.drawImage(image, 0, 0, canvas.width, canvas.height);

  const keepAlpha = file.type === 'image/png' || file.type === 'image/gif';
  const output = keepAlpha ? canvas.toDataURL('image/png') : canvas.toDataURL('image/jpeg', 0.9);
  return output.indexOf('data:image/') === 0 ? output : original;
}

function demoMarkup() {
  return [
    '<svg xmlns="http://www.w3.org/2000/svg" width="390" height="780" viewBox="0 0 390 780">',
    '<defs>',
    '<linearGradient id="hero" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#3454e0"/><stop offset="1" stop-color="#7290ff"/></linearGradient>',
    '<linearGradient id="card" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#f4f7ff"/></linearGradient>',
    '</defs>',
    '<rect width="390" height="780" fill="#f2f5fa"/>',
    '<rect width="390" height="200" fill="url(#hero)"/>',
    '<circle cx="330" cy="60" r="46" fill="#ffffff" opacity="0.08"/>',
    '<circle cx="60" cy="186" r="70" fill="#ffffff" opacity="0.06"/>',
    '<text x="24" y="30" font-family="Apple SD Gothic Neo,Malgun Gothic,sans-serif" font-size="13" font-weight="700" fill="#ffffff" opacity="0.9">9:41</text>',
    '<rect x="326" y="22" width="28" height="11" rx="5" fill="#ffffff" opacity="0.75"/>',
    '<circle cx="360" cy="27" r="4" fill="#ffffff" opacity="0.75"/>',
    '<text x="24" y="88" font-family="Apple SD Gothic Neo,Malgun Gothic,sans-serif" font-size="14" fill="#ffffff" opacity="0.85">안녕하세요, 민지님</text>',
    '<text x="24" y="128" font-family="Apple SD Gothic Neo,Malgun Gothic,sans-serif" font-size="26" font-weight="800" fill="#ffffff">오늘도 가볍게</text>',
    '<text x="24" y="160" font-family="Apple SD Gothic Neo,Malgun Gothic,sans-serif" font-size="26" font-weight="800" fill="#ffffff">걸어볼까요?</text>',
    '<rect x="24" y="172" width="342" height="132" rx="20" fill="url(#card)" stroke="#e4eaf7"/>',
    '<text x="44" y="204" font-family="Apple SD Gothic Neo,Malgun Gothic,sans-serif" font-size="13" fill="#5c6b81">오늘의 걸음</text>',
    '<text x="44" y="240" font-family="Apple SD Gothic Neo,Malgun Gothic,sans-serif" font-size="27" font-weight="800" fill="#101725">6,240 걸음</text>',
    '<text x="342" y="204" text-anchor="end" font-family="Apple SD Gothic Neo,Malgun Gothic,sans-serif" font-size="12" fill="#5c6b81">목표 10,000</text>',
    '<text x="342" y="240" text-anchor="end" font-family="Apple SD Gothic Neo,Malgun Gothic,sans-serif" font-size="14" font-weight="800" fill="#3454e0">62%</text>',
    '<rect x="44" y="260" width="302" height="10" rx="5" fill="#e3e9f4"/>',
    '<rect x="44" y="260" width="188" height="10" rx="5" fill="#3454e0"/>',
    '<text x="24" y="344" font-family="Apple SD Gothic Neo,Malgun Gothic,sans-serif" font-size="18" font-weight="800" fill="#101725">추천 산책 코스</text>',
    '<text x="24" y="366" font-family="Apple SD Gothic Neo,Malgun Gothic,sans-serif" font-size="13" fill="#5c6b81">우리 동네 인기 코스</text>',
    '<rect x="24" y="384" width="342" height="96" rx="16" fill="#ffffff" stroke="#e4eaf7"/>',
    '<circle cx="66" cy="432" r="24" fill="#e6ecff"/>',
    '<path d="M66 420v24M58 428h16M60 438h12" stroke="#3454e0" stroke-width="2.5" stroke-linecap="round"/>',
    '<text x="104" y="422" font-family="Apple SD Gothic Neo,Malgun Gothic,sans-serif" font-size="15" font-weight="800" fill="#101725">강변 바람길</text>',
    '<text x="104" y="445" font-family="Apple SD Gothic Neo,Malgun Gothic,sans-serif" font-size="12.5" fill="#5c6b81">4.2km · 약 55분</text>',
    '<rect x="300" y="404" width="44" height="22" rx="11" fill="#e6ecff"/>',
    '<text x="322" y="419" text-anchor="middle" font-family="Apple SD Gothic Neo,Malgun Gothic,sans-serif" font-size="11" font-weight="800" fill="#233bb0">인기</text>',
    '<rect x="24" y="492" width="342" height="96" rx="16" fill="#ffffff" stroke="#e4eaf7"/>',
    '<circle cx="66" cy="540" r="24" fill="#e7f7ee"/>',
    '<path d="M66 552v-18M60 534l6-6 6 6M58 544l8-8 8 8" stroke="#1f9d63" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>',
    '<text x="104" y="530" font-family="Apple SD Gothic Neo,Malgun Gothic,sans-serif" font-size="15" font-weight="800" fill="#101725">숲속 오솔길</text>',
    '<text x="104" y="553" font-family="Apple SD Gothic Neo,Malgun Gothic,sans-serif" font-size="12.5" fill="#5c6b81">2.8km · 약 40분</text>',
    '<rect x="300" y="512" width="44" height="22" rx="11" fill="#e7f7ee"/>',
    '<text x="322" y="527" text-anchor="middle" font-family="Apple SD Gothic Neo,Malgun Gothic,sans-serif" font-size="11" font-weight="800" fill="#147a4d">조용함</text>',
    '<rect x="24" y="608" width="342" height="72" rx="16" fill="#ffffff" stroke="#e4eaf7"/>',
    '<text x="44" y="636" font-family="Apple SD Gothic Neo,Malgun Gothic,sans-serif" font-size="13" font-weight="800" fill="#101725">이번 주 기록</text>',
    '<text x="44" y="660" font-family="Apple SD Gothic Neo,Malgun Gothic,sans-serif" font-size="12" fill="#5c6b81">4회 산책 · 총 12.6km</text>',
    '<rect x="286" y="626" width="58" height="30" rx="15" fill="#f1f4fb"/>',
    '<text x="315" y="646" text-anchor="middle" font-family="Apple SD Gothic Neo,Malgun Gothic,sans-serif" font-size="12" font-weight="700" fill="#5c6b81">자세히</text>',
    '<rect x="0" y="712" width="390" height="68" fill="#ffffff"/>',
    '<rect x="0" y="712" width="390" height="1" fill="#e4eaf7"/>',
    '<path d="M54 738l6-6 6 6v12H54z" fill="none" stroke="#3454e0" stroke-width="2.2" stroke-linejoin="round"/>',
    '<text x="60" y="770" text-anchor="middle" font-family="Apple SD Gothic Neo,Malgun Gothic,sans-serif" font-size="10" font-weight="700" fill="#3454e0">홈</text>',
    '<circle cx="150" cy="744" r="5" fill="none" stroke="#9aa8bd" stroke-width="2.2"/>',
    '<path d="M150 734v-3M150 757v-3M161 744h-3M142 744h-3" stroke="#9aa8bd" stroke-width="2.2" stroke-linecap="round"/>',
    '<text x="150" y="770" text-anchor="middle" font-family="Apple SD Gothic Neo,Malgun Gothic,sans-serif" font-size="10" fill="#9aa8bd">코스</text>',
    '<rect x="237" y="735" width="18" height="18" rx="5" fill="none" stroke="#9aa8bd" stroke-width="2.2"/>',
    '<path d="M240 746l4-4 3 3 5-6" fill="none" stroke="#9aa8bd" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>',
    '<text x="246" y="770" text-anchor="middle" font-family="Apple SD Gothic Neo,Malgun Gothic,sans-serif" font-size="10" fill="#9aa8bd">기록</text>',
    '<circle cx="330" cy="741" r="6" fill="none" stroke="#9aa8bd" stroke-width="2.2"/>',
    '<path d="M322 757c1-6 5-8 8-8s7 2 8 8" fill="none" stroke="#9aa8bd" stroke-width="2.2" stroke-linecap="round"/>',
    '<text x="330" y="770" text-anchor="middle" font-family="Apple SD Gothic Neo,Malgun Gothic,sans-serif" font-size="10" fill="#9aa8bd">마이</text>',
    '</svg>',
  ].join('');
}

export function demoDataUrl() {
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(demoMarkup());
}
