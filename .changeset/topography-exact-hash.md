---
"@dojofoo/uix": patch
"@dojofoo/web": patch
---

Draw the topography shader (the landing page footer and topography course cards) without broken lines on phones with Mali GPUs. Its noise hash now uses only whole numbers float32 holds exactly, so every GPU gives a grid corner the same value from both sides. The map keeps its look but its shapes change.
