// Pure animation settings and the self-contained SVG exporter.
import { DRAWABLE_TAGS, extractDrawables, sanitizeSvg } from "./geometry.js";

export const EASING_PRESETS = {
  linear: { label: "일정하게", css: "linear" },
  easeOut: { label: "부드럽게 끝", css: "cubic-bezier(0.22, 1, 0.36, 1)" },
  easeInOut: { label: "천천히 시작·끝", css: "cubic-bezier(0.65, 0, 0.35, 1)" },
  snappy: { label: "빠르게 튀며", css: "cubic-bezier(0.34, 1.56, 0.64, 1)" },
};

export const DEFAULT_SETTINGS = Object.freeze({
  duration: 1200,
  stagger: 180,
  easing: "easeOut",
  loop: false,
  fillFade: true,
});

export function clamp(value, min, max) {
  const n = Number(value);
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, n));
}

export function normalizeSettings(raw = {}) {
  const source = raw && typeof raw === "object" ? raw : {};
  return {
    duration: Math.round(clamp(source.duration ?? DEFAULT_SETTINGS.duration, 200, 6000)),
    stagger: Math.round(clamp(source.stagger ?? DEFAULT_SETTINGS.stagger, 0, 1500)),
    easing: EASING_PRESETS[source.easing] ? source.easing : DEFAULT_SETTINGS.easing,
    loop: Boolean(source.loop ?? DEFAULT_SETTINGS.loop),
    fillFade: Boolean(source.fillFade ?? DEFAULT_SETTINGS.fillFade),
  };
}

export function buildAnimationCss(drawables, rawSettings) {
  const settings = normalizeSettings(rawSettings);
  const easing = EASING_PRESETS[settings.easing].css;
  const rules = [];
  const frames = [];
  let strokeIndex = 0;
  let fillOnlyIndex = 0;

  for (const drawable of drawables) {
    const animations = [];
    const props = [];
    let strokeDelay = 0;

    if (drawable.hasStroke) {
      strokeDelay = strokeIndex * settings.stagger;
      const name = `sr-draw-${drawable.index}`;
      const iteration = settings.loop ? "infinite" : "1";
      props.push("stroke-dasharray:1;stroke-dashoffset:1;");
      animations.push(`${name} ${settings.duration}ms ${easing} ${strokeDelay}ms ${iteration} normal both`);
      if (settings.loop) {
        frames.push(`@keyframes ${name}{0%{stroke-dashoffset:1}62%{stroke-dashoffset:0}100%{stroke-dashoffset:0}}`);
      } else {
        frames.push(`@keyframes ${name}{from{stroke-dashoffset:1}to{stroke-dashoffset:0}}`);
      }
      strokeIndex++;
    }

    if (settings.fillFade && drawable.hasFill) {
      const name = `sr-fill-${drawable.index}`;
      const fillDuration = Math.round(clamp(settings.duration * 0.6, 180, 1400));
      const fillDelay = drawable.hasStroke
        ? strokeDelay + Math.round(settings.duration * 0.45)
        : fillOnlyIndex * settings.stagger;
      if (!drawable.hasStroke) fillOnlyIndex++;
      props.push("fill-opacity:0;");
      animations.push(`${name} ${fillDuration}ms ${easing} ${fillDelay}ms 1 normal both`);
      frames.push(`@keyframes ${name}{from{fill-opacity:0}to{fill-opacity:1}}`);
    }

    if (animations.length) {
      rules.push(`[data-sr="${drawable.index}"]{${props.join("")}animation:${animations.join(",")};}`);
    }
  }

  return `${rules.join("")}${frames.join("")}`;
}

function insertAttributes(fullTag, extra) {
  const end = fullTag.lastIndexOf(">");
  const open = fullTag.slice(0, end);
  const slash = open.match(/\/\s*$/);
  const body = slash ? open.slice(0, slash.index) : open;
  const tail = slash ? open.slice(slash.index) : "";
  return `${body}${extra}${tail ? ` ${tail}` : ""}>`;
}

export function buildAnimatedSvg(rawSvg, rawSettings) {
  const settings = normalizeSettings(rawSettings);
  let svg = sanitizeSvg(rawSvg);
  if (!svg) return { ok: false, error: "SVG 내용이 비어 있습니다." };
  if (!/<svg\b/i.test(svg)) return { ok: false, error: "<svg> 태그를 찾지 못했습니다." };
  if (!/<\/svg\s*>/i.test(svg)) return { ok: false, error: "</svg> 닫는 태그가 없습니다." };

  const drawables = extractDrawables(svg);
  if (!drawables.some((d) => d.hasStroke)) {
    return { ok: false, error: "stroke가 있는 선을 찾지 못했습니다." };
  }

  if (!/<svg\b[^>]*\bxmlns\s*=/i.test(svg)) {
    svg = svg.replace(/<svg\b/i, '<svg xmlns="http://www.w3.org/2000/svg"');
  }

  const tagRe = /<\s*(\/?)\s*([a-zA-Z][\w:.-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>/g;
  let index = 0;
  const withHooks = svg.replace(tagRe, (full, closing, tag) => {
    if (closing) return full;
    if (!DRAWABLE_TAGS.has(tag.toLowerCase())) return full;
    const drawable = drawables[index++];
    if (!drawable) return full;
    const extra = drawable.hasStroke
      ? ` data-sr="${drawable.index}" pathLength="1"`
      : ` data-sr="${drawable.index}"`;
    return insertAttributes(full, extra);
  });

  const css = buildAnimationCss(drawables, settings);
  const animated = withHooks.replace(/<\/svg\s*>/i, `<style>${css}</style></svg>`);
  return { ok: true, svg: animated, settings, drawables };
}
