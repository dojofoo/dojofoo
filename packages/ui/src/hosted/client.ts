// The hosted course API. This module ships with the host and also supports CLI 0.8.0.
// The owner can use the library. Workers receive only material for a private binding.
export type RequestData = { method: string; path: string; body: string };
export type CourseReply = { status: number; type: string; body: string };
type Options = { origin: string; current(): boolean; invalid(message: string): Error; kyoshi: string };

/** Expose the measured map without the standalone coach's write permissions. */
export function hostedLesson(lesson: Record<string, unknown>) {
  const { practiceToken, availableActions, ...rest } = lesson;
  return Array.isArray(availableActions)
    ? { ...rest, availableActions: availableActions.filter(action => action === "practice.map") }
    : rest;
}

// This is the owner-facing course API, never a general loopback proxy.
// Match the method too, so adding a new server route does not silently grant access.
function allows(method: string, pathname: string) {
  const path = pathname.slice("/api/".length);
  const target = path.match(/^workspaces\/[a-f0-9-]+\/courses\/[\w.-]+\/(.+)$/)?.[1];
  if (target) {
    switch (method) {
      case "GET": return /^(?:interactive(?:\/(?:practice-map|editor|review))?|lessons\/[\w.-]+(?:\/(?:checks|files\/[\w.-]+))?)$/.test(target);
      case "PUT": return /^(?:interactive\/(?:settings|preferences|editor|material|(?:sections|modifiers)\/[\w.-]+)|lessons\/[\w.-]+\/files\/[\w.-]+)$/.test(target);
      case "POST": return /^(?:current|lessons\/[\w.-]+\/(?:checks|progressions|files\/[\w.-]+\/(?:diagnostics|completions|hover)))$/.test(target)
        || /^interactive\/(?:activation|actions|answer|attempts|observations|editor\/check|practice-offers\/[\w.-]+|notifications\/[\w.-]+\/dismiss|chapters\/[\w.-]+\/completion)$/.test(target);
      default: return false;
    }
  }
  switch (method) {
    case "GET": return /^(?:interactive\/asset|control\/(?:courses(?:\/[\w.-]+)?|authoring|learning-sessions\/[a-f0-9-]+)|authoring\/(?:draft|files\/.+))$/.test(path);
    case "POST": return /^(?:teaching\/preview|control\/(?:authoring|courses\/[\w.-]+\/update|starters\/[\w.-]+\/install))$/.test(path)
      || /^authoring\/(?:chapters|lessons(?:\/[\w.-]+\/trials)?|language\/hover)$/.test(path);
    case "DELETE": return /^control\/(?:courses\/[\w.-]+|authoring\/[a-f0-9-]+)$/.test(path);
    case "PATCH": return /^authoring\/(?:course|(?:chapters|lessons)\/[\w.-]+)$/.test(path);
    case "PUT": return /^authoring\/files\/.+$/.test(path);
    default: return false;
  }
}

/** Existing private session keys distinguish a draft, a per-kata chat and a whole interactive run. */
export function mentorKind(key: string) {
  return key.startsWith("draft:") ? "author" : key.includes("?") ? "kata" : "lesson";
}

type Chapter = { id: string; title: string };
type Outline = {
  course?: { chapters?: Chapter[] };
  lessons: { name: string; title: string; chapter?: Chapter }[];
};

// Coding orders places by name and sessions by activity. Number only real course levels.
function lessonFolders(outline: Outline, id: string) {
  const chapters = outline.course?.chapters ?? [];
  const lesson = outline.lessons.find(item => item.name === id);
  if (!lesson) return [];
  const chapter = lesson.chapter?.id ?? "default";
  const index = chapters.findIndex(item => item.id === chapter);
  const rows = outline.lessons.filter(item => (item.chapter?.id ?? "default") === chapter);
  const label = (level: string, index: number, title: string) =>
    (level + String(index + 1).padStart(2, "0") + " · " + title).slice(0, 80);
  const path = [];
  if (index >= 0 && (chapter !== "default" || chapters.length > 1))
    path.push(label("C", index, chapters[index]!.title));
  path.push(label("L", rows.indexOf(lesson), lesson.title));
  return path;
}

