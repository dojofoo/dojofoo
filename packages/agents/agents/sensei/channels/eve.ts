import { httpBasic } from "@dojofoo/harness/channels/auth";
import { defaultEveAuth, eveChannel } from "@dojofoo/harness/channels/eve";
import { senseiHostPort } from "@dojofoo/agents/sensei/agent";
import { dojoTags, formatKataContext, type SenseiContext } from "@dojofoo/protocol";
import { runtime } from "../runtime.ts";

export default eveChannel({
  auth: async request => {
    const caller = await httpBasic((await runtime()).auth)(request);
    // Only the local host holds this credential, and it checks the agent's info when it starts
    return caller ? { ...caller, allowAgentInfo: true } : caller;
  },
  // Each turn sees the current lesson (a kata's file and latest check, or an interactive slide and answer), never kept in history;
  // a browser-sent clientContext is replaced
  onMessage: async (ctx, message) => {
    const port = senseiHostPort(await runtime());
    if (!port || !ctx.eve.sessionId) return { auth: defaultEveAuth(ctx), clientContext: [] };
    const context = await port.call<SenseiContext>("context", ctx.eve.sessionId, {});
    // The automatic welcome needs the visible introduction once. Practice instructions and
    // history remain available through dojo_context and on every learner turn.
    if (context.kind === "interactive" && context.lesson.view === "introduction" &&
        typeof message === "string" && message.startsWith(dojoTags.begin)) {
      const { courseTitle, sectionKind, sectionId, lessonId, view, location, title, material, sensei, completed } = context.lesson;
      return { auth: defaultEveAuth(ctx), clientContext: [JSON.stringify({
        courseTitle, sectionKind, sectionId, lessonId, view, location, title, material, sensei, completed,
      })] };
    }
    return { auth: defaultEveAuth(ctx), clientContext: [context.kind === "kata" ? formatKataContext(context) : JSON.stringify(context.lesson)] };
  },
});
