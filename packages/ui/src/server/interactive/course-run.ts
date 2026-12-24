import { existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { createHash, randomUUID } from "node:crypto";
import type { CourseNode, CourseSection, MdxCourse } from "@dojofoo/components/server";
import type { TestReport } from "../lesson/service";
import { analyzePractice } from "./practice-analysis";
import { PracticeHistory, type PracticeAttempt, type PracticeBlock, type PracticeProfile, type PracticeWatch } from "./practice-history";

export type CourseRunEvent = { id: string; type: string; section: string; at: string; actor: "learner" | "agent" | "runtime"; action?: string; hookId?: string };
export type CourseCheckState = { id: string; sourceHash: string } & (
  { status: "running" | "stale"; report?: never } | { status: "passed" | "failed"; report: TestReport }
);
type PracticeLine = { title: string; text: string; retry: string };
function practiceLines(value: unknown, slots: number, alphabet?: string): PracticeLine[] {
  const valid = (line: unknown, length: number): line is string =>
    typeof line === "string" && Boolean(line.trim()) && line.length <= length && !/[\p{C}\p{Zl}\p{Zp}]/u.test(line);
  if (!Array.isArray(value) || !value.length || value.length > slots) throw new Error("Choose one challenge per available practice slot or fewer.");
  return value.map(item => {
    if (!valid(item?.title, 64) || !valid(item.text, 180) || !valid(item.retry, 180) || item.retry.trim() === item.text.trim()) {
      throw new Error("Supply a short title and two distinct plain-text lines for practice and retry.");
    }
    if (alphabet && [...item.text, ...item.retry].some(char => char !== " " && !alphabet.includes(char))) {
      throw new Error("Use only characters from the current layout.");
    }
    return { title: item.title.trim(), text: item.text.trim(), retry: item.retry.trim() };
  });
}
type Assignment = {
  id: string; reason: string; skills: string[]; context: string;
  pattern?: string; example?: string; challenges?: PracticeLine[]; related?: string;
  mode: "once" | "repeat" | "target"; target?: number; locked?: boolean; lastResult?: string;
  resume?: Pick<CourseRunState, "current" | "view" | "challengeId" | "practiceControl">;
};
type PracticeCue = {
  id: string; at: string; lessonId: string; challengeId: string; context: string; stall?: never;
  reason: "focused_practice" | "repeated_restarts" | "review" | "map"; chapterId?: string; target?: string; activeMs: number; attempts: number; records?: number; misses?: number;
};
type Observation = { run: string; revision: string; lesson: string; control?: string; challengeId?: string; values: unknown };
export type CourseRunState = {
  version: 1; id: string; course: string; revision: string; current: string;
  view?: "introduction" | "activity";
  completed: string[]; grants: Record<string, string[]>;
  /** Missing entry = unseen; applied is terminal for this run and revision. */
  hooks: Record<string, { status: "applied"; action: string; completedAt: string }>;
  events: CourseRunEvent[];
  notifications: Array<{ id: string; section: string; title: string; content: CourseNode[]; celebrate?: boolean; confirm?: string }>;
  checks: Record<string, CourseCheckState>;
  modifiers?: Record<string, boolean>;
  /** Opt-in display preferences. Never used as check evidence or grants. */
  preferences?: Record<string, Record<string, string | number | boolean>>;
  /** Course-reported practice, separate from verified checks and completion grants. */
  attempts?: PracticeAttempt[];
  pendingPractice?: PracticeAttempt[];
  watch?: PracticeWatch;
  profile?: PracticeProfile;
  candidate?: PracticeProfile;
  pendingReview?: { id: string; at: number; chapterId?: string };
  coachingAlert?: (PracticeProfile & { reason?: never }) | PracticeCue;
  focus?: { last: number; activeMs: number; attempts: number; records: number; acknowledged?: boolean };
  retries?: { lesson: string; challenge: string; context: string; since: number; activeMs: number; count: number; misses: number; affected: number };
  reportedStalls?: string[];
  quietUntil?: number;
  offer?: Assignment;
  assignment?: Assignment;
  practiceControl?: { id: string; reason?: string; replay: boolean };
  challengeId?: string;
  results?: Record<string, string>;
  revisits?: { lessonId: string; challengeId?: string; reason: string }[];
  exported?: { fingerprint: string; traceId: string; url: string };
};

// Every controller in the local server serializes against the same run file.
// State is re-read inside the queue; an obsolete instance cannot overwrite a
// completion or grant made by another request.
const pending = new Map<string, Promise<unknown>>();

export class CourseRun {
  readonly path: string;
  readonly history?: PracticeHistory;
  private readonly sections = new Map<string, CourseSection>();
  private readonly parents = new Map<string, CourseSection>();
  constructor(root: string, readonly course: MdxCourse, readonly id: string, private readonly contentRoot = root) {
    if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/u.test(id)) throw new Error("Invalid course run identity.");
    this.path = resolve(root, ".dojo/course-runs", `${id}.json`);
    if (course.practice?.notify) {
      const history = course.practice.history;
      this.history = new PracticeHistory(resolve(dirname(this.path), `${id}.${course.revision}`),
        history ? resolve(dirname(this.path), `${id}.history-${history}.skills.sqlite`) : undefined);
    }
    const visit = (section: CourseSection) => {
      this.sections.set(section.id, section);
      for (const child of section.children) { this.parents.set(child.id, section); visit(child); }
    };
    visit(course);
    if (course.practice?.template) visit(course.practice.template);
  }

  read(): CourseRunState {
    const fresh = (): CourseRunState => ({ version: 1, id: this.id, course: this.course.id, revision: this.course.revision,
      current: this.course.id, view: this.course.intro ? "introduction" : "activity", completed: [], grants: {}, hooks: {}, events: [], notifications: [], checks: {} });
    if (!existsSync(this.path)) return fresh();
    const state = JSON.parse(readFileSync(this.path, "utf8")) as CourseRunState;
    if (state.version !== 1 || state.id !== this.id || state.course !== this.course.id) throw new Error("Invalid saved course run.");
    if (state.revision !== this.course.revision && this.course.practice?.history && /^[a-f0-9]{64}$/u.test(state.revision)) {
      this.history?.inherit(resolve(dirname(this.path), `${this.id}.${state.revision}.skills.sqlite`));
      return fresh();
    }
    if (state.revision !== this.course.revision) throw new Error("Course revision changed. Start a new run before using the changed content.");
    return { ...state, notifications: state.notifications ?? [], checks: state.checks ?? {} };
  }

  // Course-owned lookup data is consulted only for a review or a tool call.
  // Never run the view in the host or trust a stale lesson ID from history.
  private catalog(state: CourseRunState) {
    const practice = this.course.practice;
    if (!practice?.index || !practice.coaching) return;
    const context = state.profile?.context ?? this.history?.lastContext(practice.coaching.group);
    if (!context) return;
    const data = JSON.parse(readFileSync(resolve(this.contentRoot, practice.index), "utf8"))[context.split(".")[0]];
    if (!data?.targets || !data?.drills) return;
    return { context, group: practice.coaching.group, targets: data.targets as Record<string, string>,
      config: data.analysis as unknown,
      series: new Set<string>(Array.isArray(data.series) ? data.series : []),
      drills: data.drills as Record<string, [string, string, number][]>, alphabet: typeof data.alphabet === "string" ? data.alphabet : undefined,
      related: (skill: string): string[] => Array.isArray(data.related?.[skill]) ? data.related[skill].slice(0, 24)
        .filter((name: unknown) => typeof name === "string" && Array.isArray(data.drills[name])) : [] };
  }

  async review(state: CourseRunState, requested?: string[], map?: { chapter?: CourseSection }) {
    const catalog = this.catalog(state);
    if (!catalog || !this.history) return;
    const hook = this.course.practice?.analysis;
    const result = this.history.review(catalog.context, catalog.group, catalog.targets,
      !map && this.course.practice?.coaching?.recovery, !!hook, map && { lessonIds: map.chapter?.children.map(lesson => lesson.id) });
    if (!result) return;
    const { rows, summary } = result;
    const attempts = state.profile?.progress?.attempts ?? 0;
    const analysis = hook ? await analyzePractice(this.contentRoot, hook, {
      context: catalog.context, targets: catalog.targets, config: catalog.config, rows, summary, attempts, requested, map: !!map,
    }) : undefined;
    const priority = analysis ? summary.targets.find(row => row.target === analysis.priority)?.target : summary.priority;
    const comparable = analysis ? analysis.comparable ?? [] : summary.comparable;
    return { ...summary, priority, comparable: summary.targets.map(row => row.target).filter(name => comparable.includes(name)),
      notify: analysis ? analysis.notify === true : attempts >= 12 && summary.exercises >= 12,
      notes: analysis?.notes, insights: analysis?.insights, bySkill: analysis?.bySkill, regions: analysis?.regions };
  }

  async findPractice(state: CourseRunState, skills: unknown, includeAnalysis = true) {
    const catalog = this.catalog(state);
    if (!catalog || !Array.isArray(skills) || !skills.length || skills.length > 8 ||
        skills.some(skill => typeof skill !== "string" || skill.length > 48 ||
          !/^(?:[\w.-]{1,24}\/)?[\w.-]+$/u.test(skill) ||
          (skill.includes("/") && !catalog.series.has(skill.split("/")[0]!)))) {
      throw new Error("Provide one to eight skills and a practice context.");
    }
    const detail = includeAnalysis && this.course.practice?.analysis ? (await this.review(state, skills))?.bySkill : undefined;
    const related = this.history?.related(catalog.context, catalog.group, [...new Set(skills.flatMap(catalog.related))]);
    return { context: catalog.context, matches: skills.map(skill => {
      // Courses can expose additional measured series for read-only lookup.
      // These observations do not constitute assignable drills or progress.
      if (skill.includes("/")) {
        const [group, name] = skill.split("/");
        return { skill, timeline: this.history?.timeline(catalog.context, group!, name!), drills: [], related: [], recovery: undefined };
      }
      const entries = catalog.drills[skill];
      const timeline = this.history?.timeline(catalog.context, catalog.group, skill);
      const recovery = this.course.practice?.coaching?.recovery
        ? this.history?.timeline(catalog.context, catalog.group + ".recovery", skill, 10_000) : undefined;
      const insights = detail && Object.hasOwn(detail, skill) ? detail[skill] : undefined;
      if (!Array.isArray(entries)) return { skill, timeline, recovery, insights, drills: [] };
      const drills = entries.flatMap(entry => {
        if (!Array.isArray(entry) || !Number.isSafeInteger(entry[2]) || entry[2] <= 0) return [];
        const [lessonId, challengeId, count] = entry;
        const lesson = this.sections.get(lessonId);
        const challenge = lesson?.challenges?.find(item => item.id === challengeId);
        if (!lesson || !challenge) return [];
        return [{ lessonId, title: lesson.title, challengeId, challengeTitle: challenge.title, count, locked: this.locked(lessonId, state),
          attempted: Boolean(state.results?.[lessonId + "/" + challengeId]) }];
      });
      const neighbours = catalog.related(skill);
      const alternatives = related?.filter(row => neighbours.includes(row.skill)).slice(0, 2)
        .map(row => ({ ...row, target: catalog.targets[row.skill.split("-").at(-1)!] }));
      return { skill, timeline, recovery, insights, related: alternatives, drills: drills.sort((a, b) => Number(b.attempted) - Number(a.attempted) ||
        Number(a.locked) - Number(b.locked) || b.count - a.count).slice(0, 8) };
    }) };
  }

  // The host binds measured regions to the course's own SVG and never
  // accepts coordinates, scores or navigation targets from the model.
  async practiceMap(chapterId?: string) {
    if (!this.course.practice?.map) return;
    const state = this.read();
    const chapter = this.course.children.find(item => item.id === chapterId);
    if (chapterId !== undefined && !chapter) throw new Error("Unknown practice chapter.");
    const review = await this.review(state, undefined, { chapter });
    if (!review?.targets.length) return;
    const examples = review.targets.map(row => row.difficult ??
      (review.regions?.[row.target]?.relative === "below" ? row.representative : row.reliable ?? row.representative));
    const matches = (await this.findPractice(state, examples.map(item => item.skill).slice(0, 8), false)).matches;
    return {
      context: review.context, priority: review.priority, chapter: chapter?.title,
      regions: review.targets.map((row, i) => {
        const example = examples[i];
        const match = matches.find(item => item.skill === example.skill);
        const revisit = match?.drills.find(drill => drill.attempted && !drill.locked &&
          (!chapter || chapter.children.some(lesson => lesson.id === drill.lessonId)));
        return { target: row.target, count: row.count, misses: row.misses, medianMs: row.medianMs,
          comparison: review.regions?.[row.target],
          comparable: review.comparable.includes(row.target), note: review.notes?.[row.target],
          example, revisit, related: match?.related?.[0] };
      }),
    };
  }

  // The learner can move on while the course analyzes a snapshot. Recheck
  // eligibility inside the write queue so a late answer cannot override a new run.
  async resolveReview() {
    const snapshot = this.read();
    const pending = snapshot.pendingReview;
    if (!pending) return;
    const current = () => Date.now() - pending.at < 300_000;
    const chapter = this.course.children.find(item => item.id === pending.chapterId);
    const review = current() && snapshot.profile?.id === pending.id
      ? await this.review(snapshot, undefined, chapter ? { chapter } : undefined) : undefined;
    return this.change(state => {
      if (state.pendingReview?.id !== pending.id) return;
      delete state.pendingReview;
      const profile = state.profile;
      if (!current() || !review || profile?.id !== pending.id || !profile.challengeId ||
          state.watch?.mode === "off" || state.watch?.mode === "gain" || state.offer || state.assignment?.resume ||
          state.coachingAlert || Date.now() < (state.quietUntil ?? 0)) return;
      if (chapter) {
        const eligible = review.targets.filter(row => {
          const region = review.regions?.[row.target];
          return region ? region.relative !== "limited" : review.comparable.includes(row.target);
        });
        if (eligible.length < 2) return;
        state.quietUntil = Date.now() + 300_000;
        state.coachingAlert = { id: profile.id, at: new Date(pending.at).toISOString(), lessonId: profile.lessonId,
          challengeId: profile.challengeId, reason: "map", chapterId: chapter.id, context: review.context,
          attempts: review.exercises, activeMs: 0 };
        return;
      }
      if (!review.notify || !review.priority) return;
      const key = review.context + "/" + review.priority;
      if (state.reportedStalls?.includes(key)) return;
      (state.reportedStalls ??= []).push(key);
      state.quietUntil = Date.now() + 30 * 60_000;
      state.coachingAlert = { id: profile.id, at: new Date(pending.at).toISOString(), lessonId: profile.lessonId,
        challengeId: profile.challengeId, reason: "review", context: review.context, target: review.priority, attempts: review.exercises, activeMs: 0 };
    });
  }

  /** Called by the host after rendering, never by discovery or author preview. */
  activate(id: string): Promise<CourseRunState> {
    return this.change(state => {
      const section = this.section(id);
      if (state.assignment?.resume && id !== state.current) throw new Error("Practice changed.");
      const lineage = this.lineage(section);
      if (this.locked(id, state)) throw new Error("This section is locked. Complete the preceding lessons and chapters first.");
      if (state.current !== id) { state.view = "activity"; delete state.challengeId; }
      state.current = id;
      for (const ancestor of lineage) for (const hook of ancestor.hooks) {
        const key = `${ancestor.id}/${hook.id}`;
        if (state.hooks[key]) continue;
        this.dispatch(state, hook.action, ancestor, "runtime");
        state.hooks[key] = { status: "applied", action: hook.action, completedAt: new Date().toISOString() };
        this.event(state, "hook.completed", ancestor.id, "runtime", hook.action, hook.id);
      }
      this.event(state, "section.activated", id, "learner");
    });
  }

  modifiersFor(lesson: CourseSection | undefined, state: CourseRunState) {
    const practice = this.course.practice;
    if (!practice?.modifiers || !lesson?.challenges || lesson.view?.name !== practice.view) return;
    const chapter = this.parents.get(lesson.id);
    const challenge = this.challenge(lesson, state);
    return Object.entries(practice.modifiers).map(([id, item]) => {
      const rule = challenge?.modifierRules?.[id] ?? lesson.modifierRules?.[id] ?? chapter?.modifierRules?.[id];
      const disabled = rule === "disabled";
      return { id, ...(typeof item === "string" ? { label: item } : item), disabled, active: !disabled && (state.modifiers?.[id] ?? rule === true) };
    });
  }

  private writeSetting(state: CourseRunState, lesson: CourseSection, key: string, value: unknown) {
    const choices = this.course.practice?.settings[key];
    if (!choices?.some(choice => choice === value)) throw new Error("Choose an allowed setting for this activity.");
    const [scope, name] = key.split(".");
    const record = preferenceKey(lesson, scope === "lesson" ? "lesson" : "course");
    const preferences = (state.preferences ??= {});
    (preferences[record] ??= {})[name!] = value as string | number | boolean;
    if (JSON.stringify(preferences[record]).length > 4096) throw new Error("Practice settings are too large.");
  }

  setSettings(input: { lesson?: unknown; challengeId?: unknown; control?: unknown; values?: unknown }) {
    return this.change(state => {
      const lesson = this.section(state.current, state);
      const practice = this.course.practice;
      const { values } = input;
      if (!practice || !lesson.challenges || lesson.view?.name !== practice.view || state.view !== "activity" ||
          input.lesson !== lesson.id || input.control !== state.practiceControl?.id ||
          input.challengeId !== this.challenge(lesson, state)?.id || state.assignment?.resume && state.assignment.locked ||
          !values || typeof values !== "object" || Array.isArray(values) || !Object.keys(values).length) {
        throw new Error("The current challenge changed.");
      }
      const modifiers = this.modifiersFor(lesson, state);
      for (const [key, value] of Object.entries(values)) {
        const modifier = modifiers?.find(item => key === `modifier.${item.id}`);
        if (modifier) {
          if (modifier.disabled || (value !== null && typeof value !== "boolean")) throw new Error("That modifier is unavailable.");
          if (value === null) delete state.modifiers?.[modifier.id];
          else (state.modifiers ??= {})[modifier.id] = value;
        } else {
          if (!Object.values(practice.settingsTabs ?? {}).some(tab => Object.hasOwn(tab, key))) throw new Error("Unknown course setting.");
          this.writeSetting(state, lesson, key, value);
        }
      }
      state.practiceControl = { id: randomUUID(), replay: state.practiceControl?.replay ?? false };
      this.event(state, "practice.configured", lesson.id, "learner");
    });
  }

  /** Navigation selects content; only the subsequent render activation runs hooks. */
  select(id: string, view: "introduction" | "activity" = "activity", challengeId?: string): Promise<CourseRunState> {
    return this.change(state => {
      const section = this.section(id, state);
      if (id === this.course.practice?.template?.id) {
        if (!state.assignment || state.assignment.locked || state.notifications.some(item => item.section === id)) {
          throw new Error("This practice is unavailable.");
        }
        if (!state.assignment.resume) this.startAssignment(state);
        else if (challengeId && challengeId !== state.challengeId) {
          if (!section.challenges?.some(item => item.id === challengeId)) throw new Error("Unknown challenge for this lesson.");
          state.challengeId = challengeId;
          state.practiceControl = { id: randomUUID(), replay: false };
          this.event(state, "section.selected", id, "learner");
        }
        return;
      }
      if (state.assignment?.resume) throw new Error("Finish the assigned practice and press Enter to continue.");
      if (this.locked(id, state)) throw new Error("This section is locked. Complete the preceding lessons and chapters first.");
      if (view === "introduction" && !section.intro) throw new Error("This section has no introduction.");
      if (challengeId !== undefined && (view !== "activity" || !section.challenges?.some(item => item.id === challengeId))) {
        throw new Error("Unknown challenge for this lesson.");
      }
      if (state.current !== id || !state.practiceControl?.replay || !challengeId) delete state.practiceControl;
      state.challengeId = challengeId ?? state.revisits?.find(item => item.lessonId === id)?.challengeId;
      state.current = id;
      state.view = view;
      this.event(state, "section.selected", id, "learner");
    });
  }

  private startAssignment(state: CourseRunState, fresh = false) {
    const template = this.course.practice?.template;
    const assignment = state.assignment;
    if (!template || !assignment || assignment.resume) return;
    const { current, view, challengeId, practiceControl } = state;
    assignment.resume = { current, view, challengeId, practiceControl };
    state.current = template.id;
    state.view = "activity";
    state.challengeId = template.challenges![0]!.id;
    state.practiceControl = { id: randomUUID(), replay: false };
    this.clearPractice(state, template, fresh);
    this.event(state, "practice.started", template.id, "learner");
  }

  private clearPractice(state: CourseRunState, template: CourseSection, resetPreferences: boolean) {
    for (const { id } of template.challenges!) {
      delete state.results?.[`${template.id}/${id}`];
      if (resetPreferences) delete state.preferences?.[preferenceKey(template, "challenge", id)];
    }
    if (resetPreferences) delete state.preferences?.[preferenceKey(template, "lesson")];
  }

  private returnFromPractice(state: CourseRunState) {
    const { assignment } = state;
    if (!assignment?.resume) return;
    const { resume } = assignment;
    const template = this.course.practice!.template!;
    const retire = template.challenges!.length > 1 && assignment.mode === "once";
    this.clearPractice(state, template, retire);
    state.notifications = state.notifications.filter(item => item.section !== template.id);
    delete assignment.resume;
    if (retire) delete state.assignment;
    state.current = resume.current;
    state.view = resume.view;
    state.challengeId = resume.challengeId;
    state.practiceControl = resume.practiceControl;
  }

  answerOffer(id: string, accept: boolean, alternate = false) {
    return this.change(state => {
      if (!state.offer || state.offer.id !== id || state.assignment?.resume) throw new Error("This practice offer has expired.");
      if (accept) {
        const choice = this.course.practice?.choice;
        if (alternate && !choice) throw new Error("This practice has no alternate.");
        state.assignment = alternate && choice
          ? { ...state.offer, pattern: choice.pattern, example: undefined, mode: "once", target: undefined }
          : state.offer;
        this.startAssignment(state, true);
      }
      delete state.offer;
      this.event(state, accept ? "practice.accepted" : "practice.declined", state.current, "learner");
    });
  }

  /** Availability is derived from confirmed progress, never a second persisted flag. */
  locked(id: string, state = this.read()): boolean {
    if (id === this.course.practice?.template?.id) return !state.assignment || Boolean(state.assignment.locked && !state.assignment.resume);
    if (state.completed.includes(id)) return false;
    return this.lineage(this.section(id)).some(section => {
      if (section.requires.some(required => !state.completed.includes(required))) return true;
      if (section.kind !== "lesson" && section.kind !== "chapter") return false;
      const parent = this.parents.get(section.id);
      if (section.optional || parent?.optional) return false;
      const siblings = parent?.children.filter(child => !child.optional) ?? [];
      const previous = siblings[siblings.findIndex(entry => entry.id === section.id) - 1];
      return Boolean(previous && !state.completed.includes(previous.id));
    });
  }

  /** Caller identity is supplied by the host/tool adapter, never trusted from MDX. */
  request(action: "slide.finish" | "lesson.finish", actor: "learner" | "agent", target?: string): Promise<CourseRunState> {
    return this.change(state => {
      const current = this.section(state.current, state);
      const lesson = this.lesson(current);
      if (state.view === "introduction") throw new Error("Continue to the activity before finishing it.");
      if (!lesson || target && target !== lesson.id) throw new Error("The action must target the current lesson.");
      if (actor === "agent" && !state.grants[lesson.id]?.includes(action)) throw new Error(`Agent has no permission for ${action}.`);
      if (state.assignment?.resume) {
        if (action !== "lesson.finish" || !lesson.challenges?.every(item => state.results?.[`${lesson.id}/${item.id}`])) {
          throw new Error("Complete the assigned practice first.");
        }
        const awaitingConfirmation = () => state.notifications.some(item => item.section === lesson.id);
        if (awaitingConfirmation()) return;
        this.event(state, "practice.finished", lesson.id, actor);
        if (!awaitingConfirmation()) this.returnFromPractice(state);
        return;
      }
      const firstFinish = action === "lesson.finish" && !state.completed.includes(lesson.id);
      this.dispatch(state, action, current, actor);
      if (firstFinish && this.course.practice?.notify === "review" && state.profile?.challengeId && state.profile.lessonId === lesson.id &&
          state.watch?.mode !== "off" && state.watch?.mode !== "gain" && !state.offer && !state.coachingAlert && Date.now() >= (state.quietUntil ?? 0)) {
        const chapter = this.parents.get(lesson.id);
        const checkpoint = chapter && state.completed.includes(chapter.id) && this.course.practice.map?.checkpoints?.includes(chapter.id);
        state.pendingReview = { id: state.profile.id, at: Date.now(), ...(checkpoint && { chapterId: chapter.id }) };
      }
      if (firstFinish && state.candidate?.lessonId === lesson.id) {
        const now = Date.now();
        if (now >= (state.quietUntil ?? 0) && now - Date.parse(state.candidate.at) < 300_000 && !state.offer) {
          state.profile = state.coachingAlert = state.candidate;
          state.quietUntil = now + 300_000;
        }
        delete state.candidate;
      }
    });
  }

  dismiss(id: string): Promise<CourseRunState> {
    return this.change(state => {
      const dismissed = state.notifications.find(item => item.id === id);
      state.notifications = state.notifications.filter(item => item.id !== id);
      if (state.assignment?.resume && dismissed?.section === state.current) this.returnFromPractice(state);
    });
  }

  savePreferences(input: { run: string; revision: string; lesson: string; control?: string; challengeId?: string; scope: "course" | "lesson" | "challenge"; values: unknown }) {
    return this.change(state => {
      const lesson = this.lesson(this.section(state.current));
      if (!lesson || input.run !== state.id || input.revision !== state.revision || input.lesson !== lesson.id || state.view === "introduction") {
        throw new Error("Open the current lesson before saving preferences.");
      }
      if (input.control !== state.practiceControl?.id || input.challengeId !== this.challenge(lesson, state)?.id) throw new Error("Practice changed.");
      const { values, scope } = input;
      if ((scope !== "course" && scope !== "lesson" && !(scope === "challenge" && input.challengeId)) || !values || typeof values !== "object" || Array.isArray(values) ||
        JSON.stringify(values).length > 4096 || Object.values(values).some(value => !["string", "boolean", "number"].includes(typeof value))) {
        throw new Error("Invalid display preferences.");
      }
      const key = preferenceKey(lesson, scope, input.challengeId);
      (state.preferences ??= {})[key] = values as Record<string, string | number | boolean>;
    });
  }

  private challenge(lesson: CourseSection | undefined, state: CourseRunState) {
    if (!lesson?.challenges) return;
    return lesson.challenges.find(item => item.id === state.challengeId)
      ?? lesson.challenges.find(item => !state.results?.[`${lesson.id}/${item.id}`]) ?? lesson.challenges[0];
  }

  private observedExercise(state: CourseRunState, input: Observation) {
    const lesson = this.lesson(this.section(state.current));
    const challenge = this.challenge(lesson, state);
    if (!this.history || !lesson?.view || !challenge || this.course.practice?.view !== lesson.view.name ||
        state.view === "introduction" || input.run !== state.id || input.revision !== state.revision ||
        input.lesson !== lesson.id || input.control !== state.practiceControl?.id || input.challengeId !== challenge.id) {
      throw new Error("Open the current practice activity before recording observations.");
    }
    return { lessonId: lesson.id, challengeId: challenge.id };
  }

  observe(input: Observation) {
    const state = this.read();
    const exercise = this.observedExercise(state, input);
    return this.history!.record(input.values, exercise, state.results ?? {}, Boolean(this.course.practice?.coaching), this.course.practice?.notify === "review");
  }

  // An intentional restart can be useful evidence even if the learner never
  // finishes the exercise. It earns no score, completion or skill comparison.
  recordRestart(input: Observation) {
    return this.change(state => {
      const { lessonId, challengeId } = this.observedExercise(state, input);
      const { context, restart } = input.values as { context: string; restart: Record<string, number> };
      const now = Date.now();
      const { since, activeMs, misses } = restart;
      if (!this.course.practice?.coaching?.encouragement || typeof context !== "string" || !/^[\w.-]{1,48}$/u.test(context) ||
          !Number.isSafeInteger(since) || since < 0 || since > now || !Number.isSafeInteger(activeMs) ||
          activeMs < 0 || activeMs > now - since + 1000 || !Number.isSafeInteger(misses) || misses < 0 || misses > 10000) {
        throw new Error("Invalid practice restart.");
      }
      if (this.course.practice?.notify === "review" || state.assignment?.resume || activeMs < 1500 || state.watch?.mode === "off" || state.watch?.mode === "gain") return;
      const prior = state.retries;
      if (prior && since <= prior.since) return;
      const retry = state.retries = prior && prior.context === context && prior.lesson === lessonId &&
        prior.challenge === challengeId && since - prior.since < 120_000 ? prior :
        { lesson: lessonId, challenge: challengeId, context, since, count: 0, misses: 0, affected: 0, activeMs: 0 };
      retry.since = since;
      retry.count++;
      retry.activeMs += activeMs;
      retry.misses += misses;
      if (misses) retry.affected++;
      if (retry.count >= 3 && retry.affected >= 2 && misses && !state.offer && now >= (state.quietUntil ?? 0)) {
        state.coachingAlert = { id: randomUUID(), at: new Date(now).toISOString(), lessonId, challengeId, context,
          reason: "repeated_restarts", attempts: retry.count, misses: retry.misses, activeMs: retry.activeMs };
        state.quietUntil = now + 300_000;
        delete state.candidate;
      }
    });
  }

  recordAttempt(input: { run: string; revision: string; lesson: string; control?: string; challengeId?: string; summary?: string; values: unknown; evidence?: unknown }) {
    return this.change(state => {
      const lesson = this.lesson(this.section(state.current));
      if (!lesson?.view || state.view === "introduction" || input.run !== state.id ||
          input.revision !== state.revision || input.lesson !== lesson.id) {
        throw new Error("Open the current activity before reporting an attempt.");
      }
      const challengeId = this.challenge(lesson, state)?.id;
      if (input.challengeId !== challengeId || input.control !== state.practiceControl?.id) throw new Error("The current challenge changed.");
      const metrics = input.values;
      if (!metrics || typeof metrics !== "object" || Array.isArray(metrics) || !Object.keys(metrics).length ||
          Object.keys(metrics).length > 32 || Object.entries(metrics).some(([key, value]) =>
            !/^[a-z][a-zA-Z0-9]{0,39}$/u.test(key) || (typeof value !== "boolean" && !Number.isFinite(value)))) {
        throw new Error("An attempt requires up to 32 numeric or boolean metrics.");
      }
      if (challengeId) {
        if (typeof input.summary !== "string" || !input.summary.trim() || input.summary.length > 64 || /[\r\n]/u.test(input.summary)) {
          throw new Error("A challenge needs a short result for its checklist.");
        }
        state.challengeId = challengeId;
        (state.results ??= {})[`${lesson.id}/${challengeId}`] = input.summary.trim();
      }
      const attempt = { id: randomUUID(), lessonId: lesson.id, challengeId, at: new Date().toISOString(), metrics: metrics as PracticeAttempt["metrics"] };
      let block: PracticeBlock | undefined;
      const rule = this.course.practice?.coaching;
      delete state.retries;
      if (state.assignment?.resume && rule) {
        const assignment = state.assignment;
        if (assignment.locked || state.notifications.some(item => item.section === lesson.id)) throw new Error("This practice is complete.");
        const score = attempt.metrics[rule.metric], quality = attempt.metrics[rule.quality];
        assignment.lastResult = input.summary;
        // One-time sets stay retryable through the last result. Enter confirms completion.
        assignment.locked = (assignment.mode === "once" && lesson.challenges?.length === 1) ||
          (assignment.mode === "target" && lesson.challenges?.every(item => state.results?.[`${lesson.id}/${item.id}`]) &&
            typeof score === "number" && score >= assignment.target! && typeof quality === "number" && quality >= rule.minimum);
      } else if (rule && this.history && lesson.view.name === this.course.practice?.view) {
        const reviewing = this.course.practice?.notify === "review";
        const watch = reviewing ? { mode: "off" as const, threshold: rule.threshold } : state.watch ?? { mode: "gain", threshold: rule.threshold };
        const analysis = this.history.profile(attempt, input.evidence, rule, watch);
        state.profile = analysis?.profile;
        block = analysis?.block;
        const profile = state.profile;
        if (!(state.coachingAlert?.stall || state.coachingAlert?.reason === "focused_practice" || state.coachingAlert?.reason === "review" ||
            state.coachingAlert?.reason === "map") || state.coachingAlert.context !== profile?.context ||
            Date.now() - Date.parse(state.coachingAlert.at) >= 300_000) delete state.coachingAlert;
        if (state.candidate?.lessonId !== lesson.id || state.candidate.challengeId === challengeId) delete state.candidate;
        if (profile?.change && !profile.stall && !state.completed.includes(lesson.id)) state.candidate = profile;
        if (block && profile && !reviewing) {
          const seen = new Set(state.reportedStalls);
          for (const row of block.skills) {
            if (row.count < 2 || row.misses || profile.stall?.skill === row.skill) continue;
            seen.delete(profile.context + "/" + row.skill);
            if (state.coachingAlert?.stall?.skill === row.skill) delete state.coachingAlert;
          }
          const now = Date.now();
          const key = profile.context + "/" + profile.stall?.skill;
          if (profile.stall && !seen.has(key) && watch.mode !== "off" && state.watch?.mode !== "gain" &&
              now >= (state.quietUntil ?? 0) && !state.offer && !state.coachingAlert) {
            state.coachingAlert = profile;
            state.quietUntil = now + 300_000;
            seen.add(key);
            delete state.candidate;
          }
          state.reportedStalls = [...seen];
        }
        if (rule.encouragement && profile && challengeId && watch.mode !== "off") {
          const now = Date.now();
          const active = attempt.metrics.activeMs;
          const since = (input.evidence as { since: number }).since;
          if (typeof active === "number" && Number.isSafeInteger(active) && active > 0 && active <= now - since + 1000) {
            // Count work, never wall time. One quiet opportunity per stretch.
            if (!state.focus || now - state.focus.last - active > 600_000) {
              state.focus = { last: now, activeMs: 0, attempts: 0, records: 0 };
            }
            const focus = state.focus;
            focus.last = now;
            focus.activeMs += active;
            focus.attempts++;
            if (profile.personalBest) focus.records++;
            if (focus.activeMs >= 300_000 && !focus.acknowledged && watch.mode !== "drop" &&
                now >= (state.quietUntil ?? 0) && !state.offer && !state.coachingAlert && !profile.stall) {
              state.coachingAlert = { id: attempt.id, at: attempt.at, lessonId: lesson.id, challengeId, context: profile.context,
                reason: "focused_practice", activeMs: focus.activeMs, attempts: focus.attempts, records: focus.records };
              focus.acknowledged = true;
              state.quietUntil = now + 300_000;
              delete state.candidate;
            }
          }
        }
      }
      state.attempts = [...(state.attempts ?? []), attempt].slice(-6);
      if (!this.history && challengeId && this.course.practice?.view === lesson.view.name) (state.pendingPractice ??= []).push(attempt);
      state.revisits = state.revisits?.filter(item => item.lessonId !== lesson.id || (item.challengeId && item.challengeId !== challengeId));
      return block;
    });
  }

  acknowledgePractice(ids: Set<string>) {
    if (this.course.practice?.coaching) return this.change(state => {
      if (state.coachingAlert && ids.has(state.coachingAlert.id)) delete state.coachingAlert;
    });
    if (this.history) return this.history.acknowledge(ids);
    return this.change(state => {
      state.pendingPractice = state.pendingPractice?.filter(item => !ids.has(item.id));
    });
  }

  coach(input: { sectionId: string; token: string; action: "practice.watch" | "practice.assign" | "practice.update" | "practice.lock" | "practice.remove";
    setting?: unknown; value?: unknown; reason?: unknown; skills?: unknown; pattern?: unknown; example?: unknown; challenges?: unknown }) {
    return this.change(state => {
      const practice = this.course.practice;
      const lesson = this.section(state.current);
      if (!practice?.coaching || !lesson.challenges || lesson.view?.name !== practice.view ||
          state.view === "introduction" || input.sectionId !== state.current || practiceToken(state) !== input.token) {
        throw new Error("Practice changed. Read dojo_context again.");
      }
      if (input.action === "practice.watch") {
        const mode = input.setting;
        const threshold = input.value ?? state.watch?.threshold ?? practice.coaching.threshold;
        if ((mode !== "off" && mode !== "gain" && mode !== "drop" && mode !== "both") ||
            typeof threshold !== "number" || !Number.isInteger(threshold) || threshold < 10 || threshold > 100) {
          throw new Error("Choose off, gain, drop or both and a percentage from 10 to 100.");
        }
        state.watch = { mode, threshold };
        delete state.focus;
        delete state.retries;
        delete state.coachingAlert;
        delete state.candidate;
      } else if (input.action === "practice.remove" || input.action === "practice.lock") {
        if (!state.assignment) throw new Error("There is no practice assignment.");
        this.returnFromPractice(state);
        this.clearPractice(state, practice.template!, true);
        if (input.action === "practice.remove") delete state.assignment;
        else if (state.assignment) state.assignment.locked = true;
        delete state.offer;
      } else {
        const profile = state.profile;
        const catalog = this.catalog(state);
        const context = profile?.context ?? catalog?.context;
        const prior = input.action === "practice.update" ? state.offer ?? state.assignment : undefined;
        const editing = prior && (prior === state.offer || prior.resume);
        if (editing && (!practice.authoring || !input.challenges || state.notifications.some(item => item.section === state.current))) {
          throw new Error("Only replace offered or active challenges with a new authored set before completion.");
        }
        if (input.action === "practice.update" && !prior) throw new Error("There is no practice assignment to update.");
        const skills = input.skills ?? prior?.skills, reason = input.reason ?? prior?.reason;
        const mode = input.setting ?? prior?.mode ?? "once";
        const target = input.value ?? prior?.target;
        const pattern = input.pattern ?? prior?.pattern;
        const lines = input.challenges === undefined ? prior?.challenges :
          practiceLines(input.challenges, practice.authoring ? practice.template?.challenges?.length ?? 0 : 0, catalog?.alphabet);
        const example = input.example ?? (pattern === prior?.pattern && skills === prior?.skills ? prior?.example : undefined);
        if (pattern !== undefined && (typeof pattern !== "string" || !practice.patterns?.includes(pattern) ||
            (input.action === "practice.assign" && pattern === practice.choice?.pattern))) {
          throw new Error("Choose a pattern from practicePatterns.");
        }
        if (example !== undefined && (!pattern || typeof example !== "string" || !example.trim() ||
            example.length > (practice.index ? 180 : 48) || /[\p{C}\p{Zl}\p{Zp}]/u.test(example))) {
          throw new Error("Use one line of plain text within the practice pattern limit.");
        }
        if (!practice.template || !context || (!prior && (state.assignment?.resume || state.offer)) || typeof reason !== "string" ||
            (mode !== "once" && mode !== "repeat" && mode !== "target") ||
            (mode === "target" && (typeof target !== "number" || !Number.isFinite(target) || target <= 0)) ||
            !reason.trim() || reason.length > 180 || !Array.isArray(skills) || !skills.length || skills.length > (practice.index ? 8 : 3) ||
            new Set(skills).size !== skills.length ||
            (skills !== prior?.skills && skills.some(skill => typeof skill !== "string" || !/^[\w.-]{1,48}$/u.test(skill) ||
              (!Array.isArray(catalog?.drills[skill]) && ![...(profile?.combinations ?? []), ...(profile?.strongest ?? []),
                ...(profile?.progress?.priorities ?? []), ...(profile?.progress?.gains ?? [])].some(row => row.skill === skill))))) {
          throw new Error("Choose observed or indexed skills and a short cue for an available practice slot.");
        }
        const related = !lines && catalog && this.history?.related(catalog.context, catalog.group,
          catalog.related(skills[0]).filter(skill => !skills.includes(skill)))[0]?.skill;
        const assignment: Assignment = { id: randomUUID(), skills, ...(related && { related }), reason: reason.trim(), mode,
          ...(pattern && { pattern }), ...(example && { example: example.trim() }), ...(lines && { challenges: lines }),
          context: prior && skills === prior.skills ? prior.context : context,
          ...(mode === "target" && { target: target as number }) };
        if (prior && prior === state.assignment) {
          if (lines !== prior.challenges || skills !== prior.skills || pattern !== prior.pattern || example !== prior.example) {
            this.clearPractice(state, practice.template, true);
          }
          state.assignment = assignment;
          if (prior.resume) {
            assignment.resume = prior.resume;
            state.challengeId = practice.template.challenges![0].id;
            state.practiceControl = { id: randomUUID(), replay: false };
          }
        } else state.offer = assignment;
        if (practice.authoring) this.event(state, prior ? "practice.updated" : "practice.offered", state.current, "agent");
        delete state.coachingAlert;
      }
      this.event(state, input.action, lesson.id, "agent");
    });
  }

  controlPractice(input: { sectionId: string; token: string; reason: string; lessonId?: string; challengeId?: string;
      setting?: string; value?: unknown }) {
    return this.change(state => {
      const practice = this.course.practice;
      const current = this.section(state.current);
      const lesson = input.lessonId ? this.section(input.lessonId) : current;
      if (!practice || state.assignment?.resume || practice.template?.id === lesson.id || !lesson.challenges || !current.challenges || current.view?.name !== practice.view ||
          lesson.view?.name !== practice.view || state.view === "introduction" || this.locked(lesson.id, state) ||
          input.sectionId !== current.id || practiceToken(state) !== input.token) {
        throw new Error("Practice changed or is unavailable. Read dojo_context again.");
      }
      if (!input.reason.trim() || input.reason.length > 180) throw new Error("Give a short practice instruction.");
      if (input.setting !== undefined) {
        const key = input.setting;
        const value = input.value;
        if (input.lessonId || input.challengeId || !Object.hasOwn(practice.settings, key) ||
            !practice.settings[key]?.some(choice => choice === value)) throw new Error("Choose an allowed setting for this activity.");
        this.writeSetting(state, current, key, value);
      } else {
        const id = input.challengeId;
        if ((id !== undefined && (!lesson.challenges.some(item => item.id === id) ||
            (!state.results?.[`${lesson.id}/${id}`] && (lesson !== current || this.challenge(current, state)?.id !== id)))) ||
            (id === undefined && lesson !== current && !state.completed.includes(lesson.id))) {
          throw new Error("Repeat the current lesson, a completed lesson or an attempted challenge.");
        }
        state.current = lesson.id;
        state.challengeId = id ?? lesson.challenges[0]!.id;
      }
      state.practiceControl = input.setting === undefined
        ? { id: randomUUID(), reason: input.reason.trim(), replay: !input.challengeId }
        : { id: randomUUID(), replay: false };
      this.event(state, input.setting === undefined ? "practice.restarted" : "practice.configured", lesson.id, "agent");
    });
  }

  recommend(sectionId: string, lessonId: string, reason: string, challengeId?: string) {
    return this.change(state => {
      const lesson = this.section(lessonId);
      if (state.current !== sectionId || !lesson.challenges || this.locked(lessonId, state) ||
          (challengeId === undefined ? !state.completed.includes(lessonId)
            : !lesson.challenges.some(item => item.id === challengeId) || !state.results?.[`${lessonId}/${challengeId}`])) {
        throw new Error("Recommend only a completed lesson or an attempted challenge in this course.");
      }
      if (!reason.trim() || reason.length > 180) throw new Error("Give a short reason for practising again.");
      state.revisits = [...(state.revisits ?? []).filter(item => item.lessonId !== lessonId),
        { lessonId, challengeId, reason: reason.trim() }];
    });
  }

  exportFingerprint(): string {
    const state = this.read();
    return createHash("sha256").update(JSON.stringify({ revision: state.revision, events: state.events, checks: state.checks })).digest("hex");
  }

  rememberExport(fingerprint: string, result: { traceId: string; url: string }): Promise<CourseRunState> {
    return this.change(state => {
      if (this.exportFingerprint() !== fingerprint) throw new Error("The run changed while it was being exported. Refresh before exporting again.");
      state.exported = { fingerprint, ...result };
    });
  }

  invalidateCheck(lessonId: string): Promise<CourseRunState> {
    return this.change(state => { state.checks[lessonId] = { id: state.checks[lessonId]?.id ?? randomUUID(), sourceHash: state.checks[lessonId]?.sourceHash ?? "", status: "stale" }; });
  }

  startCheck(lessonId: string, sourceHash: string): Promise<CourseRunState> {
    return this.change(state => {
      if (this.lesson(this.section(state.current))?.id !== lessonId) throw new Error("Open the lesson before checking it.");
      state.checks[lessonId] = { id: randomUUID(), sourceHash, status: "running" };
      this.event(state, "checks.started", lessonId, "runtime");
    });
  }

  /** Only the host runner calls this; there is no client-supplied verdict endpoint. */
  recordCheck(lessonId: string, report: TestReport, sourceHash: string, attempt: string): Promise<CourseRunState> {
    return this.change(state => {
      const lesson = this.lesson(this.section(state.current));
      if (lesson?.id !== lessonId) throw new Error("The lesson changed while its checks ran.");
      if (state.checks[lessonId]?.status !== "running" || state.checks[lessonId].id !== attempt) throw new Error("This check was superseded. Run the current code again.");
      state.checks[lessonId] = { id: attempt, sourceHash, report, status: report.complete ? "passed" : "failed" };
      this.event(state, "checks.completed", lessonId, "runtime");
      if (report.complete) {
        const visit = (nodes: CourseNode[]) => {
          for (const node of nodes) if (node.kind === "component") {
            if (node.name === "OnPass") this.handlers(state, lesson, node.children);
            else visit(node.children);
          }
        };
        visit(lesson.document);
      }
    });
  }

  private dispatch(state: CourseRunState, action: string, scope: CourseSection, actor: CourseRunEvent["actor"]) {
      if (action.startsWith("agent.allow.")) {
        const lesson = this.lesson(scope);
        if (!lesson) throw new Error("Agent activity permissions must belong to a lesson or slide.");
        state.grants[lesson.id] = [...new Set([...(state.grants[lesson.id] ?? []), action.slice("agent.allow.".length)])];
        return;
      }
      const current = this.section(state.current);
      const lesson = this.lesson(current);
      if (action === "slide.finish") {
        if (!lesson) throw new Error("Open a lesson before advancing.");
        if (current.kind !== "slide") throw new Error("Open a slide before advancing it.");
        this.complete(state, current, actor, action);
        const next = lesson.children[lesson.children.findIndex(item => item.id === current.id) + 1];
        if (next) state.current = next.id;
      } else if (action === "lesson.finish") {
        if (!lesson) throw new Error("Open a lesson before finishing.");
        if (state.completed.includes(lesson.id)) return;
        if (lesson.challenges?.some(item => !state.results?.[`${lesson.id}/${item.id}`])) {
          throw new Error("Finish the remaining challenges before completing this lesson.");
        }
        if (lesson.activity === "Editor") {
          const window = lesson.document.find(node => node.kind === "component" && node.name === "Editor");
          const file = window?.kind === "component" ? resolve(this.contentRoot, dirname(lesson.source), String(window.props.file)) : "";
          const codeHash = createHash("sha256").update(readFileSync(file, "utf8")).digest("hex");
          if (state.checks[lesson.id]?.status !== "passed" || state.checks[lesson.id].sourceHash !== codeHash) throw new Error("Editor completion requires confirmed test evidence for the current code.");
        }
        this.complete(state, lesson, actor, action);
        let parent = this.parents.get(lesson.id);
        while (parent && parent.children.every(child => child.optional || state.completed.includes(child.id))) {
          this.complete(state, parent, "runtime");
          parent = this.parents.get(parent.id);
        }
        const chapter = this.parents.get(lesson.id);
        const lessons = chapter?.optional ? chapter.children : this.course.children.filter(item => !item.optional).flatMap(item => item.children);
        const next = lessons[lessons.findIndex(entry => entry.id === lesson.id) + 1];
        if (next && !this.locked(next.id, state)) {
          const nextChapter = this.parents.get(next.id);
          const introduction = nextChapter?.id !== this.parents.get(lesson.id)?.id && nextChapter?.intro ? nextChapter : next.intro ? next : undefined;
          state.current = introduction?.id ?? next.children[0]?.id ?? next.id;
          delete state.practiceControl;
          delete state.challengeId;
          state.view = introduction ? "introduction" : "activity";
          this.event(state, "section.selected", state.current, "runtime", action);
        }
      } else if (action === "chapter.finish" || action === "course.finish") {
        const target = this.lineage(scope).find(item => item.kind === (action === "chapter.finish" ? "chapter" : "course"));
        if (!target || !target.children.every(child => child.optional || state.completed.includes(child.id))) throw new Error("Complete the required child sections first.");
        this.complete(state, target, actor, action);
      } else throw new Error(`Unknown course action: ${action}.`);
  }

  context() {
    const state = this.read();
    const section = this.section(state.current, state);
    const assignment = state.assignment;
    if (assignment?.resume && section.id === this.course.practice?.template?.id) {
      const choice = this.course.practice?.choice;
      const line = assignment.challenges?.[section.challenges!.findIndex(item => item.id === state.challengeId)];
      const lesson = { ...section, ...(choice && { title: assignment.pattern === choice.pattern ? choice.alternate : choice.primary }),
        document: section.document.map(node =>
        node.kind === "component" && node.name === section.view?.name
          ? { ...node, props: { ...node.props, assignmentId: assignment.id, skills: assignment.skills.join(","), context: assignment.context,
              ...(assignment.related && { related: assignment.related }),
              ...(line && { practiceText: line.text, practiceRetry: line.retry }),
              ...(assignment.pattern && { pattern: assignment.pattern, example: assignment.example ?? null }),
              mode: assignment.mode, target: assignment.target ?? null, minimum: this.course.practice?.coaching?.minimum ?? null,
              finished: assignment.locked ? assignment.lastResult ?? null : null } } : node) };
      return { current: lesson, lesson, state, challenge: this.challenge(lesson, state), actions: [] };
    }
    const current = section.view ? this.descriptionFor(section, state) : section;
    const lesson = this.lesson(current);
    return { current, lesson, state, challenge: this.challenge(lesson, state), actions: lesson ? state.grants[lesson.id] ?? [] : [] };
  }

  private descriptionFor(section: CourseSection, state: CourseRunState) {
    const variants = section.document.filter(node => node.kind === "component" && node.name === "Description" && node.props.when);
    if (!variants.length) return section;
    const selected = variants.find(node => {
      if (node.kind !== "component") return false;
      const [scope, name] = String(node.props.when).split(".");
      return state.preferences?.[preferenceKey(section, scope === "lesson" ? "lesson" : "course")]?.[name!] === node.props.is;
    });
    return { ...section, document: section.document.filter(node => node.kind !== "component" || node.name !== "Description" ||
      (selected ? node === selected : !node.props.when)) };
  }

  private section(id: string, state?: CourseRunState) {
    const section = this.sections.get(id);
    if (!section) throw new Error(`Unknown course section: ${id}.`);
    const lines = state?.assignment?.challenges;
    if (lines && id === this.course.practice?.template?.id) {
      return { ...section, challenges: lines.map(({ title }, i) => ({ id: section.challenges![i].id, title })) };
    }
    return section;
  }
  private lineage(section: CourseSection): CourseSection[] {
    const parent = this.parents.get(section.id);
    return parent ? [...this.lineage(parent), section] : [section];
  }
  private lesson(section: CourseSection): CourseSection | undefined {
    return this.lineage(section).find(item => item.kind === "lesson");
  }
  private complete(state: CourseRunState, section: CourseSection, actor: CourseRunEvent["actor"], action?: string) {
    if (state.completed.includes(section.id)) return;
    state.completed.push(section.id);
    this.event(state, `${section.kind}.completed`, section.id, actor, action);
  }
  private event(state: CourseRunState, type: string, section: string, actor: CourseRunEvent["actor"], action?: string, hookId?: string) {
    state.events.push({ id: randomUUID(), at: new Date().toISOString(), type, section, actor, ...(action ? { action } : {}), ...(hookId ? { hookId } : {}) });
    const owner = this.section(section);
    const visit = (nodes: CourseNode[]) => {
      for (const node of nodes) if (node.kind === "component") {
        if (node.name === "On" && node.props.event === type) this.handlers(state, owner, node.children);
        else if (node.name !== "On" && node.name !== "OnPass") visit(node.children);
      }
    };
    visit(owner.document);
  }
  private handlers(state: CourseRunState, owner: CourseSection, nodes: CourseNode[]) {
    for (const node of nodes) if (node.kind === "component") {
      if (node.name === "Hook") this.dispatch(state, String(node.props.action), owner, "runtime");
      else if (node.name === "Dialog") state.notifications.push({
        id: randomUUID(), section: owner.id, title: String(node.props.title ?? "Course update"), content: node.children,
        ...(node.props.celebrate === true && { celebrate: true }),
        ...(typeof node.props.confirm === "string" && { confirm: node.props.confirm }),
      });
    }
  }
  private change(update: (state: CourseRunState) => void | PracticeBlock): Promise<CourseRunState> {
    const transaction = (pending.get(this.path) ?? Promise.resolve()).catch(() => undefined).then(() => {
      const state = this.read();
      const previousAttempt = state.attempts?.at(-1)?.id;
      const block = update(state);
      mkdirSync(dirname(this.path), { recursive: true });
      const temporary = `${this.path}.${randomUUID()}.tmp`;
      try {
        writeFileSync(temporary, `${JSON.stringify(state, null, 2)}\n`);
        const persist = () => renameSync(temporary, this.path);
        if (this.history && state.attempts?.length && state.attempts.at(-1)?.id !== previousAttempt) {
          this.history.saveAttempts(state.attempts, persist, block || undefined);
        } else persist();
      } catch (error) {
        if (existsSync(temporary)) unlinkSync(temporary);
        throw error;
      }
      return state;
    });
    pending.set(this.path, transaction);
    void transaction.finally(() => { if (pending.get(this.path) === transaction) pending.delete(this.path); }).catch(() => undefined);
    return transaction;
  }
}

export type PracticeMap = NonNullable<Awaited<ReturnType<CourseRun["practiceMap"]>>>;

export function preferenceKey(lesson: CourseSection, scope: "course" | "lesson" | "challenge", challengeId?: string) {
  if (scope === "challenge") return `${lesson.view?.name ?? lesson.activity}/${lesson.id}/${challengeId}`;
  return `${lesson.view?.name ?? lesson.activity}/${scope === "lesson" ? lesson.id : ""}`;
}

export function practiceToken(state: CourseRunState) {
  return [state.id, state.events.at(-1)?.id, state.attempts?.at(-1)?.id].join("/");
}
