import { readFileSync } from "node:fs";
import { hostedCourses } from "@dojofoo/ui/hosted-build";

export default hostedCourses({
  plugins: [{
    name: "dojo-roam",
    buildStart() {
      const fileName = "dojofoo-mono.svg";
      const source = readFileSync("../../assets/brand/" + fileName, "utf8");
      this.emitFile({ type: "asset", fileName: "dojofoo-black.svg", source: source.replaceAll("fill:white", "fill:black") });
    },
  }],
  styles: [{
    postcssPlugin: "dojo-roam-portals",
    AtRule: {
      scope(rule) {
        rule.params = rule.params.replace("[data-dojo-portal]",
          "body:has([data-dojo-app]) [data-base-ui-portal]:has([data-command-menu], [data-providers-models], [data-providers-levels], [data-me])");
      },
    },
    Rule(rule) {
      if (rule.selector.startsWith(":is(.dark,") && !rule.selector.includes("data-base-ui-portal"))
        rule.selector += ", :scope:is(body:has([data-dojo-app=dark]) [data-base-ui-portal])";
      // Pi portals the settings and pickers outside the themed Dojo tree.
      const theme = rule.selector.match(/^(?::root)?(\[data-ui-(?:theme|derive)[^\]]*\])(:is\(\.dark|,)/);
      if (theme && !rule.selector.includes("data-base-ui-portal")) {
        const mode = theme[2] === "," ? "light" : "dark";
        rule.selector += `, :scope:is(body:has([data-dojo-app=${mode}] ${theme[1]}) [data-base-ui-portal])`;
      }
    },
  }],
});
