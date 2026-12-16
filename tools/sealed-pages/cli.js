#!/usr/bin/env node

import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { prepareSealedContent } from "./content.js";
import { buildSealedPages, createOrUpdateKey, createShareUrl, loadKeyring } from "./node.js";
import { generateResumePdfs, resumePdfSkipMessage } from "./pdf.js";
import { analyzePdfFile, analyzePublishedResumePdfs, formatPdfStatistics } from "./pdf-stats.js";
import { listSealedAddresses, printContentShareLinks, runSiteDev } from "./site.js";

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
  } else if (command === "list") {
    const options = parseArguments(argumentsList);
    await listSealedAddresses({
      projectRoot: process.cwd(),
      dev: options.flags.has("dev"),
      current: options.flags.has("current"),
      includeKeys: !options.flags.has("no-key"),
      includeCiphertext: options.flags.has("ciphertext"),
      outDir: options.values.get("out"),
      siteUrl: options.values.get("url"),
      keyringPath: options.values.get("keyring"),
      color: options.flags.has("no-color") ? false : options.flags.has("color") ? true : undefined,
    });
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
  } else if (command === "pdf") {
    const options = parseArguments(argumentsList);
    const result = await generateResumePdfs({
      projectRoot: process.cwd(),
      keyringPath: options.values.get("keyring") || process.env.SEALED_PAGES_KEYRING,
      outDir: options.values.get("out"),
      origin: options.values.get("origin"),
      chromePath: options.values.get("chrome"),
    });
    console.log(
      result.artifact
        ? `Generated ${result.artifact.documents.length} encrypted resume PDF(s).`
        : resumePdfSkipMessage(result.skippedReason),
    );
  } else if (command === "pdf-stats") {
    const options = parsePdfStatsArguments(argumentsList);
    const projectRoot = process.cwd();
    const documents =
      options.paths.length > 0
        ? await Promise.all(
            options.paths.map((path) =>
              analyzePdfFile(path, {
                projectRoot,
                source: path,
              }),
            ),
          )
        : await analyzePublishedResumePdfs({
            projectRoot,
            keyringPath: options.keyringPath,
          });
    if (options.json) {
      console.log(JSON.stringify({ version: 1, documents }, null, 2));
    } else {
      console.log(formatPdfStatistics(documents, { color: options.color }));
    }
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
  const supportedFlags = new Set([
    "--replace",
    "--dev",
    "--auto-key",
    "--current",
    "--ciphertext",
    "--no-key",
    "--color",
    "--no-color",
  ]);
  for (let index = 0; index < argumentsList.length; index += 1) {
    const argument = argumentsList[index];
    if (supportedFlags.has(argument)) {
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

function parsePdfStatsArguments(argumentsList) {
  const options = { color: undefined, json: false, keyringPath: undefined, paths: [] };
  for (let index = 0; index < argumentsList.length; index += 1) {
    const argument = argumentsList[index];
    if (argument === "--json") {
      options.json = true;
      continue;
    }
    if (argument === "--color") {
      options.color = true;
      continue;
    }
    if (argument === "--no-color") {
      options.color = false;
      continue;
    }
    if (argument === "--keyring") {
      const value = argumentsList[index + 1];
      if (!value || value.startsWith("--")) throw new Error("Missing value for --keyring.");
      options.keyringPath = value;
      index += 1;
      continue;
    }
    if (argument.startsWith("--")) throw new Error(`Unexpected option: ${argument}`);
    options.paths.push(argument);
  }
  return options;
}

function printUsage() {
  console.log(`Sealed pages

  prepare [--dev|--auto-key] [--keyring <file>]
  dev [Next.js dev arguments]
  keygen --page <id> [--keyring <file>] [--replace]
  link --page <id> [--url <site-url>] [--path <route>] [--keyring <file>]
  link --page <id> --reader <url> --keyring <file>
  list [--dev] [--current] [--ciphertext] [--no-key] [--color|--no-color] [--out <directory>] [--url <site-url>] [--keyring <file>]
  build [--config sealed-pages.config.mjs] [--keyring <file>] [--out <directory>]
  pdf [--out <directory>] [--keyring <file>] [--origin <url>] [--chrome <path>]
  pdf-stats [--json] [--color|--no-color] [--keyring <file>] [pdf-file ...]

Use "pnpm sealed:list" to print keyed share URLs. Pass --ciphertext to also
include .bin ciphertext and PDF addresses. It prepares with the current
environment by default; --current reads the existing static export without
preparing, and --no-key omits share URLs. "pnpm dev:sealed-list" enables --dev,
which auto-generates missing keys, allows unresolved ${VAR} placeholders, and
defaults to localhost URLs. Output from "list" and "pdf-stats" is colored on a
TTY; set NO_COLOR=1 to disable colors or FORCE_COLOR=1 to force them. Use
--color or --no-color to override per command.

pdf-stats with no files decrypts the published resume PDFs in memory and prints
font, Type 3, image, and object-size statistics. Type 3 findings are reported
without failing the command.

Content declarations live in content/docs and content/blog frontmatter:

  encrypted:
    id: private-runbook

The keyring stays outside version control. "dev" creates missing local keys in
.sealed/keys.json; production builds fail if a required key is missing.`);
}
