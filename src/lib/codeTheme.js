// Code in the colours of the house: paper white, and what matters in lamp light.
const [INK, LINE, QUIET, LAMP, WARM] = ["#f4efe6", "#d5cfc6", "#a39e96", "#ffc98a", "#e9b08c"];

export default {
  name: "ink",
  type: "dark",
  colors: { "editor.background": "#201f1e", "editor.foreground": LINE },
  settings: [
    { settings: { foreground: LINE, background: "#201f1e" } },
    { scope: ["comment", "punctuation.definition.comment"], settings: { foreground: QUIET, fontStyle: "italic" } },
    { scope: ["string", "string.template", "constant.other.symbol"], settings: { foreground: WARM } },
    { scope: ["constant.numeric", "constant.language", "constant.character"], settings: { foreground: LAMP } },
    { scope: ["keyword", "storage", "storage.type", "storage.modifier", "keyword.control"], settings: { foreground: INK, fontStyle: "bold" } },
    { scope: ["keyword.operator", "punctuation", "meta.brace"], settings: { foreground: LINE } },
    { scope: ["entity.name.function", "support.function", "entity.name.tag", "meta.function-call entity.name.function"], settings: { foreground: LAMP } },
    { scope: ["entity.other.attribute-name", "variable.other.property", "support.type.property-name", "meta.object-literal.key"], settings: { foreground: INK } },
  ],
};
