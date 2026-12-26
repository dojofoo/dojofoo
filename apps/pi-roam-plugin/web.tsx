import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { CodingRailActions, CodingRailRows } from "@earendil-works/pi-roam/v1/web/coding";
import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { homePart } from "@earendil-works/pi-roam/v1/web/home";
import { pageHold, workspacePage, appView, Components, componentOf, MenuBookIcon } from "@earendil-works/pi-roam/v1/web";
import { preferenceSection, profileRow } from "@earendil-works/pi-roam/v1/web/preferences";
import { composerPart, ComposerFooterView, toolCard } from "@earendil-works/pi-roam/v1/web/transcript";
import { CourseFooter, PickerSlot } from "./web/composer.tsx";
import { CoursesTile, CourseFolderIcon } from "./web/navigation.tsx";
import { courseRoute } from "./web/route.ts";
import { Courses, CourseToolbar } from "./web/app.tsx";
import { editorSection, EditorSettings, ProfilePhoto } from "./web/settings.tsx";
import { Proposal, ProgressButton, CheckResult, Completion, Question, LearningCard } from "./web/tool-cards.tsx";
import { tools } from "./dist/tools.ts";
import { dojoPlugin } from "./plugin.ts";
import { CoursesApp, Folder } from "./contract.ts";
import { messages } from "./messages.ts";

import "./dist/uix.css";

export default defineFacet((_host, self) => {
  self.contribute(Translations, messages.translations);
  pageHold(self, CourseToolbar);
  workspacePage(self, Folder, { title: messages.message("folder"), icon: MenuBookIcon });
  self.contribute(CodingRailRows, [{
    kind: Folder.name,
    icon: ({ row }) => <CourseFolderIcon name={row.name} depth={row.path.length}
      summary={row.kind === "workspace" && row.presence.kind === "present" ? row.presence.summary : null} />,
  }]);
  self.contribute(CodingRailActions, [{
    id: dojoPlugin.id("open-course"), title: messages.message("openCourse"), order: 75, icon: MenuBookIcon,
    appliesTo: row => row.kind === "workspace" && row.workspaceKind === SessionWorkspace.name && /^(Sensei|Kyoshi) · /.test(row.name),
    async run(row, _ctx, links) {
      links.open({ kind: "workspace", workspace: row.workspace }, { kind: "app", app: CoursesApp });
    },
  }]);
  appView(self, { id: CoursesApp, chrome: "app", title: messages.message("title"), icon: MenuBookIcon, component: Courses, route: courseRoute });
  homePart(self, { slot: "tile", part: dojoPlugin.id("courses"), component: CoursesTile });
  preferenceSection(self, { name: editorSection, title: messages.message("appearance"), icon: MenuBookIcon, component: EditorSettings });
  profileRow(self, { slot: "profile", part: dojoPlugin.id("photo"), component: ProfilePhoto });
  toolCard(self, tools.propose.name, {
    hasResult: call => call.status === "done" && call.args.kind === "object",
    result: ({ call }) => call.args.kind === "object" ? <Proposal input={call.args.value} /> : null,
  });
  toolCard(self, tools.context.name, {
    hasResult: call => call.status === "done" && call.args.kind === "object" && call.args.value.action === "practice.map",
    result: ProgressButton,
  });
  toolCard(self, tools.check.name, {
    hasResult: call => call.status === "done",
    result: ({ call }) => <CheckResult output={call.output} />,
  });
  toolCard(self, tools.complete.name, {
    hasResult: call => call.status === "done",
    result: ({ call }) => <Completion session={call.session} />,
  });
  toolCard(self, tools.ask.name, {
    hasResult: call => call.status === "done" && call.args.kind === "object" && typeof call.args.value.question === "string",
    result: ({ call }) => call.args.kind === "object" ? <Question session={call.session}
      title={String(call.args.value.question)} options={call.args.value.options} /> : null,
  });
  toolCard(self, tools.surface.name, {
    hasResult: call => call.status === "done",
    result: ({ call }) => <LearningCard input={call.args.kind === "object" ? call.args.value : null} />,
  });
  composerPart(self, { slot: "controls", part: dojoPlugin.id("pickers"), component: PickerSlot });
  self.contribute(Components, [componentOf(ComposerFooterView, CourseFooter, { replaces: true })]);
});
