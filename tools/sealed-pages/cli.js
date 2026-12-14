#!/usr/bin/env node

import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { prepareSealedContent } from "./content.js";
import { buildSealedPages, createOrUpdateKey, createShareUrl, loadKeyring } from "./node.js";
import { printContentShareLinks, runSiteDev } from "./site.js";

const [command, ...rawArguments] = process.argv.slice(2);
const argumentsList = rawArguments[0] === "--" ? rawArguments.slice(1) : rawArguments;

try {
  if (command === "dev") {
    await runSiteDev(argumentsList);
  } else if (command === "prepare") {
    const options = parseArguments(argumentsList);
    const result = await prepareSealedContent({
      keyringPath: options.values.get("keyring") || process.env.SEALED_PAGES_KEYRING,
      autoGenerateKeys: options.flags.has("dev") || options.flags.has("auto-key"),
    });
    console.log(
      result.pages.length > 0
        ? `Prepared ${result.pages.length} encrypted content page(s) at ${result.stagedRoot}.`
        : "Prepared content staging with no encrypted pages.",
    );
  } else if (command === "keygen") {
    const options = parseArguments(argumentsList);
    const pageId = requiredOption(options, "page");
    const keyringPath =
      options.values.get("keyring") || process.env.SEALED_PAGES_KEYRING || ".sealed/keys.json";
    const result = await createOrUpdateKey(keyringPath, pageId, {
      replace: options.flags.has("replace"),
    });
    console.log(
      result.created
        ? `Created a key for "${pageId}". The keyring is stored at ${result.keyringPath}.`
        : `A key already exists for "${pageId}"; use --replace only when every existing link should stop working.`,
    );
  } else if (command === "link") {
    const options = parseArguments(argumentsList);
    const pageId = requiredOption(options, "page");
    const readerBaseUrl = options.values.get("reader");
    if (readerBaseUrl) {
      const keyringPath =
        options.values.get("keyring") || process.env.SEALED_PAGES_KEYRING || ".sealed/keys.json";
      const keys = await loadKeyring(keyringPath);
      const key = keys.get(pageId);
      if (!key) throw new Error(`No key exists for "${pageId}".`);
      console.log(createShareUrl(readerBaseUrl, pageId, key));
    } else {
      await printContentShareLinks({
        projectRoot: process.cwd(),
        keyId: pageId,
        siteUrl: options.values.get("url"),
        route: options.values.get("path"),
        keyringPath: options.values.get("keyring"),
      });
    }
  } else if (command === "build") {
    const options = parseArguments(argumentsList);
    const configPath = resolve(options.values.get("config") || "sealed-pages.config.mjs");
    const imported = await import(pathToFileURL(configPath).href);
    const config =
      typeof imported.default === "function" ? await imported.default() : imported.default;
    if (!config || typeof config !== "object") {
      throw new Error("The sealed-pages config must export an object or a function returning one.");
    }
    const keyringPath =
      options.values.get("keyring") || process.env.SEALED_PAGES_KEYRING || config.keyringPath;
    const result = await buildSealedPages({
      ...config,
      ...(options.values.get("out") ? { outDir: options.values.get("out") } : {}),
      keyringPath,
    });
    console.log(`Built ${result.pages.length} sealed page(s) in ${result.outDir}.`);
  } else {
    printUsage();
    if (command !== "help" && command !== "--help" && command !== "-h") process.exitCode = 1;
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : "Sealed pages command failed.");
  process.exitCode = 1;
}

function parseArguments(argumentsList) {
  const values = new Map();
  const flags = new Set();
  for (let index = 0; index < argumentsList.length; index += 1) {
    const argument = argumentsList[index];
    if (argument === "--replace" || argument === "--dev" || argument === "--auto-key") {
      flags.add(argument.slice(2));
      continue;
    }
    if (!argument.startsWith("--")) throw new Error(`Unexpected argument: ${argument}`);
    const name = argument.slice(2);
    const value = argumentsList[index + 1];
    if (!value || value.startsWith("--")) throw new Error(`Missing value for --${name}.`);
    values.set(name, value);
    index += 1;
  }
  return { values, flags };
}

function requiredOption(options, name) {
  const value = options.values.get(name);
  if (!value) throw new Error(`Missing required option --${name}.`);
  return value;
}

function printUsage() {
  console.log(`Sealed pages

  prepare [--dev|--auto-key] [--keyring <file>]
  dev [Next.js dev arguments]
  keygen --page <id> [--keyring <file>] [--replace]
  link --page <id> [--url <site-url>] [--path <route>] [--keyring <file>]
  link --page <id> --reader <url> --keyring <file>
  build [--config sealed-pages.config.mjs] [--keyring <file>] [--out <directory>]

Content declarations live in content/docs and content/blog frontmatter:

  encrypted:
    id: private-runbook

The keyring stays outside version control. "dev" creates missing local keys in
.sealed/keys.json; production builds fail if a required key is missing.`);
}
