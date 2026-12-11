export interface CastChapter {
  time: number;
  command: string;
}

interface CastEvent {
  time: number;
  code: string;
  data: unknown;
}

interface CastHeader {
  version?: number;
}

export function extractCastChapters(cast: string): CastChapter[] {
  const events = parseEvents(cast);
  const inputChapters = extractInputChapters(events);

  return dedupe(inputChapters.length > 0 ? inputChapters : extractOutputChapters(events));
}

function parseEvents(cast: string): CastEvent[] {
  const lines = cast.split(/\r?\n/);
  if (!lines[0]) return [];

  let header: CastHeader;

  try {
    header = JSON.parse(lines[0]) as CastHeader;
  } catch {
    return [];
  }

  const events: CastEvent[] = [];
  let time = 0;

  for (const line of lines.slice(1)) {
    if (!line.trim()) continue;

    try {
      const event = JSON.parse(line);
      if (
        Array.isArray(event) &&
        typeof event[0] === "number" &&
        typeof event[1] === "string" &&
        event.length >= 3
      ) {
        time = header.version === 3 ? time + event[0] : event[0];
        events.push({ time, code: event[1], data: event[2] });
      }
    } catch {}
  }

  return events;
}

function extractInputChapters(events: CastEvent[]): CastChapter[] {
  const chapters: CastChapter[] = [];
  let buffer = "";

  for (const event of events) {
    if (event.code !== "i" || typeof event.data !== "string") continue;

    for (const character of stripAnsi(event.data)) {
      if (character === "\r" || character === "\n") {
        addChapter(chapters, event.time, buffer);
        buffer = "";
        continue;
      }

      if (character === "\b" || character === "\x7f") {
        buffer = buffer.slice(0, -1);
        continue;
      }

      if (character === "\x03") {
        buffer = "";
        continue;
      }

      if (character >= " ") buffer += character;
    }
  }

  return chapters;
}

function extractOutputChapters(events: CastEvent[]): CastChapter[] {
  const chapters: CastChapter[] = [];
  let line = "";
  let lineTime = 0;

  for (const event of events) {
    if (event.code !== "o" || typeof event.data !== "string") continue;

    const text = stripAnsi(event.data).replace(/\r+\n/g, "\n");

    for (const character of text) {
      if (character === "\n") {
        addPromptChapter(chapters, lineTime, line);
        line = "";
        lineTime = event.time;
        continue;
      }

      if (character === "\r") {
        line = "";
        lineTime = event.time;
        continue;
      }

      if (character === "\b" || character === "\x7f") continue;
      if (character < " ") continue;

      if (!line) lineTime = event.time;
      line += character;

      if (line.length > 2000) {
        line = "";
        lineTime = event.time;
      }
    }
  }

  addPromptChapter(chapters, lineTime, line);
  return chapters;
}

function addPromptChapter(chapters: CastChapter[], time: number, value: string) {
  const command = readPromptCommand(value);
  if (command) addChapter(chapters, time, command);
}

function readPromptCommand(value: string) {
  const line = value.trim();

  const glyphMatch = /^(?:.*?)([❯➜›»])\s+(.+)$/.exec(line);
  if (glyphMatch) return glyphMatch[2];

  const shellMatch = /^(?:[\w.-]+@[\w.-]+:[^$#%>]*\s*)?([$#%>])\s+(.+)$/.exec(line);
  return shellMatch?.[2];
}

function addChapter(chapters: CastChapter[], time: number, value: string) {
  const command = value.trim();
  if (!command || command.length > 300 || /\s{3,}/.test(command)) return;

  chapters.push({ time, command });
}

function dedupe(chapters: CastChapter[]) {
  const result: CastChapter[] = [];

  for (const chapter of chapters) {
    const previous = result.at(-1);
    if (previous && previous.command === chapter.command && chapter.time - previous.time < 1.5) {
      continue;
    }

    result.push(chapter);
  }

  return result;
}

function stripAnsi(value: string) {
  let result = "";

  for (let index = 0; index < value.length; index++) {
    if (value.charCodeAt(index) !== 27) {
      result += value[index];
      continue;
    }

    const next = value[index + 1];

    if (next === "[") {
      index += 2;
      while (index < value.length) {
        const code = value.charCodeAt(index);
        if (code >= 0x40 && code <= 0x7e) break;
        index++;
      }
      continue;
    }

    if (next === "]") {
      index += 2;
      while (index < value.length) {
        const code = value.charCodeAt(index);
        if (code === 7) break;
        if (code === 27 && value[index + 1] === "\\") {
          index++;
          break;
        }
        index++;
      }
      continue;
    }

    index++;
  }

  return result;
}