export function createCourseClient({ origin, current, invalid, kyoshi }: Options) {
  async function read(path: string, token?: string) {
    if (!current()) throw invalid("Dojo is offline.");
    const response = await fetch(origin + "/api/control/" + path, {
      headers: token ? { "x-dojofoo-launch-token": token } : {},
      redirect: "error", signal: AbortSignal.timeout(6000),
    });
    if (!response.ok) throw invalid("Course unavailable. Check your Dojo installation.");
    return response.json();
  }
  async function draft(id: string) {
    const drafts: { workspaceId: string; name: string }[] = await read("authoring");
    const selected = drafts.find(row => row.workspaceId === id);
    if (!selected) throw invalid("This draft is unavailable.");
    return selected;
  }

  async function request({ method, path, body }: RequestData): Promise<CourseReply> {
    const url = new URL(path, origin);
    if (!path.startsWith("/api/") || url.origin !== origin || !current() || !allows(method, url.pathname))
      throw invalid("Unsupported course request.");
    if (url.pathname.startsWith("/api/authoring/")) {
      const ids = url.searchParams.getAll("workspace");
      if (ids.length !== 1) throw invalid("Choose a single draft.");
      await draft(ids[0]!);
    }
    const headers: Record<string, string> = { "content-type": "application/json" };
    if (method === "POST" && url.pathname.endsWith("/update")) headers["x-dojofoo-launch-token"] = (await read("launch-token")).token;
    const response = await fetch(url, { method, headers, body: body || undefined, redirect: "error", signal: AbortSignal.timeout(url.pathname.endsWith("/checks") ? 95000 : 65000) });
    const text = await response.text();
    return { status: response.status, type: response.headers.get("content-type") ?? "", body: text };
  }

  function mentor(run: string, lesson: string) {
    const authoring = mentorKind(run) === "author";
    if (!/^(?:draft:)?[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(run) ||
        (lesson && (authoring || !/^[\w-][\w.-]*$/.test(lesson)))) throw invalid("Invalid course run.");
    // Preserve existing session keys. Only katas have per-lesson history.
    const key = lesson ? run + "?" + encodeURIComponent(lesson) : run;
    async function details() {
      if (authoring) return { name: "Kyoshi · " + (await draft(run.slice(6))).name, path: ["Dojo Drafts"] };
      const course = await read("learning-sessions/" + run);
      if (course.runId !== run || (course.mode === "interactive" && lesson)) throw invalid("This run is no longer active.");
      const path = ["Courses", course.title.slice(0, 80)];
      if (lesson) {
        const url = "/api/workspaces/" + encodeURIComponent(course.workspaceId) + "/courses/" + encodeURIComponent(course.id) + "/lessons/" + lesson;
        const reply = await request({ method: "GET", path: url, body: "" });
        if (reply.status === 200) path.push(...lessonFolders(JSON.parse(reply.body), lesson));
      }
      const { color, hue } = course.appearance ?? {};
      const art = { course: course.id, ...(color ? { color } : {}), ...(hue !== undefined ? { hue } : {}) };
      return { name: "Sensei · " + path.at(-1), path, art };
    }
    return { key, details };
  }

  async function draftMaterial(id: string, file?: string) {
    const selected = await draft(id);
    async function get(path: string) {
      const response = await fetch(origin + "/api/authoring/" + path + "?workspace=" + encodeURIComponent(id),
        { redirect: "error", signal: AbortSignal.timeout(6000) });
      if (!response.ok) throw invalid("Draft unavailable.");
      return response.json();
    }
    const model = await get("draft");
    const files: string[] = [model, ...model.chapters ?? [], ...model.lessons]
      .flatMap(item => (item === model ? item.rootFiles : item.files) ?? [])
      .map(item => item.path)
      .filter(path => typeof path === "string" && !path.includes("\\") && path.split("/").every((part: string) => part && !part.startsWith(".")));
    if (file && !files.includes(file)) throw invalid("Choose a file listed in this draft.");
    const context = file ? await get("files/" + file.split("/").map(encodeURIComponent).join("/")) : { name: selected.name, files };
    return { mentor: "author" as const, instructions: kyoshi, context: JSON.stringify(context) };
  }

  async function verify(binding: () => string) {
    // No model-supplied path, command, file contents or lesson selection.
    const [id, lesson] = binding().split("?");
    if (!lesson || lesson === "." || lesson === "..") throw invalid("Select a kata first.");
    const course = await read("learning-sessions/" + id);
    if (course.runId !== id || course.mode !== "katas") throw invalid("This kata is unavailable.");
    const url = origin + "/api/workspaces/" + encodeURIComponent(course.workspaceId) + "/courses/" + encodeURIComponent(course.id) + "/lessons/" + lesson;
    const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(6000) });
    const snapshot = response.ok && await response.json();
    if (!snapshot.isCurrent || snapshot.kata !== decodeURIComponent(lesson) || snapshot.dojo !== course.id)
      throw invalid("Only the current kata can be checked.");
    if (!current() || binding() !== id + "?" + lesson) throw invalid("The lesson changed.");
    const result = await fetch(url + "/checks?report=manual", { method: "POST", redirect: "error", signal: AbortSignal.timeout(95000) });
    if (!result.ok) throw invalid("The lesson checks could not run.");
    return JSON.stringify((await result.json()).data.attributes);
  }

  async function material(run: string, file?: string) {
    const mentor = mentorKind(run);
    if (mentor === "author") return draftMaterial(run.slice(6), file);
    const { token } = await read("launch-token");
    const [id, lesson] = run.split("?");
    const material = await read("learning-sessions/" + id + "/sensei" + (lesson ? "?lesson=" + lesson : ""), token);
    // Older CLIs return the full practice controls here.
    if (material.context?.lesson) material.context.lesson = hostedLesson(material.context.lesson);
    // Kata context already includes the learner's file as numbered source lines.
    const context = typeof material.context === "string" ? material.context : JSON.stringify(material.context);
    return { mentor, instructions: material.instructions, context } as const;
  }
  return { request, mentor, verify, material };
}
