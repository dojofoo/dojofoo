// Vite hosts pass the compiled browser modules into the sandbox without executing them.
export { default as components } from "./dist/components.js?raw";
export { default as hooks } from "./dist/hooks.js?raw";
