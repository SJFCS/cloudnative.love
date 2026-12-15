import { parse as parseYaml } from "yaml";
import { parseResumeData, parseResumeNextData, ResumeValidationError } from "./resume-model.mjs";

const RESUME_KEY_ID_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const RESUME_ENV_PATTERN = /\$\{([A-Za-z_][A-Za-z0-9_]*)\}/g;

export function parseResumeYaml(source, sourceLabel = "content/certificates.yaml") {
  if (typeof source !== "string") {
    throw new ResumeValidationError(["Resume YAML must be text."], sourceLabel);
  }

  let parsed;
  try {
    parsed = parseYaml(source.charCodeAt(0) === 0xfeff ? source.slice(1) : source);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Invalid YAML.";
    throw new ResumeValidationError([message], sourceLabel);
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new ResumeValidationError(["Root document must be a YAML mapping."], sourceLabel);
  }

  const issues = [];
  const encrypted = parsed.encrypted;
  let keyId;
  if (!encrypted || typeof encrypted !== "object" || Array.isArray(encrypted)) {
    issues.push("encrypted must be a mapping with an id.");
  } else {
    for (const key of Object.keys(encrypted)) {
      if (key !== "id") issues.push(`encrypted.${key} is not a supported field.`);
    }
    if (typeof encrypted.id !== "string" || !RESUME_KEY_ID_PATTERN.test(encrypted.id)) {
      issues.push(
        "encrypted.id must contain 1-63 lowercase ASCII letters, digits, or inner hyphens.",
      );
    } else {
      keyId = encrypted.id;
    }
  }

  const { encrypted: _encrypted, ...dataInput } = parsed;
  if (Object.hasOwn(dataInput, "next")) {
    issues.push("next must be defined in content/resume.yaml, not content/certificates.yaml.");
  }
  if (issues.length > 0) {
    throw new ResumeValidationError(issues, sourceLabel);
  }

  const data = parseResumeData(dataInput, { imageMode: "path" });
  return { encrypted: { id: keyId }, data };
}

export function tryParseResumeYaml(source, sourceLabel = "content/certificates.yaml") {
  try {
    return { ok: true, ...parseResumeYaml(source, sourceLabel) };
  } catch (error) {
    if (error instanceof ResumeValidationError) {
      return {
        ok: false,
        errors: error.issues.map((issue) => `${sourceLabel}: ${issue}`),
      };
    }
    return {
      ok: false,
      errors: [error instanceof Error ? error.message : "Invalid resume YAML."],
    };
  }
}

export function parseResumeNextYaml(source, sourceLabel = "content/resume.yaml", options = {}) {
  if (typeof source !== "string") {
    throw new ResumeValidationError(["Resume YAML must be text."], sourceLabel);
  }

  let parsed;
  try {
    parsed = parseYaml(source.charCodeAt(0) === 0xfeff ? source.slice(1) : source);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Invalid YAML.";
    throw new ResumeValidationError([message], sourceLabel);
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new ResumeValidationError(["Root document must be a YAML mapping."], sourceLabel);
  }

  const env = options.env ?? {};
  const missing = new Set();
  const resolved = resolveEnvVariables(parsed, env, options.strictEnv === true, missing);
  if (options.strictEnv === true && missing.size > 0) {
    throw new ResumeValidationError(
      [`Missing environment variable(s): ${[...missing].join(", ")}.`],
      sourceLabel,
    );
  }

  try {
    return parseResumeNextData(resolved, { imageMode: "path" });
  } catch (error) {
    if (error instanceof ResumeValidationError) {
      throw new ResumeValidationError(error.issues, sourceLabel);
    }
    throw error;
  }
}

export function tryParseResumeNextYaml(source, sourceLabel = "content/resume.yaml", options = {}) {
  try {
    return { ok: true, data: parseResumeNextYaml(source, sourceLabel, options) };
  } catch (error) {
    if (error instanceof ResumeValidationError) {
      return {
        ok: false,
        errors: error.issues.map((issue) => `${sourceLabel}: ${issue}`),
      };
    }
    return {
      ok: false,
      errors: [error instanceof Error ? error.message : "Invalid resume YAML."],
    };
  }
}

export function collectResumeEnvVariableNames(source) {
  if (typeof source !== "string") return [];
  let parsed;
  try {
    parsed = parseYaml(source.charCodeAt(0) === 0xfeff ? source.slice(1) : source);
  } catch {
    const text = source
      .split(/\r?\n/)
      .filter((line) => !/^\s*#/.test(line))
      .join("\n");
    return [...collectFromString(text, new Set())];
  }
  return [...collectFromValue(parsed, new Set())];
}

function resolveEnvVariables(value, env, strictEnv, missing) {
  if (typeof value === "string") {
    return value.replace(RESUME_ENV_PATTERN, (match, name) => {
      if (Object.hasOwn(env, name) && env[name] !== undefined) return String(env[name]);
      if (strictEnv) missing.add(name);
      return match;
    });
  }
  if (Array.isArray(value)) {
    return value.map((item) => resolveEnvVariables(item, env, strictEnv, missing));
  }
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [
        key,
        resolveEnvVariables(item, env, strictEnv, missing),
      ]),
    );
  }
  return value;
}

function collectFromValue(value, names) {
  if (typeof value === "string") return collectFromString(value, names);
  if (Array.isArray(value)) {
    for (const item of value) collectFromValue(item, names);
    return names;
  }
  if (value && typeof value === "object") {
    for (const item of Object.values(value)) collectFromValue(item, names);
  }
  return names;
}

function collectFromString(value, names) {
  for (const match of value.matchAll(/\$\{([A-Za-z_][A-Za-z0-9_]*)\}/g)) names.add(match[1]);
  return names;
}
