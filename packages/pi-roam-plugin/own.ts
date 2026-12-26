// Private remotes shared by the page, server and session worker.
import { arr, bool, method, num, obj, nullable, oneOf, opt, Server, Session, SessionId, str } from "@earendil-works/pi-roam/v1";
import { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import { dojoPlugin } from "./plugin.ts";

const tools = arr(obj({ name: str(), description: str(), parameters: str() }));
export const Inventory = dojoPlugin.remote("inventory", {
  version: 4,
  params: { session: SessionId },
  hostAddress: ({ session }) => Session({ session }),
  admission: obj({}),
  methods: { teach: method(obj({ conversation: ConversationKey }), arr(str())), list: method(obj({ conversation: ConversationKey, context: bool() }), obj({
    direct: tools, code: tools, model: str(), sections: arr(str()),
    prompt: str(), offered: arr(str()), messages: arr(obj({ role: str(), text: str() })),
  })) },
  ticks: { configure: { gives: ["list", "teach"] } },
});

export const Library = dojoPlugin.remote("library", {
  version: 5,
  params: {},
  hostAddress: () => Server(),
  admission: obj({}),
  methods: {
    figure: method(obj({ query: str({ max: 4096 }) }), str()),
    request: method(obj({ method: str(), path: str({ max: 4096 }), body: str({ max: 1048576 }) }),
      obj({ status: num(), body: str(), type: str() })),
    open: method(obj({ start: bool() }), str()), mentor: method(obj({ run: str(), lesson: str({ max: 512 }) }), SessionId) },
});

export const CourseLink = dojoPlugin.remote("course-link", {
  version: 1, params: { session: SessionId }, hostAddress: () => Server(),
  admission: obj({}), methods: { path: method(obj({}), str()) },
});

const mentor = oneOf("lesson", "kata", "author");
export const Material = dojoPlugin.remote("material", {
  version: 5, params: {}, hostAddress: () => Server(),
  admission: obj({ session: SessionId }),
  state: { mentor: nullable(mentor) },
  methods: {
    read: method(obj({ file: opt(str({ max: 512 })) }), obj({ mentor, instructions: str(), context: str() })),
    verify: method(obj({}), str()),
  },
});
