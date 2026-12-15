export interface YamlCommentEdit {
  value: string;
  selectionStart: number;
  selectionEnd: number;
}

export function toggleYamlComment(
  source: string,
  selectionStart: number,
  selectionEnd: number,
): YamlCommentEdit;
