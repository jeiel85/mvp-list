// localStorage 저장/불러오기와 '저장한 시트' 목록 UI.
import { makeProjectRecord, parseProjectRecord, paperDimensions } from "./logic.js";
import { canvasFromDataUrl } from "./image.js";

const STORAGE_KEY = "sticker-sheet-workshop:v1";

export function setupProjects({ listEl, emptyEl, nameInput, setStatus, buildSnapshot, applyProject }) {
  let projects = [];

  function formatDate(ms) {
    if (!ms) return "날짜 정보 없음";
    try {
      return new Intl.DateTimeFormat("ko-KR", {
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      }).format(new Date(ms));
    } catch {
      return "날짜 정보 없음";
    }
  }

  function render() {
    listEl.textContent = "";
    emptyEl.hidden = projects.length > 0;
    for (const project of projects) {
      const li = document.createElement("li");
      li.className = "project-item";
      const meta = document.createElement("div");
      meta.className = "project-meta";
      const name = document.createElement("div");
      name.className = "project-name";
      name.textContent = project.name;
      const date = document.createElement("div");
      date.className = "project-date";
      date.textContent = `${formatDate(project.createdAt)} · ${paperDimensions(project.settings.paper).label}`;
      meta.append(name, date);

      const actions = document.createElement("div");
      actions.className = "project-actions";
      const load = document.createElement("button");
      load.type = "button";
      load.className = "btn small";
      load.textContent = "불러오기";
      load.setAttribute("aria-label", `${project.name} 불러오기`);
      load.addEventListener("click", () => loadProject(project.id));
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "btn small ghost";
      remove.textContent = "삭제";
      remove.setAttribute("aria-label", `${project.name} 삭제`);
      remove.addEventListener("click", () => deleteProject(project.id));
      actions.append(load, remove);
      li.append(meta, actions);
      listEl.append(li);
    }
  }

  function read() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      projects = Array.isArray(parsed)
        ? parsed.map((item) => parseProjectRecord(item)).filter((r) => r.ok).map((r) => r.project)
        : [];
    } catch {
      projects = [];
    }
    render();
  }

  function commit(next) {
    const previous = projects;
    projects = next;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      projects = previous;
      render();
      setStatus("브라우저 저장 공간이 부족해요. 오래된 시트를 지운 뒤 다시 시도해 주세요.", true);
      return false;
    }
    render();
    return true;
  }

  async function save() {
    let snapshot;
    try {
      snapshot = buildSnapshot();
    } catch {
      setStatus("사진을 저장용으로 바꾸지 못했어요.", true);
      return;
    }
    if (!snapshot || !snapshot.imageDataUrl) {
      setStatus("먼저 사진을 넣어 주세요.", true);
      return;
    }
    const result = makeProjectRecord({
      ...snapshot,
      id: `sheet-${Date.now().toString(36)}`,
      createdAt: Date.now(),
    });
    if (!result.ok) {
      setStatus(result.error, true);
      if (!nameInput.value.trim()) nameInput.focus();
      return;
    }
    if (!commit([result.project, ...projects])) return;
    nameInput.value = result.project.name;
    setStatus(`‘${result.project.name}’ 시트를 저장했어요.`);
  }

  function deleteProject(id) {
    const project = projects.find((p) => p.id === id);
    if (!project) return;
    if (!commit(projects.filter((p) => p.id !== id))) return;
    setStatus(`‘${project.name}’ 시트를 지웠어요.`);
  }

  async function loadProject(id) {
    const project = projects.find((p) => p.id === id);
    if (!project) return;
    setStatus(`‘${project.name}’ 시트를 불러오는 중…`);
    try {
      const canvas = await canvasFromDataUrl(project.imageDataUrl);
      applyProject(project, canvas);
      setStatus(`‘${project.name}’ 시트를 불러왔어요.`);
    } catch (error) {
      setStatus(error.message || "저장된 시트를 불러오지 못했어요.", true);
    }
  }

  read();
  return { save, reload: read };
}
