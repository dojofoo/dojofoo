import { arr, bool, method, num, obj, oneOf, opt, plugin, Server, Session, SessionId, str } from "@earendil-works/pi-roam/v1";
import { ConversationKey } from "@earendil-works/pi-roam/v1/harness";

export const dojo = plugin("dojo.foo");

export const Avatar = dojo.preference("avatar", {
  version: 1, schema: str({ max: 262144, pattern: "^(data:image/(png|jpeg);base64,[A-Za-z0-9+/]+=*)?$" }), default: "",
});
export const Appearance = dojo.preference<"roam" | "dark" | "light">("appearance", {
  version: 1, schema: oneOf("roam", "dark", "light"), default: "roam",
});

const tools = arr(obj({ name: str(), description: str(), parameters: str() }));
export const Inventory = dojo.remote("inventory", {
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

export const Library = dojo.remote("library", {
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

export const Material = dojo.remote("material", {
  version: 4, params: {}, hostAddress: () => Server(),
  admission: obj({ session: SessionId }),
  state: { bound: bool(), authoring: bool(), kata: bool() },
  methods: {
    read: method(obj({ file: opt(str({ max: 512 })) }), obj({ authoring: bool(), instructions: str(), context: str() })),
    verify: method(obj({}), str()),
  },
});
