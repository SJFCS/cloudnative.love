export interface YamlIndentEdit {
  value: string;
  selectionStart: number;
  selectionEnd: number;
}

export function indentYamlSelection(
  source: string,
  selectionStart: number,
  selectionEnd: number,
  outdent?: boolean,
): YamlIndentEdit;
