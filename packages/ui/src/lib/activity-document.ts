import bootstrap from "./activity-frame.js?raw";
import { components, hooks } from "@dojofoo/course-sdk/runtime";

const url = (mime: string, text: string) => `data:${mime};charset=utf-8,${encodeURIComponent(text)}`;
export function activityDocument(css?: string) {
  const imports = {
    "@dojofoo/course-sdk/components": url("text/javascript", components),
    "@dojofoo/course-sdk/hooks": url("text/javascript", hooks),
  };
  const nonce = crypto.randomUUID();
  return `<!doctype html><html><head>
    <meta charset="utf-8">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src data: 'nonce-${nonce}'; style-src data:; base-uri 'none'; form-action 'none'">
    ${css ? `<link rel="stylesheet" href="${url("text/css", css)}">` : ""}
    <script type="importmap" nonce="${nonce}">${JSON.stringify({ imports })}</script>
    <script type="module" src="${url("text/javascript", bootstrap)}"></script>
    </head><body class="text-(--text)"><main></main></body></html>`;
}
