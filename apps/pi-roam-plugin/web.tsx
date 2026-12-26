import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { homePart } from "@earendil-works/pi-roam/v1/web/home";
import { appView, Components, componentOf, MenuBookIcon } from "@earendil-works/pi-roam/v1/web";
import { preferenceSection, profileRow } from "@earendil-works/pi-roam/v1/web/preferences";
import { composerPart, ComposerFooterView, toolCard } from "@earendil-works/pi-roam/v1/web/transcript";
import { CourseFooter, PickerSlot } from "./web/composer.tsx";
import { CoursesTile } from "./web/navigation.tsx";
import { courseRoute } from "./web/route.ts";
import { Courses } from "./web/app.tsx";
import { editorSection, EditorSettings, ProfilePhoto } from "./web/settings.tsx";
import { Proposal, ProgressButton, CheckResult, Completion, Question, LearningCard } from "./web/tool-cards.tsx";
import { tools } from "./dist/tools.ts";
import { dojoPlugin } from "./plugin.ts";
import { CoursesApp } from "./contract.ts";
import { messages } from "./messages.ts";

import "./dist/uix.css";

export default defineFacet((_host, self) => {
  self.contribute(Translations, messages.translations);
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
