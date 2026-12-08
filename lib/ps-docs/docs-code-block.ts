/** Clipboard payload that pastes into Google Docs as a native code block. HTML cannot express it:
 *  it only travels in the editor's own slice format (undocumented — reverse-engineered from a copy
 *  of a real block; if Docs changes it, the paste falls back to the HTML). */

export const DOCS_SLICE_TYPE = "application/x-vnd.google-docs-document-slice-clip+wrapped";

const START = "";
const END = "";
/** The only value confirmed against a real block; the user can switch it in Docs. */
const LANGUAGE = "JavaScript";

const textStyle = (font: string, size: number) => ({
  ts_bd: false, ts_fs: size, ts_ff: font, ts_it: false, ts_sc: false, ts_st: false, ts_tw: 400, ts_un: false, ts_va: "nor",
  ts_bgc2: { clr_type: 0, hclr_color: null }, ts_fgc2: { clr_type: 0, hclr_color: "#37474f" },
});

const PARAGRAPH = {
  ps_al: 0, ps_awao: true, ps_sd: null, ps_bbtw: null, ps_bb: null, ps_bl: null, ps_br: null, ps_bt: null, ps_hd: 0, ps_hdid: "",
  ps_ifl: 0, ps_il: 0, ps_ir: 0, ps_klt: false, ps_kwn: false, ps_ltr: true, ps_ls: 1.15, ps_lslm: 1, ps_pbb: false, ps_sm: 0, ps_sa: 0, ps_sb: 0,
};

/** Line breaks as `\n` only, without blank edges or the characters Docs reads as structure. */
export const cleanCode = (code: string) =>
  code
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000b-\u001f-]/g, "")
    .replace(/^\n+|\s+$/g, "");

export function docsCodeSlice(code: string): string {
  const spacers = `${START}${cleanCode(code)}\n${END}`;
  /** One entry per character; a style holds from its index until the next one. */
  const slice = (type: string, at: (i: number) => object | null, trailing?: object) => ({
    stsl_type: type,
    stsl_styles: Array.from({ length: spacers.length }, (_, i) => at(i)),
    ...(trailing && { stsl_trailing: trailing, stsl_trailingType: type }),
  });
  const language = { cos_l: LANGUAGE };
  const resolved = {
    dsl_spacers: spacers,
    dsl_styleslices: [
      slice("code_snippet", (i) => (i === 0 ? language : null), language),
      slice("paragraph", (i) => (spacers[i] === "\n" ? PARAGRAPH : null), PARAGRAPH),
      slice("text", (i) => (i === 1 ? textStyle("Roboto Mono", 9) : i === 0 || i === spacers.length - 1 ? textStyle("Arial", 11) : null)),
    ],
    dsl_metastyleslices: [],
    dsl_suggestedinsertions: { sgsl_sugg: [] },
    dsl_suggesteddeletions: { sgsl_sugg: [] },
    dsl_entitypositionmap: {},
    dsl_entitymap: {},
    dsl_entitytypemap: {},
    dsl_drawingrevisionaccesstokenmap: {},
    dsl_relateddocslices: {},
    dsl_nestedmodelmap: {},
  };
  return JSON.stringify({
    dih: 0,
    data: JSON.stringify({ resolved, autotext_content: {} }),
    edi: "",
    edrk: "",
    dct: "kix",
    ds: false,
    cses: false,
    sm: "other",
    si: "",
  });
}

/** `navigator.clipboard.write` refuses private types, so this goes through the `copy` event. */
export function copyAsDocsCodeBlock(code: string): boolean {
  let copied = false;
  const onCopy = (e: ClipboardEvent) => {
    if (!e.clipboardData) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    e.clipboardData.setData(DOCS_SLICE_TYPE, docsCodeSlice(code));
    e.clipboardData.setData("text/plain", cleanCode(code));
    copied = true;
  };
  document.addEventListener("copy", onCopy, true);
  document.execCommand("copy");
  document.removeEventListener("copy", onCopy, true);
  return copied;
}
