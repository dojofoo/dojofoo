import { existsSync, readFileSync, readdirSync, realpathSync, statSync } from "node:fs";
import { createHash } from "node:crypto";
import { basename, dirname, relative, resolve, sep } from "node:path";
import { createProcessor } from "@mdx-js/mdx";
import { parse } from "yaml";
import { courseActions, componentDefinition, courseEvents, type CourseComponent, type CourseNode, type CourseSection, type CourseValue, type MdxCourse } from "../schema.js";

type Syntax = {
  type: string; name?: string | null; value?: string; children?: Syntax[];
  position?: { start: { offset?: number; line: number }; end: { offset?: number } };
  attributes?: Array<{ type: string; name?: string; value?: string | null | { value: string; data?: { estree?: { body: Array<{ expression?: Expression }> } } } }>;
};
type Expression = {
  type: string; value?: unknown; name?: string; operator?: string; argument?: Expression;
  object?: Expression; property?: Expression; expression?: Expression;
  elements?: Array<Expression | null>; children?: Expression[];
  openingElement?: { name: Expression; attributes: Array<{ type: string; name: Expression; value?: Expression | null }> };
};
const stableId = /^[a-zA-Z0-9][a-zA-Z0-9._-]*$/u;

/** File discovery and MDX parsing never evaluate imports, expressions, or hooks. */
export function readMdxCourse(directory: string): MdxCourse {
  const root = realpathSync(directory);
  const sources = new Map<string, string>();
  const sections = new Map<string, CourseSection>();
  const views = new Map<string, NonNullable<CourseSection["view"]>>();
  let credit: MdxCourse["credit"];
  let practice: MdxCourse["practice"];
  function inside(path: string) {
    const target = realpathSync(path);
    const rel = relative(root, target);
    if (rel === ".." || rel.startsWith(`..${sep}`) || rel.startsWith(sep)) throw new Error("Course resource escapes the course.");
    return target;
  }
  const local = (path: string) => relative(root, path).split(sep).join("/");
  function read(path: string) {
    const target = inside(path);
    const text = readFileSync(target, "utf8");
    sources.set(local(target), text);
    return text;
  }
  function document(path: string, kind: CourseSection["kind"]) {
    const text = read(path);
    const front = text.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/u);
    const metadata: Record<string, unknown> = front ? parse(front[1]) : {};
    if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) throw new Error(`${local(path)}: frontmatter must be a mapping.`);
    const body = text.slice(front?.[0].length ?? 0);
    const lineOffset = (front?.[0].match(/\n/gu) ?? []).length;
    function fail(message: string, node?: Syntax): never {
      throw new Error(`${local(path)}:${(node?.position?.start.line ?? 1) + lineOffset}: ${message}`);
    }
    function component(name: string, props: Record<string, CourseValue>, children: CourseNode[], parent: string): CourseComponent {
      const def = componentDefinition(name);
      // Course-local windows are data here. Only the isolated browser frame loads the module.
      if (!def && parent === "lesson" && /^[A-Z][A-Za-z0-9]*View$/u.test(name)) {
        const path = resolve(root, "views", name + ".js");
        if (!views.has(name) && existsSync(path)) {
          const target = inside(path);
          if (!statSync(target).isFile() || statSync(target).size > 256 * 1024) fail("A lesson view must be a module up to 256 KiB.");
          views.set(name, { name, source: local(target), digest: createHash("sha256").update(read(target)).digest("hex") });
        }
        if (views.has(name)) {
          if (children.length || Object.values(props).some(value => typeof value === "object")) fail("A lesson view accepts only text, number or boolean properties.");
          return { kind: "component", name, props, children };
        }
      }
      if (!def) fail(`Use a registered course component, not <${name}>.`);
      if (!def.parents.includes(parent)) fail(`${name} requires ${def.parents.join(" or ")}, not ${parent}.`);
      for (const key of Object.keys(props)) if (!def.props.includes(key)) fail(`Unsupported ${name} property: ${key}.`);
      if (name.startsWith("Course.")) {
        const required = (key: string) => {
          const value = props[key];
          return typeof value === "string" && value.trim() ? value : fail(`${name} requires text for ${key}.`);
        };
        for (const key of Object.keys(props)) required(key);
        if (["Course.Feature", "Course.Question", "Course.Link", "Course.Video"].includes(name)) required("title");
        if (["Course.Image", "Course.Video", "Course.Link", "Course.Curriculum", "Course.Footer"].includes(name) && children.length) {
          fail(`Use a self-closing ${name}.`);
        }
        if (name === "Course.Overview" && children.filter(child => child.kind === "component" && child.name === "Course.Footer").length > 1) {
          fail("An overview has one Course.Footer.");
        }
        if (["Course.Features", "Course.FAQ", "Course.Overview"].includes(name) &&
            (!children.length || children.some(child => child.kind !== "component"))) fail(`${name} requires component children.`);
        if (name === "Course.Header" && "ratio" in props) {
          const parts = required("ratio").split(":");
          if (parts.length !== 2 || parts.some(part => !/^\d+(?:\.\d+)?$/u.test(part) || !Number.isFinite(Number(part)) || Number(part) <= 0)) {
            fail('Course.Header ratio requires positive width and height, e.g. ratio="2:1".');
          }
        }
        if (name === "Course.Header" && children.length) {
          if ("src" in props || "alt" in props || children.length !== 1 || children[0]?.kind !== "component") {
            fail("Course.Header needs one image or video.");
          }
        } else if (["Course.Header", "Course.Image", "Course.Video"].includes(name)) {
          const src = required("src");
          const video = name === "Course.Video";
          if (!video) required("alt");
          const extensions = video ? /\.(mp4|webm)$/iu : /\.(png|jpe?g|webp|svg)$/iu;
          if (!extensions.test(src) || /^(?:\/|[a-z][\w+.-]*:)|[\\?#\0]/iu.test(src)) fail(`${name} needs a relative course media path.`);
          const file = resolve(dirname(path), src);
          if (!existsSync(file)) fail(`Missing course media: ${src}.`);
          const stat = statSync(inside(file));
          if (!stat.isFile() || stat.size > 100 * 1024 * 1024) fail("Course media must be a file up to 100 MiB.");
        }
        if (name === "Course.Link") {
          const href = required("href");
          if (!URL.canParse(href) || !["http:", "https:"].includes(new URL(href).protocol)) fail("Course.Link requires an HTTP or HTTPS URL.");
        }
      }
      if (name === "Description" && ("when" in props || "is" in props) &&
          (parent !== "lesson" || typeof props.when !== "string" || !/^(course|lesson)\.[a-z][a-zA-Z0-9]*$/u.test(props.when) ||
           !["string", "boolean", "number"].includes(typeof props.is))) {
        fail("Conditional lesson descriptions need a scoped preference and a scalar comparison.");
      }
      if (name === "Dialog" && (("celebrate" in props && typeof props.celebrate !== "boolean") ||
          ("confirm" in props && (typeof props.confirm !== "string" || !props.confirm.trim() || props.confirm.length > 48)))) {
        fail("Use a boolean celebration flag and a short confirmation label.");
      }
      if (name === "Hook") {
        if (typeof props.action !== "string" || !(courseActions as readonly string[]).includes(props.action)) fail(`Unknown action: ${String(props.action)}.`);
        if (!["On", "OnPass"].includes(parent) && (typeof props.id !== "string" || !stableId.test(props.id))) fail("A standalone hook requires a stable id.");
      }
      if (name === "On" && !(courseEvents as readonly unknown[]).includes(props.event)) fail(`Unknown event: ${String(props.event)}.`);
      if (["Slides", "Editor"].includes(name) && children.filter(child => child.kind === "component" && child.name === "Navigation").length > 1) fail("An activity has one Navigation region.");
      if (name === "Editor" && typeof props.file !== "string") fail("Editor requires a file path.");
      if (name === "Tests" && (!Array.isArray(props.files) || !props.files.length || props.files.some(item => typeof item !== "string"))) fail("Tests requires a nonempty array of file paths.");
      if (name === "Slides" && props.src !== undefined && typeof props.src !== "string") fail("Slides src must be a directory path.");
      if (name === "Evals" && props.scope !== undefined && !["lesson", "chapter", "course"].includes(String(props.scope))) fail("Evals scope must be lesson, chapter, or course.");
      return { kind: "component", name, props, children };
    }
    function jsxName(node: Expression): string {
      if (node.type === "JSXIdentifier") return node.name!;
      if (node.type === "JSXMemberExpression") return `${jsxName(node.object!)}.${jsxName(node.property!)}`;
      return fail("Use a registered component name.");
    }
    function value(expr: Expression, parent: string): CourseValue {
      if (expr.type === "Literal" && (expr.value === null || ["string", "boolean", "number"].includes(typeof expr.value))) return expr.value as CourseValue;
      if (expr.type === "ArrayExpression") return expr.elements!.map(item => item ? value(item, parent) : fail("Sparse arrays are not declarative props."));
      if (expr.type === "JSXElement" || expr.type === "JSXFragment") return jsx(expr, parent) as unknown as CourseValue;
      return fail("Use declarative literals or registered component compositions, not executable expressions.");
    }
    function jsx(expr: Expression, parent: string): CourseNode[] {
      if (expr.type === "JSXFragment") return (expr.children ?? []).flatMap(child => jsx(child, parent));
      if (expr.type === "JSXText") return expr.value ? [{ kind: "markdown", value: String(expr.value) }] : [];
      if (expr.type !== "JSXElement") return fail("Use registered component compositions in navigation slots.");
      const opening = expr.openingElement!;
      const name = jsxName(opening.name);
      const props: Record<string, CourseValue> = {};
      for (const attr of opening.attributes) {
        if (attr.type !== "JSXAttribute") fail("Spread properties are not declarative.");
        const key = jsxName(attr.name);
        if (key in props) fail(`Duplicate property: ${key}.`);
        props[key] = !attr.value ? true : attr.value.type === "JSXExpressionContainer" ? value(attr.value.expression!, name) : value(attr.value, name);
      }
      return [component(name, props, (expr.children ?? []).flatMap(child => jsx(child, name)), parent)];
    }
    function nodes(items: Syntax[], parent: string): CourseNode[] {
      return items.flatMap((node): CourseNode[] => {
        if (["mdxjsEsm", "mdxFlowExpression", "mdxTextExpression"].includes(node.type)) fail("Course content must be declarative; imports and executable expressions are unsupported.", node);
        if (node.type === "mdxJsxFlowElement" || node.type === "mdxJsxTextElement") {
          if (!node.name) fail("Fragments belong in component-valued properties.", node);
          const props: Record<string, CourseValue> = {};
          for (const attr of node.attributes ?? []) {
            if (attr.type !== "mdxJsxAttribute" || !attr.name) fail("Spread properties are not declarative.", node);
            if (attr.name in props) fail(`Duplicate property: ${attr.name}.`, node);
            const expr = typeof attr.value === "object" && attr.value ? attr.value.data?.estree?.body[0]?.expression : undefined;
            props[attr.name] = expr ? value(expr, node.name) : attr.value === null || attr.value === undefined ? true : typeof attr.value === "string" ? attr.value : fail("Invalid declarative property.", node);
          }
          return [component(node.name, props, nodes(node.children ?? [], node.name), parent)];
        }
        // Markdown may contain inline MDX. Keep plain prose intact, but never hide
        // executable or unregistered content inside a paragraph/list/code wrapper.
        const embedded: Syntax[] = [];
        function inspect(child: Syntax): void {
          if (child.type.startsWith("mdx")) { embedded.push(child); return; }
          if (child.type === "html") fail("Use registered components, not raw HTML.", child);
          child.children?.forEach(inspect);
        }
        inspect(node);
        if (!embedded.length) return [{ kind: "markdown", value: body.slice(node.position?.start.offset, node.position?.end.offset) }];
        const output: CourseNode[] = [];
        let offset = node.position?.start.offset ?? 0;
        for (const child of embedded) {
          const before = body.slice(offset, child.position?.start.offset);
          if (before.trim()) output.push({ kind: "markdown", value: before });
          output.push(...nodes([child], parent));
          offset = child.position?.end.offset ?? offset;
        }
        const after = body.slice(offset, node.position?.end.offset);
        if (after.trim()) output.push({ kind: "markdown", value: after });
        return output;
      });
    }
    const tree = createProcessor().parse(body) as unknown as Syntax;
    const content = nodes(tree.children ?? [], kind);
    return { metadata, content, fail };
  }
  function section(path: string, kind: CourseSection["kind"]): CourseSection {
    const { metadata: meta, content, fail } = document(path, kind);
    const id = typeof meta.id === "string" ? meta.id : kind === "slide"
      ? basename(path, ".mdx").replace(/\.md$/u, "") : fail("Section requires a stable id in frontmatter.");
    if (!stableId.test(id)) fail("Section requires a stable id in frontmatter.");
    if (sections.has(id)) fail(`Duplicate section id: ${id}.`);
    if (meta.title !== undefined && typeof meta.title !== "string") fail("Title must be text.");
    if (kind === "course" && meta.practice !== undefined) {
      const { view, settings, settingsTabs, modifiers, notify, coaching, skill, patterns, history, index, analysis, choice, authoring, map } = (meta.practice ?? {}) as Record<string, unknown>;
      if (typeof view !== "string" || !/^[A-Z][a-zA-Z0-9]*View$/u.test(view) ||
          !settings || typeof settings !== "object" || Array.isArray(settings)) return fail("Practice requires a view and settings.");
      if (notify !== undefined && notify !== "changes" && notify !== "review") return fail("Use practice.notify: changes or review, or omit it.");
      practice = { view, settings: {}, ...(notify && { notify }) };
      if (modifiers !== undefined) {
        if (!modifiers || typeof modifiers !== "object" || Array.isArray(modifiers) || Object.keys(modifiers).length > 8 ||
            Object.entries(modifiers).some(([id, value]) => {
              const label = typeof value === "string" ? value : value?.label;
              return !/^[a-z][a-zA-Z0-9]{0,31}$/u.test(id) || typeof label !== "string" || !label.trim() || label.length > 40 ||
                (typeof value !== "string" && (typeof value.note !== "string" || value.note.length > 180 ||
                  Object.keys(value).some(key => key !== "label" && key !== "note")));
            })) {
          return fail("Use up to eight named practice modifiers with short labels.");
        }
        practice.modifiers = modifiers as typeof practice.modifiers;
      }
      if (map !== undefined) {
        const { asset, title, caption, checkpoints } = (map ?? {}) as Record<string, unknown>;
        if (!index || !coaching || typeof asset !== "string" || !/^assets\/[\w-]+\.svg$/u.test(asset) ||
            typeof title !== "string" || !title.trim() || title.length > 64 ||
            typeof caption !== "string" || !caption.trim() || caption.length > 180) return fail("Practice maps need an indexed course, a local SVG, a title and a caption.");
        const image = inside(resolve(root, asset));
        if (!statSync(image).isFile() || statSync(image).size > 1024 * 1024) return fail("Practice map must be a file up to 1 MiB.");
        read(image);
        if (checkpoints !== undefined && (notify !== "review" || !Array.isArray(checkpoints) ||
            checkpoints.some(id => typeof id !== "string" || !stableId.test(id)))) {
          return fail("Map checkpoints require practice.notify review and a list of chapter IDs.");
        }
        practice.map = { asset, title, caption, ...(checkpoints && { checkpoints }) };
      }
      if (authoring !== undefined) {
        if (typeof authoring !== "boolean") return fail("Use a boolean for practice.authoring.");
        practice.authoring = authoring;
      }
      if (history !== undefined) {
        if (!notify || typeof history !== "string" || !/^[a-z][a-z0-9-]{0,47}$/u.test(history)) return fail("Use a stable practice history name.");
        practice.history = history;
      }
      if (index !== undefined) {
        if (typeof index !== "string" || !/^[a-z][a-z0-9-]{0,47}\.json$/u.test(index)) return fail("Use a local practice index filename.");
        const file = inside(resolve(root, index));
        if (statSync(file).size > 2_000_000) return fail("Practice index too large.");
        practice.index = local(file);
      }
      if (notify === "review" && (!practice.index || !coaching)) return fail("Practice reviews require coaching and a skill index.");
      if (analysis !== undefined) {
        if (!practice.index || !coaching || typeof analysis !== "string" || !/^[a-z][a-z0-9-]{0,47}\.([jt]s)$/u.test(analysis)) {
          return fail("Practice analysis requires an index, coaching and a local .js or .ts file.");
        }
        const path = inside(resolve(root, analysis));
        if (local(path) !== analysis || !statSync(path).isFile() || statSync(path).size > 64 * 1024) {
          return fail("Use a regular practice analysis file up to 64 KiB in the course root.");
        }
        practice.analysis = { file: analysis, digest: createHash("sha256").update(read(path)).digest("hex") };
      }
      if (skill !== undefined) {
        if (typeof skill !== "string" || !/^[a-z0-9][a-z0-9-]{0,62}$/u.test(skill)) return fail("Use a course skill name.");
        const path = resolve(root, "skills", skill, "SKILL.md");
        if (!existsSync(path) || !read(path).trim()) return fail("Missing practice skill.");
        practice.skill = local(path);
      }
      if (patterns !== undefined) {
        if (!Array.isArray(patterns) || !patterns.length || patterns.length > 16 ||
            patterns.some(name => typeof name !== "string" || !stableId.test(name) || name.length > 32)) {
          return fail("Use a list of practice pattern names.");
        }
        practice.patterns = patterns;
      }
      if (choice !== undefined) {
        const { primary, alternate, pattern } = (choice ?? {}) as Record<string, unknown>;
        if (typeof primary !== "string" || typeof alternate !== "string" || typeof pattern !== "string" ||
            ![primary, alternate].every(label => label.trim() && label.length <= 48) || !practice.patterns?.includes(pattern)) {
          return fail("A practice choice needs two labels and a declared alternate pattern.");
        }
        practice.choice = { primary, alternate, pattern };
      }
      if (coaching !== undefined) {
        const { metric, quality, minimum, threshold, group, stalls, encouragement, recovery } = (coaching ?? {}) as Record<string, unknown>;
        if (!notify || typeof metric !== "string" || typeof quality !== "string" ||
            ![metric, quality].every(name => /^[a-z][a-zA-Z0-9]{0,39}$/u.test(name)) ||
            typeof group !== "string" || !/^[\w.-]{1,24}$/u.test(group) ||
            typeof minimum !== "number" || !Number.isFinite(minimum) ||
            typeof threshold !== "number" || !Number.isInteger(threshold) || threshold < 10 || threshold > 100) {
          return fail("Practice coaching needs change tracking, a metric, quality measure, minimum, group and threshold from 10 to 100.");
        }
        if (stalls !== undefined && typeof stalls !== "boolean") return fail("Use a boolean for coaching.stalls.");
        if (encouragement !== undefined && typeof encouragement !== "boolean") return fail("Use a boolean for coaching.encouragement.");
        if (recovery !== undefined && (typeof recovery !== "boolean" || (recovery && group.length > 15))) {
          return fail("Use a boolean for coaching.recovery and a group of up to 15 characters.");
        }
        practice.coaching = { metric, quality, minimum, threshold, group, ...(recovery === true && { recovery }), ...(stalls === true && { stalls }),
          ...(encouragement === true && { encouragement }) };
      }
      for (const [key, choices] of Object.entries(settings)) {
        if (!/^(course|lesson)\.[a-z][a-zA-Z0-9]{0,39}$/u.test(key) || !Array.isArray(choices) || !choices.length ||
            choices.some(item => typeof item !== "boolean" && !Number.isFinite(item) && (typeof item !== "string" || item.length > 80))) {
          return fail("Practice settings require a scoped key and a list of allowed values.");
        }
        practice.settings[key] = choices;
      }
      if (settingsTabs !== undefined) {
        if (!settingsTabs || typeof settingsTabs !== "object" || Array.isArray(settingsTabs) || Object.keys(settingsTabs).length > 3) {
          return fail("Use a mapping of up to three settings tabs.");
        }
        practice.settingsTabs = {};
        for (const [tab, controls] of Object.entries(settingsTabs)) {
          if (!tab.trim() || tab.trim() !== tab || tab.length > 24 || /^(material|video|slides|code|difficulty|__proto__)$/iu.test(tab) ||
              !controls || typeof controls !== "object" || Array.isArray(controls) || !Object.keys(controls).length || Object.keys(controls).length > 12 ||
              Object.entries(controls).some(([key, label]) => !Object.hasOwn(practice!.settings, key) ||
                typeof label !== "string" || !label.trim() || label.length > 48)) {
            return fail("Use a distinct tab name and short labels for declared practice settings.");
          }
          practice.settingsTabs[tab] = controls as Record<string, string>;
        }
      }
    }
    if (kind === "course" && meta.credit !== undefined) {
      if (!meta.credit || typeof meta.credit !== "object") fail("Credit must be a mapping.");
      const { name, url, logo, figure, icon, frames, placement } = meta.credit as Record<string, unknown>;
      if (typeof name !== "string" || !name.trim()) return fail("Credit requires a name.");
      const link = typeof url === "string" ? URL.parse(url) : null;
      if (link?.protocol !== "https:" || link.username || link.password) return fail("Credit requires an HTTPS URL without credentials.");
      const image = (file: unknown) => {
        if (typeof file !== "string" || !/^assets\/[\w-]+\.(png|svg|webp|jpg)$/u.test(file)) return fail("Credit images must be local files in assets/.");
        const stat = statSync(inside(resolve(root, file)));
        if (!stat.isFile() || stat.size > 1024 * 1024) return fail("Credit image must be a file up to 1 MiB.");
        return file;
      };
      const pose = (source: unknown) => {
        const sprite = typeof source === "string" && /^(.+\.svg)#([a-zA-Z][\w-]*)$/u.exec(source);
        return sprite ? `${image(sprite[1])}#${sprite[2]}` : image(source);
      };
      if (logo === undefined && (icon === undefined || figure === undefined)) fail("Supply a credit logo or both an icon and a figure.");
      credit = { name: name.trim(), url: link.href, ...(logo === undefined ? {} : { logo: image(logo) }),
        ...(figure === undefined ? {} : { figure: pose(figure) }), ...(icon === undefined ? {} : { icon: image(icon) }) };
      if (placement === "top") credit.placement = placement;
      else if (placement !== undefined) fail("Use credit.placement: top or omit it.");
      if (frames !== undefined) {
        if (!credit.figure || !frames || typeof frames !== "object" || Array.isArray(frames) || Object.keys(frames).length > 15) {
          return fail("Credit frames require a figure and a mapping of up to 15 named images.");
        }
        credit.frames = Object.fromEntries(Object.entries(frames).map(([key, file]) => {
          if (!/^[a-z][a-zA-Z0-9]{0,31}$/u.test(key)) return fail("Invalid credit frame name.");
          return [key, pose(file)];
        }));
      }
    }
    let intro: CourseSection["intro"];
    if (meta.intro !== undefined && meta.intro !== false) {
      if (kind === "slide") fail("Slides do not have a separate introduction.");
      if (meta.intro === true) intro = { title: "Intro" };
      else if (meta.intro && typeof meta.intro === "object" && !Array.isArray(meta.intro)
        && Object.keys(meta.intro).every(key => key === "title") && typeof (meta.intro as { title?: unknown }).title === "string"
        && (meta.intro as { title: string }).title.trim()) intro = { title: (meta.intro as { title: string }).title.trim() };
      else fail("Intro must be true, false, or a mapping with a nonempty title.");
    }
    if (meta.order !== undefined && (typeof meta.order !== "number" || !Number.isFinite(meta.order))) fail("Order must be a finite number.");
    if (meta.optional !== undefined && (kind !== "chapter" || typeof meta.optional !== "boolean")) fail("Only chapters can be optional.");
    if (meta.marker !== undefined && (kind !== "chapter" || typeof meta.marker !== "string" || !/^[a-zA-Z0-9]{1,3}$/u.test(meta.marker))) {
      fail("Use a short chapter marker of one to three letters or digits.");
    }
    const requires = meta.requires === undefined ? [] : Array.isArray(meta.requires) ? meta.requires : [meta.requires];
    if (requires.some(item => typeof item !== "string" || !stableId.test(item))) fail("Prerequisites must be stable section IDs.");
    const overviews = content.filter(node => node.kind === "component" && node.name === "Course.Overview");
    if (overviews.length > 1 || (overviews.length && !intro)) fail("Use one Course.Overview in a section with intro enabled.");
    const heading = content.find(node => node.kind === "markdown" && /^#\s/mu.test(node.value));
    const entry: CourseSection = { id, kind, title: String(meta.title ?? (heading?.kind === "markdown" ? heading.value.match(/^#\s+(.+)$/mu)?.[1] : undefined) ?? id),
      source: local(path), order: Number(meta.order ?? 0), ...(meta.optional === true && { optional: true }), requires: requires as string[], document: content, children: [], hooks: [], ...(intro ? { intro } : {}) };
    if (typeof meta.marker === "string") entry.marker = meta.marker;
    sections.set(id, entry);
    const components: CourseComponent[] = [];
    function visit(items: CourseNode[], inEvent = false) {
      for (const node of items) if (node.kind === "component") {
        components.push(node);
        if (node.name === "Hook" && !inEvent) {
          if (entry.hooks.some(hook => hook.id === node.props.id)) fail(`Duplicate hook id: ${String(node.props.id)}.`);
          entry.hooks.push({ id: String(node.props.id), action: String(node.props.action) });
        }
        visit(node.children, inEvent || node.name === "On" || node.name === "OnPass");
      }
    }
    visit(content);
    const windows = components.filter(node => componentDefinition(node.name)?.activity || views.has(node.name));
    if (kind === "lesson" && windows.length !== 1) fail("A lesson requires one activity window.");
    if (windows[0]) {
      const view = views.get(windows[0].name);
      if (view) entry.view = view;
      entry.activity = view ? "View" : componentDefinition(windows[0].name)!.activity;
    }
    if (!entry.view && components.some(item => item.name === "Description" && item.props.when)) {
      fail("Conditional descriptions require a course view.");
    }
    function rules(value: unknown): NonNullable<CourseSection["modifierRules"]> {
      if (!value || typeof value !== "object" || Array.isArray(value) || Object.entries(value).some(([id, rule]) =>
        !Object.hasOwn(practice?.modifiers ?? {}, id) || (typeof rule !== "boolean" && rule !== "disabled"))) {
        return fail("Use declared modifier names with true, false or disabled.");
      }
      return value as NonNullable<CourseSection["modifierRules"]>;
    }
    if (meta.modifierRules !== undefined) {
      if (kind !== "chapter" && !(kind === "lesson" && entry.view?.name === practice?.view && practice)) {
        return fail("Use modifierRules on a chapter or a practice lesson.");
      }
      entry.modifierRules = rules(meta.modifierRules);
    }
    if (meta.challenges !== undefined) {
      if (!entry.view || !meta.challenges || typeof meta.challenges !== "object" || Array.isArray(meta.challenges)) {
        return fail("Challenges require a lesson view and a mapping of IDs to titles.");
      }
      entry.challenges = Object.entries(meta.challenges).map(([id, title]) => {
        if (!stableId.test(id) || typeof title !== "string" || !title.trim()) return fail("Each challenge requires a stable ID and a title.");
        return { id, title: title.trim() };
      });
      if (!entry.challenges.length) fail("A challenge list cannot be empty.");
    }
    if (meta.challengeModifiers !== undefined) {
      const byId = meta.challengeModifiers;
      if (!entry.challenges || entry.view?.name !== practice?.view || !byId || typeof byId !== "object" || Array.isArray(byId)) {
        return fail("Use challengeModifiers on a practice lesson with challenges.");
      }
      for (const [id, value] of Object.entries(byId)) {
        const challenge = entry.challenges.find(item => item.id === id);
        if (!challenge) return fail("Unknown challenge in challengeModifiers.");
        challenge.modifierRules = rules(value);
      }
    }
    for (const node of components) {
      const paths = node.name === "Editor" ? [node.props.file] : node.name === "Tests" ? node.props.files as CourseValue[] : [];
      for (const asset of paths) {
        const resource = inside(resolve(dirname(path), String(asset)));
        // Learner edits are run evidence, not a new authored course revision.
        if (node.name === "Editor") readFileSync(resource, "utf8");
        else read(resource);
      }
    }
    if (kind === "course" && existsSync(resolve(root, "DOJO.md"))) {
      read(resolve(root, "DOJO.md"));
      entry.guidance = "DOJO.md";
    }
    // Notes belong to the index they sit beside. A sibling practice.mdx is a separate activity.
    const owner = kind === "lesson" ? entry : entry.intro;
    if (owner && basename(path) === "index.mdx") {
      const notes = ["SENSEI.mdx", "SENSEI.md"].map(name => resolve(dirname(path), name)).find(file => existsSync(file));
      if (notes) {
        read(notes);
        owner.guidance = local(notes);
      }
    }
    if (kind === "course" || kind === "chapter") {
      const folder = resolve(dirname(path), kind === "course" ? "chapters" : "lessons");
      if (!existsSync(folder)) fail(`Missing ${basename(folder)} directory.`);
      entry.children = readdirSync(inside(folder)).filter(name => statSync(inside(resolve(folder, name))).isDirectory())
        .map(name => section(inside(resolve(folder, name, "index.mdx")), kind === "course" ? "chapter" : "lesson"));
      if (!entry.children.length) fail(`The ${kind} requires at least one child.`);
    } else if (entry.activity === "Slides") {
      const folder = inside(resolve(dirname(path), String(windows[0].props.src ?? "slides")));
      entry.children = readdirSync(folder).flatMap(name => {
        const file = inside(resolve(folder, name));
        if (statSync(file).isDirectory()) return [section(inside(resolve(file, "index.mdx")), "slide")];
        return /\.mdx?$/u.test(name) ? [section(file, "slide")] : [];
      });
      if (!entry.children.length) fail("Slides requires at least one slide.");
    }
    entry.children.sort((a, b) => a.order - b.order || a.source.localeCompare(b.source, "en"));
    return entry;
  }
  const course = section(resolve(root, "index.mdx"), "course");
  // A specially labelled chapter does not consume an ordinary chapter number.
  if (course.children.some(chapter => chapter.marker)) {
    let number = 0;
    for (const chapter of course.children) chapter.marker ??= String(++number).padStart(2, "0");
  }
  if (practice?.map?.checkpoints?.some(id => !course.children.some(chapter => chapter.id === id))) {
    throw new Error("Unknown chapter in practice.map.checkpoints.");
  }
  if (course.children.every(chapter => chapter.optional)) throw new Error("Keep at least one required chapter.");
  if (practice?.coaching && existsSync(resolve(root, "practice.mdx"))) {
    const template = section(inside(resolve(root, "practice.mdx")), "lesson");
    const allowed = (node: CourseNode) => {
      if (node.kind !== "component") return false;
      if (node.name === practice!.view) return true;
      if (node.name === "Description") return node.children.every(child => child.kind === "markdown");
      const [dialog] = node.children;
      return node.name === "On" && node.props.event === "practice.finished" && node.children.length === 1 &&
        dialog.kind === "component" && dialog.name === "Dialog" && dialog.children.every(child => child.kind === "markdown");
    };
    if (template.view?.name !== practice.view || !template.challenges?.length || template.requires.length || template.intro ||
        !template.document.every(allowed) || template.document.filter(node => node.kind === "component" && node.name === "On").length > 1) {
      throw new Error("practice.mdx requires challenges, the registered view, plain descriptions and at most one completion dialog.");
    }
    sections.delete(template.id);
    practice.template = template;
  }
  const visiting = new Set<string>(); const visited = new Set<string>();
  function prerequisites(entry: CourseSection) {
    if (visiting.has(entry.id)) throw new Error(`${entry.source}: prerequisite cycle at ${entry.id}.`);
    if (visited.has(entry.id)) return;
    visiting.add(entry.id);
    for (const id of entry.requires) {
      const required = sections.get(id);
      if (!required) throw new Error(`${entry.source}: Unknown prerequisite: ${id}.`);
      prerequisites(required);
    }
    visiting.delete(entry.id); visited.add(entry.id);
  }
  sections.forEach(prerequisites);
  const hash = createHash("sha256");
  [...sources].sort(([a], [b]) => a.localeCompare(b)).forEach(([path, text]) => hash.update(JSON.stringify([path, text])));
  if (practice && ![...sections.values()].some(entry => entry.view?.name === practice?.view && entry.challenges)) {
    throw new Error("Practice requires a lesson using the declared view with challenges.");
  }
  return { ...course, ...(credit && { credit }), ...(practice && { practice }), revision: hash.digest("hex") };
}
