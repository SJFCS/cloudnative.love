export interface CastChapter {
  time: number;
  command: string;
}

interface CastEvent {
  time: number;
  code: string;
  data: unknown;
}

export function extractCastChapters(cast: string): CastChapter[] {
  const events = parseEvents(cast);
  const inputChapters = extractInputChapters(events);

  return dedupe(inputChapters.length > 0 ? inputChapters : extractOutputChapters(events));
}

function parseEvents(cast: string): CastEvent[] {
  const lines = cast.split(/\r?\n/);
  if (!lines[0]) return [];

  try {
    JSON.parse(lines[0]);
  } catch {
    return [];
  }

  const events: CastEvent[] = [];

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
        events.push({ time: event[0], code: event[1], data: event[2] });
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

  for (const event of events) {
    if (event.code !== "o" || typeof event.data !== "string") continue;

    for (const segment of stripAnsi(event.data).split(/[\r\n]+/)) {
      const match = /^(.*?)([❯➜›»$#%>])\s+(.+)$/.exec(segment.trim());
      if (!match) continue;

      const [, prefix, prompt, command] = match;
      if (prompt === "%" && /^\d+$/.test(prefix.trim())) continue;

      addChapter(chapters, event.time, command);
    }
  }

  return chapters;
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
