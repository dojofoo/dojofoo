import { contribute, defineFacet, invalid, until, Workspace } from "@earendil-works/pi-roam/v1";
import { conversationId } from "@earendil-works/pi-roam/v1/harness";
import { admitBySessionAccess, CODEMODE_TOOL_NAME, WorkerRuntime, getCurrentSystemPrompt, getCurrentTools, type Agent } from "@earendil-works/pi-roam/v1/worker";
import { HarnessPlugins, SessionHarness } from "@earendil-works/pi-roam/v1/worker/harness";
import { dojoPlugin } from "./plugin.ts";
import { Inventory, Material } from "./own.ts";
import { kyoshi, sensei, kata, a2ui } from "./worker/extensions.ts";

const extensions = { lesson: sensei, author: kyoshi, kata, a2ui };
const sections = { lesson: "dojo_roam,instructions", kata: "dojo_kata,dojo_roam,instructions", author: "instructions" };

const describe = ({ name, description, parameters }: Agent["tools"][number]) =>
  ({ name, description, parameters: JSON.stringify(parameters, null, 2) });

export default defineFacet((host) => {
  contribute(host, dojoPlugin.id("surfaces"), part => {
    const workspace = part.registry(WorkerRuntime).value.session;
    const here = part.get(Workspace, { workspace });
    const material = part.get(Material, {});
    // Roam derives JSON. Only the local contribution holds executable extensions.
    const name = part.derive([here.info, material.mentor], ([info, mentor]) => {
      if (!info.present || !info.private) return null;
      if (mentor) return mentor;
      return info.name === "Dojo Tools" ? "a2ui" : null;
    });
    const plugins = part.writable<(typeof extensions)[keyof typeof extensions][]>([]);
    part.on(name, ({ value }) => plugins.set(value ? [extensions[value]] : []));
    part.contribute(HarnessPlugins, plugins);
  });
  host.serve(Inventory, ({ session }, _principal, _admitted, self) => {
    const here = self.get(Workspace, { workspace: session });
    function requirePrivate() {
      const info = here.info.value;
      if (!info.present || !info.private) throw invalid("args", "Dojo requires a private session.");
    }
    const harness = self.registry(SessionHarness);
    return {
      async teach({ conversation }, ctx) {
        const source = await ctx.get(Material, {});
        const material = await source.read({}, ctx);
        requirePrivate();
        const open = await until(harness, value => value !== undefined, ctx);
        await open?.ready(ctx);
        const chat = await open?.durable.conversation(conversationId(conversation), ctx);
        if (!chat) throw invalid("args", "Conversation unavailable");
        const selected = extensions[material.mentor];
        const activeTools = selected.tools!;
        const instructions = material.instructions;
        await chat.configure({ extensions: [selected], tools: activeTools, modelTools: activeTools, instructions }, ctx);
        const agent = await chat.agent(ctx);
        if (agent.extensions.length !== 1 || agent.extensions[0]?.name !== selected.name ||
            agent.instructions !== instructions || agent.sections.map(s => s.key).sort().join(",") !== sections[material.mentor]) {
          throw invalid("args", "Sensei could not isolate the course prompt.");
        }
        return [...agent.tools, ...agent.callable, ...agent.deferred].map(tool => tool.name);
      },
      async list({ conversation, context }, ctx) {
        requirePrivate();
        const open = await until(harness, value => value !== undefined, ctx);
        const chat = await open?.durable.conversation(conversationId(conversation), ctx);
        if (!chat) throw invalid("args", "Conversation unavailable");
        const agent = await chat.agent(ctx);
        const messages = context ? (await chat.context(ctx)).messages : [];
        const direct = new Set(agent.tools.map(tool => tool.name));
        return {
          model: agent.model?.modelId ?? "",
          sections: agent.sections.map(section => section.key),
          prompt: getCurrentSystemPrompt(messages),
          offered: getCurrentTools(messages).map(tool => tool.name),
          messages: messages.filter(m => m.role !== "system").map(m => ({
            role: m.role === "toolResult" ? "Result · " + m.toolName : m.role,
            text: typeof m.content === "string" ? m.content : m.content.map(part => {
              if (part.type === "text") return part.text;
              if (part.type === "image") return "[Image]";
              if (part.type === "toolCall") return part.name + "(" + JSON.stringify(part.arguments) + ")";
              return "";
            }).filter(Boolean).join("\n"),
          })),
          direct: context ? [] : agent.tools.map(describe),
          code: !context && direct.has(CODEMODE_TOOL_NAME)
            ? agent.callable.filter(tool => !direct.has(tool.name)).map(describe)
            : [],
        };
      },
    };
  }, { admit: admitBySessionAccess(Inventory) });
});
