import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { buildResumeBentoLayout } from "../../lib/resume-bento.mjs";
import { toggleYamlComment } from "../../lib/resume-comment.mjs";
import { parseResumeFontCache, stringifyResumeFontCache } from "../../lib/resume-font-cache.mjs";
import {
  buildResumeFontInspection,
  filterResumeFontOptionsByPdfSafety,
  parseResumeFontInspection,
  parseSfntSignature,
} from "../../lib/resume-font-inspection.mjs";
import { parseIconifySvg, resolveResumeIconifyAssets } from "../../lib/resume-iconify.mjs";
import { indentYamlSelection } from "../../lib/resume-indent.mjs";
import { buildResumeMetadataItems } from "../../lib/resume-mapping.mjs";
import {
  collectResumeIconReferences,
  parseResumePayloadWithIcons,
} from "../../lib/resume-model.mjs";
import {
  collectResumeEnvVariableNames,
  tryParseResumeNextYaml,
  tryParseResumeYaml,
} from "../../lib/resume-source.mjs";
import {
  buildResumeFontStack,
  buildResumeStyleVariables,
  classifyResumeFontCategory,
  classifyResumeFontScript,
  collectResumeFontOptions,
  createDefaultResumeStyle,
  createResumeFontOption,
  getResumeFontFallback,
  isResumeStyleValueAtDefault,
  isValidResumeFontFamily,
  normalizeResumeStyle,
  parseResumeFontFamily,
  quantizeResumeStyleValue,
  quoteCssFontFamily,
  RESUME_FONT_PRESETS,
  RESUME_STYLE_LIMITS,
  resumeStylesEqual,
  resumeStyleValuesEqual,
  snapResumeStyleValue,
  updateResumeStyleYaml,
} from "../../lib/resume-style.mjs";
import {
  prepareSealedContent,
  RESUME_ARTIFACT_FILE,
  RESUME_CERTIFICATES_SOURCE_FILE,
  RESUME_ROUTE,
  RESUME_SOURCE_FILE,
  SEALED_MANIFEST_FILE,
  STAGED_CONTENT_DIR,
} from "./content.js";
import {
  createKey,
  decodeBase64Url,
  decodeKey,
  decryptPageBytes,
  encodeBase64Url,
  encryptPageBytes,
  parseEnvelope,
} from "./format.js";
import { convertMarkdownDocument } from "./markdown.js";
import {
  buildSealedPages,
  createOrUpdateKey,
  loadKeyring,
  validateSelfContainedHtml,
} from "./node.js";
import {
  generateResumePdfs,
  publishResumePdfArtifacts,
  RESUME_PDF_METADATA_FILE,
  RESUME_PDF_OUT_DIRECTORY,
  RESUME_PDF_OUT_METADATA_FILE,
  RESUME_PDF_PUBLIC_DIRECTORY,
  RESUME_PDF_PUBLIC_METADATA_FILE,
  sealResumePdfBuffers,
} from "./pdf.js";
import { analyzePdfBytes, analyzePublishedResumePdfs, formatPdfStatistics } from "./pdf-stats.js";
import { listSealedAddresses, printContentShareLinks, watchContentTree } from "./site.js";

const PAGE_ID = "private-runbook";
const PLAINTEXT = new TextEncoder().encode("<!doctype html><h1>private</h1>");

test("base64url is canonical and key lengths are strict", () => {
  const bytes = Uint8Array.from([0, 1, 2, 251, 252, 253, 254, 255]);
  const encoded = encodeBase64Url(bytes);
  assert.deepEqual(decodeBase64Url(encoded), bytes);
  assert.throws(() => decodeBase64Url("A"));
  assert.throws(() => decodeBase64Url("AB"));
  assert.throws(() => decodeBase64Url("not+base64url"));
  assert.throws(() => decodeKey("AAAA"));
  assert.equal(decodeKey(createKey()).byteLength, 32);
});

test("AES-256-GCM binds the ciphertext to format, page, revision, and bytes", async () => {
  const key = createKey();
  const envelope = await encryptPageBytes(PLAINTEXT, key, { pageId: PAGE_ID });
  const parsed = parseEnvelope(envelope, { pageId: PAGE_ID });
  const decrypted = await decryptPageBytes(envelope, key, {
    pageId: PAGE_ID,
    buildId: parsed.header.buildId,
  });
  assert.deepEqual(decrypted, PLAINTEXT);

  const wrongKey = createKey();
  await assert.rejects(() => decryptPageBytes(envelope, wrongKey, { pageId: PAGE_ID }));
  await assert.rejects(() => decryptPageBytes(envelope, key, { pageId: "another-page" }));
  await assert.rejects(() =>
    decryptPageBytes(envelope, key, { pageId: PAGE_ID, buildId: createKey() }),
  );

  const alteredCiphertext = envelope.slice();
  alteredCiphertext[alteredCiphertext.length - 1] ^= 1;
  await assert.rejects(() => decryptPageBytes(alteredCiphertext, key, { pageId: PAGE_ID }));

  const alteredHeader = envelope.slice();
  const headerPosition = findBytes(
    alteredHeader,
    new TextEncoder().encode(`"pageId":"${PAGE_ID}"`),
  );
  assert.notEqual(headerPosition, -1);
  alteredHeader[headerPosition + 11] ^= 1;
  await assert.rejects(() => decryptPageBytes(alteredHeader, key, { pageId: PAGE_ID }));
});

test("resume PDF variants are encrypted separately and published without plaintext", async (context) => {
  const directory = await mkdtemp(join(tmpdir(), "sealed-resume-pdf-"));
  context.after(() => rm(directory, { recursive: true, force: true }));
  const key = createKey();
  const canary = "PRIVATE-RESUME-PDF-CANARY-91D2";
  const resumeArtifact = {
    artifactId: "resume-80aa116a55e2b186",
    buildId: "resume-build-id",
    keyId: "resume",
  };
  const pdfs = {
    original: Buffer.from(`%PDF-1.4\n${canary}\noriginal layout\n%%EOF\n`),
    card: Buffer.from(`%PDF-1.4\n${canary}\ncard layout\n%%EOF\n`),
    a4: Buffer.from(`%PDF-1.4\n${canary}\na4 layout\n%%EOF\n`),
  };

  const sealed = await sealResumePdfBuffers({ pdfs, key, resumeArtifact });
  assert.equal(sealed.artifact.version, 1);
  assert.equal(sealed.artifact.resumeArtifactId, resumeArtifact.artifactId);
  assert.equal(sealed.artifact.resumeBuildId, resumeArtifact.buildId);
  assert.deepEqual(
    sealed.artifact.documents.map((document) => document.kind),
    ["original", "card", "a4"],
  );
  assert.equal(new Set(sealed.artifact.documents.map((document) => document.artifactId)).size, 3);
  assert.equal(sealed.metadataText.includes(canary), false);
  for (const [relativePath, envelope] of sealed.files) {
    assert.equal(Buffer.from(envelope).toString("utf8").includes(canary), false);
    assert.ok(relativePath.startsWith("v1/resume-pdf-"));
  }
  for (const document of sealed.artifact.documents) {
    const relativePath = document.ciphertextUrl.replace("/sealed-resume-pdf/", "");
    const decrypted = await decryptPageBytes(sealed.files.get(relativePath), key, {
      pageId: document.artifactId,
      buildId: document.buildId,
    });
    assert.deepEqual(Buffer.from(decrypted), pdfs[document.kind]);
  }

  const outDir = join(directory, "out");
  await writeProjectFile(directory, `${RESUME_PDF_PUBLIC_DIRECTORY}/v1/stale.bin`, "stale public");
  await writeProjectFile(directory, `out/${RESUME_PDF_OUT_DIRECTORY}/v1/stale.bin`, "stale out");
  await publishResumePdfArtifacts({
    projectRoot: directory,
    outDir,
    artifact: sealed.artifact,
    files: sealed.files,
    metadataText: sealed.metadataText,
  });

  for (const metadataPath of [
    RESUME_PDF_METADATA_FILE,
    RESUME_PDF_PUBLIC_METADATA_FILE,
    `out/${RESUME_PDF_OUT_METADATA_FILE}`,
  ]) {
    assert.equal(await readFile(join(directory, metadataPath), "utf8"), sealed.metadataText);
  }
  assert.equal(existsSync(join(directory, RESUME_PDF_PUBLIC_DIRECTORY, "v1", "stale.bin")), false);
  assert.equal(existsSync(join(outDir, RESUME_PDF_OUT_DIRECTORY, "v1", "stale.bin")), false);
  const published = await collectFiles(join(directory, RESUME_PDF_PUBLIC_DIRECTORY));
  assert.equal(published.length, 3);
  assert.equal((await collectFiles(join(outDir, RESUME_PDF_OUT_DIRECTORY))).length, 3);

  await assert.rejects(
    () =>
      sealResumePdfBuffers({
        pdfs: { ...pdfs, original: Buffer.from("not a pdf") },
        key,
        resumeArtifact,
      }),
    /not a valid PDF/,
  );
  await assert.rejects(
    () =>
      sealResumePdfBuffers({
        pdfs: { original: pdfs.original, a4: pdfs.a4 },
        key,
        resumeArtifact,
      }),
    /Missing resume PDF buffer for card/,
  );
});

test("the self-contained page validator allows offline content and links", () => {
  const html = `<!doctype html>
<html><head>
  <style>.logo { background-image: url(data:image/png;base64,AA==); }</style>
</head><body>
  <img src="data:image/png;base64,AA==" alt="">
  <svg><use href="#symbol"></use></svg>
  <a href="https://example.com/docs">external</a>
  <script>document.body.dataset.ready = "yes";</script>
</body></html>`;
  assert.deepEqual(validateSelfContainedHtml(html), []);
});

test("the validator rejects remote dependencies and embedded documents", () => {
  const cases = [
    ['<script src="/app.js"></script>', "inline script"],
    ['<img src="https://example.com/image.png">', "data URL"],
    ['<link rel="stylesheet" href="/site.css">', "Resource <link>"],
    ["<style>@import '/site.css';</style>", "CSS @import"],
    ["<div style=\"background:url('/image.png')\"></div>", "CSS url()"],
    ['<iframe src="https://example.com"></iframe>', "<iframe>"],
    ['<img src="data:image/png;base64,AA==" srcset="data:image/png;base64,AA== 1x">', "srcset"],
    ['<meta http-equiv="refresh" content="0; url=https://example.com">', "Meta refresh"],
    [
      '<meta http-equiv="Content-Security-Policy" content="default-src \'self\'">',
      "Remove the page CSP",
    ],
    ['<a href="javascript:alert(1)">bad</a>', "Script, data"],
  ];

  for (const [html, expected] of cases) {
    assert.ok(
      validateSelfContainedHtml(html).some((issue) => issue.includes(expected)),
      `Expected ${expected} for ${html}`,
    );
  }
});

test("a sealed build publishes no plaintext, key, or unencrypted resource", async (context) => {
  const directory = await mkdtemp(join(tmpdir(), "sealed-pages-"));
  context.after(() => rm(directory, { recursive: true, force: true }));
  const keyringPath = join(directory, "keys.json");
  const inputPath = join(directory, "compiled.html");
  const outputPath = join(directory, "public", "sealed");
  const canary = "PLAINTEXT-CANARY-5E1A10";
  const assetMarker = Buffer.from("UNENCRYPTED-ASSET-CANARY").toString("base64");
  const html = `<!doctype html>
<html><head><meta charset="utf-8"><style>body{color:#123456}</style></head>
<body><h1>${canary}</h1><img alt="" src="data:image/png;base64,${assetMarker}">
<script>document.currentScript.dataset.ran = "yes"</script></body></html>`;
  await writeFile(inputPath, html);
  await createOrUpdateKey(keyringPath, PAGE_ID);

  const result = await buildSealedPages({
    outDir: outputPath,
    keyringPath,
    basePath: "/sealed",
    pages: [
      {
        id: PAGE_ID,
        html: inputPath,
        metadata: {
          title: "Public title",
          description: "Public summary",
          lang: "zh",
          backUrl: "/docs",
        },
      },
    ],
  });

  assert.equal(result.pages.length, 1);
  assert.equal(result.catalog.pages[0].title, "Public title");
  const keys = await loadKeyring(keyringPath);
  const key = keys.get(PAGE_ID);
  const publishedText = [];
  const files = await collectFiles(outputPath);
  for (const file of files) {
    const bytes = await readFile(file);
    publishedText.push(bytes.toString("utf8"));
  }
  const searchable = publishedText.join("\n");
  assert.equal(searchable.includes(canary), false);
  assert.equal(searchable.includes(assetMarker), false);
  assert.equal(searchable.includes(key), false);
  assert.equal(searchable.includes("Public title"), true);

  const envelopes = files.filter((file) => file.endsWith(".bin"));
  assert.equal(envelopes.length, 1);
  const envelope = new Uint8Array(await readFile(envelopes[0]));
  const decrypted = await decryptPageBytes(envelope, key, { pageId: PAGE_ID });
  assert.equal(new TextDecoder().decode(decrypted), html);
});

test("revisions keep links valid, rotation invalidates old keys, and missing keys fail", async (context) => {
  const directory = await mkdtemp(join(tmpdir(), "sealed-pages-revisions-"));
  context.after(() => rm(directory, { recursive: true, force: true }));
  const keyringPath = join(directory, "keys.json");
  const outputPath = join(directory, "sealed");
  const firstPath = join(directory, "first.html");
  const secondPath = join(directory, "second.html");
  await writeFile(firstPath, "<!doctype html><p>first</p>");
  await writeFile(secondPath, "<!doctype html><p>second</p>");
  await createOrUpdateKey(keyringPath, PAGE_ID);
  const originalKey = (await loadKeyring(keyringPath)).get(PAGE_ID);

  const options = {
    outDir: outputPath,
    keyringPath,
    pages: [
      {
        id: PAGE_ID,
        html: firstPath,
        metadata: { title: "Versioned page" },
      },
    ],
  };
  const first = await buildSealedPages(options);
  const firstReader = first.pages[0].readerUrl;
  const firstEnvelopeUrl = first.pages[0].envelopeUrl;

  options.pages[0].html = secondPath;
  const second = await buildSealedPages(options);
  assert.equal(second.pages[0].readerUrl, firstReader);
  assert.notEqual(second.pages[0].envelopeUrl, firstEnvelopeUrl);
  assert.notEqual(second.pages[0].buildId, first.pages[0].buildId);
  assert.equal((await collectFiles(outputPath)).filter((file) => file.endsWith(".bin")).length, 1);

  const secondEnvelopeFile = second.pages[0].envelopeUrl.slice(
    second.pages[0].envelopeUrl.lastIndexOf("/") + 1,
  );
  const secondEnvelope = new Uint8Array(
    await readFile(join(outputPath, PAGE_ID, secondEnvelopeFile)),
  );
  assert.equal(
    new TextDecoder().decode(
      await decryptPageBytes(secondEnvelope, originalKey, { pageId: PAGE_ID }),
    ),
    "<!doctype html><p>second</p>",
  );

  await createOrUpdateKey(keyringPath, PAGE_ID, { replace: true });
  const rotatedKey = (await loadKeyring(keyringPath)).get(PAGE_ID);
  assert.notEqual(rotatedKey, originalKey);
  const rotatedBuild = await buildSealedPages(options);
  const rotatedEnvelopeFile = rotatedBuild.pages[0].envelopeUrl.slice(
    rotatedBuild.pages[0].envelopeUrl.lastIndexOf("/") + 1,
  );
  const rotatedEnvelope = new Uint8Array(
    await readFile(join(outputPath, PAGE_ID, rotatedEnvelopeFile)),
  );
  await assert.rejects(() => decryptPageBytes(rotatedEnvelope, originalKey, { pageId: PAGE_ID }));
  assert.equal(
    new TextDecoder().decode(
      await decryptPageBytes(rotatedEnvelope, rotatedKey, { pageId: PAGE_ID }),
    ),
    "<!doctype html><p>second</p>",
  );

  await assert.rejects(
    () =>
      buildSealedPages({
        outDir: outputPath,
        keyringPath: join(directory, "missing-keys.json"),
        pages: [{ id: PAGE_ID, html: secondPath, metadata: { title: "No key" } }],
      }),
    /ENOENT|key/i,
  );
});

test("builds refuse invalid content and directories they do not own", async (context) => {
  const directory = await mkdtemp(join(tmpdir(), "sealed-pages-safety-"));
  context.after(() => rm(directory, { recursive: true, force: true }));
  const keyringPath = join(directory, "keys.json");
  const htmlPath = join(directory, "remote.html");
  const outputPath = join(directory, "owned-by-someone-else");
  await writeFile(htmlPath, '<!doctype html><script src="/app.js"></script>');
  await mkdir(outputPath);
  await writeFile(join(outputPath, "keep.txt"), "not generated");
  await createOrUpdateKey(keyringPath, PAGE_ID);

  await assert.rejects(
    () =>
      buildSealedPages({
        outDir: outputPath,
        keyringPath,
        pages: [{ id: PAGE_ID, html: htmlPath, metadata: { title: "Invalid" } }],
      }),
    /not self-contained/,
  );

  await writeFile(htmlPath, "<!doctype html><p>valid</p>");
  await assert.rejects(
    () =>
      buildSealedPages({
        outDir: outputPath,
        keyringPath,
        pages: [{ id: PAGE_ID, html: htmlPath, metadata: { title: "Invalid output" } }],
      }),
    /not produced by sealed-pages/,
  );
  assert.equal(await readFile(join(outputPath, "keep.txt"), "utf8"), "not generated");
});

test("content preparation encrypts docs and blog pages without publishing plaintext", async (context) => {
  const projectRoot = await mkdtemp(join(tmpdir(), "sealed-content-"));
  context.after(() => rm(projectRoot, { recursive: true, force: true }));
  const keyringRelative = ".sealed/keys.json";
  const keyringPath = join(projectRoot, keyringRelative);
  const secretCanary = "SECRET-DOC-CANARY-2C8D";
  const blogCanary = "SECRET-BLOG-CANARY-9F3A";
  const publicCanary = "PUBLIC-DOC-CANARY-71E4";
  const image = Buffer.from(TINY_PNG_BASE64, "base64");
  const plainDoc = `---
title: Plain guide
description: Public guide
---

# Plain guide

${publicCanary}

[Secret](./guide/secret.mdx)
`;
  const plainEnDoc = `---
title: Plain guide
description: Public guide
---

# Plain guide EN

English public body.
`;
  const secretFrontmatter = `---
title: "Secret: quoted"
description: Public summary for the encrypted guide
encrypted:
  id: private-doc
---`;
  const secretDoc = `${secretFrontmatter}

# ${secretCanary}

:::info[Encrypted notice]
This body has **bold**, a [plain guide](../plain.mdx), and an image.
:::

:::tab[pnpm]{group=install default}
\`\`\`sh
pnpm private
\`\`\`
:::

:::tab[npm]{group=install}
\`\`\`sh
npm run private
\`\`\`
:::

:::details[Can I open this?]{id=qa defaultOpen}
Yes, after unlocking.
:::

:::details[Is it static?]{id=qa}
Yes.
:::

| Key  | Value        |
| ---- | ------------ |
| mode | aes-256-gcm  |

![pixel](/pixel.png)
`;
  const blogFrontmatter = `---
title: Private blog note
description: Public summary for the encrypted post
date: 2026-12-14
tags:
  - Private
encrypted:
  id: private-blog
---`;
  const blogDoc = `${blogFrontmatter}

# ${blogCanary}

Read the [English guide](../docs/plain.en.mdx) or [secret guide](../docs/guide/secret.mdx).
`;

  await writeProjectFile(projectRoot, "content/docs/meta.json", '{"pages":["plain","guide"]}\n');
  await writeProjectFile(projectRoot, "content/docs/plain.mdx", plainDoc);
  await writeProjectFile(projectRoot, "content/docs/plain.en.mdx", plainEnDoc);
  await writeProjectFile(projectRoot, "content/docs/guide/meta.json", '{"pages":["secret"]}\n');
  await writeProjectFile(projectRoot, "content/docs/guide/secret.mdx", secretDoc);
  await writeProjectFile(projectRoot, "content/blog/private.en.md", blogDoc);
  await writeProjectFile(projectRoot, "public/pixel.png", image);

  const result = await prepareSealedContent({
    projectRoot,
    keyringPath: keyringRelative,
    autoGenerateKeys: true,
  });
  assert.equal(result.pages.length, 2);

  const pagesByRoute = new Map(result.pages.map((page) => [page.route, page]));
  const docPage = pagesByRoute.get("/docs/guide/secret/");
  const blogPage = pagesByRoute.get("/en/blog/private/");
  assert.ok(docPage);
  assert.ok(blogPage);
  assert.equal(docPage.source, "content/docs/guide/secret.mdx");
  assert.equal(blogPage.source, "content/blog/private.en.md");

  const stagedDoc = await readFile(
    join(projectRoot, STAGED_CONTENT_DIR, "docs/guide/secret.mdx"),
    "utf8",
  );
  assert.ok(stagedDoc.startsWith(secretFrontmatter));
  assert.equal(stagedDoc.includes(secretCanary), false);
  assert.ok(
    stagedDoc.includes(
      `<EncryptedDocument artifactId="${docPage.artifactId}" buildId="${docPage.buildId}" source="${docPage.ciphertextUrl}" locale="zh" />`,
    ),
  );

  const stagedBlog = await readFile(
    join(projectRoot, STAGED_CONTENT_DIR, "blog/private.en.mdx"),
    "utf8",
  );
  assert.ok(stagedBlog.startsWith(blogFrontmatter));
  assert.equal(stagedBlog.includes(blogCanary), false);
  assert.ok(stagedBlog.includes('locale="en"'));

  assert.equal(
    await readFile(join(projectRoot, STAGED_CONTENT_DIR, "docs/plain.mdx"), "utf8"),
    plainDoc,
  );
  assert.equal(
    await readFile(join(projectRoot, STAGED_CONTENT_DIR, "docs/meta.json"), "utf8"),
    '{"pages":["plain","guide"]}\n',
  );

  const manifest = JSON.parse(await readFile(join(projectRoot, SEALED_MANIFEST_FILE), "utf8"));
  assert.deepEqual(manifest.pages.map((page) => page.route).sort(), [
    "/docs/guide/secret/",
    "/en/blog/private/",
  ]);

  const ciphertextFiles = (await collectFiles(join(projectRoot, "public/sealed-content"))).filter(
    (file) => file.endsWith(".bin"),
  );
  assert.equal(ciphertextFiles.length, 2);

  const keys = await loadKeyring(keyringPath);
  const docEnvelope = new Uint8Array(
    await readFile(join(projectRoot, "public", docPage.ciphertextUrl.slice(1))),
  );
  const docPlaintext = await decryptPageBytes(docEnvelope, keys.get("private-doc"), {
    pageId: docPage.artifactId,
    buildId: docPage.buildId,
  });
  const docPayload = JSON.parse(new TextDecoder().decode(docPlaintext));
  assert.equal(docPayload.version, 1);
  assert.ok(JSON.stringify(docPayload).includes(secretCanary));
  assert.equal(docPayload.toc[0].title, secretCanary);
  assert.ok(collectHrefs(docPayload).includes("/docs/plain/"));
  assert.ok(JSON.stringify(docPayload).includes(`data:image/png;base64,${TINY_PNG_BASE64}`));
  assert.deepEqual(
    docPayload.blocks.map((block) => block.type),
    ["heading", "callout", "tabs", "accordion", "table", "image"],
  );
  const tabs = docPayload.blocks.find((block) => block.type === "tabs");
  assert.equal(tabs.items.length, 2);
  assert.equal(tabs.defaultValue, "pnpm");
  const accordion = docPayload.blocks.find((block) => block.type === "accordion");
  assert.equal(accordion.items.length, 2);
  assert.equal(accordion.items[0].defaultOpen, true);

  const blogEnvelope = new Uint8Array(
    await readFile(join(projectRoot, "public", blogPage.ciphertextUrl.slice(1))),
  );
  const blogPlaintext = await decryptPageBytes(blogEnvelope, keys.get("private-blog"), {
    pageId: blogPage.artifactId,
    buildId: blogPage.buildId,
  });
  const blogPayload = JSON.parse(new TextDecoder().decode(blogPlaintext));
  assert.ok(JSON.stringify(blogPayload).includes(blogCanary));
  const blogLinks = collectHrefs(blogPayload);
  assert.ok(blogLinks.includes("/en/docs/plain/"));
  assert.ok(blogLinks.includes("/docs/guide/secret/"));

  const publishedFiles = [
    ...(await collectFiles(join(projectRoot, STAGED_CONTENT_DIR))),
    ...(await collectFiles(join(projectRoot, "public/sealed-content"))),
    join(projectRoot, SEALED_MANIFEST_FILE),
  ];
  const forbidden = [secretCanary, blogCanary, ...keys.values()];
  for (const file of publishedFiles) {
    const text = (await readFile(file)).toString("utf8");
    for (const needle of forbidden) {
      assert.equal(text.includes(needle), false, `${file} leaked ${needle}`);
    }
  }

  const printed = [];
  const originalLog = console.log;
  console.log = (...args) => printed.push(args.join(" "));
  try {
    await printContentShareLinks({
      projectRoot,
      keyId: "private-doc",
      siteUrl: "https://example.test",
      keyringPath: keyringRelative,
    });
  } finally {
    console.log = originalLog;
  }
  assert.equal(printed.length, 1);
  const shareUrl = new URL(printed[0]);
  assert.equal(shareUrl.origin, "https://example.test");
  assert.equal(shareUrl.pathname, "/docs/guide/secret/");
  assert.equal(shareUrl.hash, `#key=${keys.get("private-doc")}`);
});

test("content preparation requires keys and auto-generates only missing ones", async (context) => {
  const projectRoot = await mkdtemp(join(tmpdir(), "sealed-content-keys-"));
  context.after(() => rm(projectRoot, { recursive: true, force: true }));
  const keyringPath = join(projectRoot, "keys.json");
  const sourcePath = "content/docs/private.mdx";
  const source = (body) => `---
title: Private note
description: Public summary
encrypted:
  id: needs-key
---

# ${body}
`;

  await writeProjectFile(projectRoot, sourcePath, source("First secret"));
  await assert.rejects(
    () => prepareSealedContent({ projectRoot, keyringPath }),
    /Missing sealed-page key\(s\) for: needs-key/,
  );
  await assert.rejects(() => readFile(keyringPath, "utf8"));

  const first = await prepareSealedContent({
    projectRoot,
    keyringPath,
    autoGenerateKeys: true,
  });
  assert.equal(first.pages.length, 1);
  const originalKey = (await loadKeyring(keyringPath)).get("needs-key");
  assert.ok(originalKey);

  await writeProjectFile(projectRoot, sourcePath, source("Second secret"));
  const second = await prepareSealedContent({ projectRoot, keyringPath });
  assert.equal(second.pages.length, 1);
  assert.equal((await loadKeyring(keyringPath)).get("needs-key"), originalKey);
  assert.notEqual(second.pages[0].buildId, first.pages[0].buildId);
  assert.equal(
    (await collectFiles(join(projectRoot, "public/sealed-content"))).filter((file) =>
      file.endsWith(".bin"),
    ).length,
    1,
  );

  const emptyRoot = await mkdtemp(join(tmpdir(), "sealed-content-empty-"));
  context.after(() => rm(emptyRoot, { recursive: true, force: true }));
  await mkdir(join(emptyRoot, STAGED_CONTENT_DIR), { recursive: true });
  await prepareSealedContent({
    projectRoot: emptyRoot,
    keyringPath: join(emptyRoot, "keys.json"),
  });
  assert.deepEqual(await readdir(join(emptyRoot, STAGED_CONTENT_DIR)), []);
});

test("encrypted metadata is validated before any body is staged", async (context) => {
  const projectRoot = await mkdtemp(join(tmpdir(), "sealed-content-meta-"));
  context.after(() => rm(projectRoot, { recursive: true, force: true }));
  const keyringPath = join(projectRoot, "keys.json");
  const cases = [
    {
      frontmatter: "encrypted:\n  id: private-doc\n  key: nope",
      expected: /encrypted only accepts an id/,
    },
    {
      frontmatter: "encrypted:\n  id: Private_Doc",
      expected: /Sealed page IDs/,
    },
    {
      frontmatter: "encrypted: []",
      expected: /encrypted metadata must be a mapping/,
    },
    {
      frontmatter: "encrypted:\n  id: private-doc",
      expected: /explicit non-empty description/,
    },
    {
      frontmatter: "description: auto\nencrypted:\n  id: private-doc",
      expected: /"auto" would derive public metadata/,
    },
  ];

  for (const entry of cases) {
    await writeProjectFile(
      projectRoot,
      "content/docs/private.mdx",
      `---\ntitle: Private note\n${entry.frontmatter}\n---\n\n# Body\n`,
    );
    await assert.rejects(
      () => prepareSealedContent({ projectRoot, keyringPath, autoGenerateKeys: true }),
      entry.expected,
    );
  }
});

test("disabling encryption publishes encrypted-marked pages as plain content and skips resume outputs", async (context) => {
  const projectRoot = await mkdtemp(join(tmpdir(), "sealed-encryption-disabled-"));
  context.after(() => rm(projectRoot, { recursive: true, force: true }));

  await writeProjectFile(
    projectRoot,
    "content/config.yaml",
    `site:
  encryption:
    enabled: false
  resume:
    enabled: false
`,
  );
  await writeProjectFile(
    projectRoot,
    "content/docs/private.mdx",
    `---
title: Plain note
description: Public summary
encrypted:
  id: private-note
---

# Plain body remains available
`,
  );
  await writeProjectFile(projectRoot, RESUME_CERTIFICATES_SOURCE_FILE, "not-valid-resume: true\n");
  await writeProjectFile(projectRoot, RESUME_SOURCE_FILE, `phone: \${MISSING_PHONE}\n`);
  await writeProjectFile(projectRoot, RESUME_ARTIFACT_FILE, '{"stale":true}\n');
  await writeProjectFile(projectRoot, RESUME_PDF_METADATA_FILE, '{"stale":true}\n');
  await writeProjectFile(projectRoot, "public/resume-pdf-artifact.json", '{"stale":true}\n');
  await writeProjectFile(projectRoot, "public/sealed-resume-pdf/v1/stale.bin", "stale");

  const keyringPath = join(projectRoot, ".sealed/keys.json");
  const result = await prepareSealedContent({ projectRoot, keyringPath });
  assert.equal(result.pages.length, 0);
  assert.equal(existsSync(keyringPath), false);

  const staged = await readFile(join(projectRoot, STAGED_CONTENT_DIR, "docs/private.mdx"), "utf8");
  assert.ok(staged.includes("title: Plain note"));
  assert.ok(staged.includes("# Plain body remains available"));
  assert.equal(staged.includes("encrypted:"), false);
  assert.equal(staged.includes("<EncryptedDocument"), false);

  const manifest = JSON.parse(await readFile(join(projectRoot, SEALED_MANIFEST_FILE), "utf8"));
  assert.deepEqual(manifest.pages, []);
  assert.equal(existsSync(join(projectRoot, RESUME_ARTIFACT_FILE)), false);
  assert.equal(existsSync(join(projectRoot, RESUME_PDF_METADATA_FILE)), false);
  assert.equal(existsSync(join(projectRoot, "public/resume-pdf-artifact.json")), false);
  assert.equal(existsSync(join(projectRoot, "public/sealed-resume-pdf")), false);
  assert.equal(
    existsSync(join(projectRoot, "public/sealed-content"))
      ? (await collectFiles(join(projectRoot, "public/sealed-content"))).length
      : 0,
    0,
  );
});

test("disabling resume keeps encrypted docs while skipping resume preparation and cleanup", async (context) => {
  const projectRoot = await mkdtemp(join(tmpdir(), "sealed-resume-disabled-"));
  context.after(() => rm(projectRoot, { recursive: true, force: true }));

  await writeProjectFile(
    projectRoot,
    "content/config.yaml",
    `site:
  encryption:
    enabled: true
  resume:
    enabled: false
`,
  );
  await writeProjectFile(
    projectRoot,
    "content/blog/private.mdx",
    `---
title: Private post
description: Public summary
date: 2026-12-16
encrypted:
  id: private-post
---

# Hidden body
`,
  );
  await writeProjectFile(projectRoot, RESUME_CERTIFICATES_SOURCE_FILE, "not-valid-resume: true\n");
  await writeProjectFile(projectRoot, RESUME_ARTIFACT_FILE, '{"stale":true}\n');
  await writeProjectFile(projectRoot, "public/sealed-resume-pdf/v1/stale.bin", "stale");
  await writeProjectFile(projectRoot, "public/resume-pdf-artifact.json", '{"stale":true}\n');

  const keyringPath = join(projectRoot, ".sealed/keys.json");
  const result = await prepareSealedContent({
    projectRoot,
    keyringPath,
    autoGenerateKeys: true,
  });
  assert.deepEqual(
    result.pages.map((page) => page.collection),
    ["blog"],
  );
  assert.equal(result.pages[0].keyId, "private-post");

  const keys = await loadKeyring(keyringPath);
  assert.equal(keys.has("private-post"), true);
  assert.equal(keys.has("resume"), false);
  assert.equal(existsSync(join(projectRoot, RESUME_ARTIFACT_FILE)), false);
  assert.equal(existsSync(join(projectRoot, "public/sealed-resume-pdf")), false);
  assert.equal(existsSync(join(projectRoot, "public/resume-pdf-artifact.json")), false);

  const staged = await readFile(join(projectRoot, STAGED_CONTENT_DIR, "blog/private.mdx"), "utf8");
  assert.ok(staged.includes("<EncryptedDocument"));
  assert.equal(staged.includes("Hidden body"), false);
});

test("resume cannot be enabled while encryption is disabled", async (context) => {
  const projectRoot = await mkdtemp(join(tmpdir(), "sealed-invalid-features-"));
  context.after(() => rm(projectRoot, { recursive: true, force: true }));

  await writeProjectFile(
    projectRoot,
    "content/config.yaml",
    `site:
  encryption:
    enabled: false
  resume:
    enabled: true
`,
  );

  await assert.rejects(
    () =>
      prepareSealedContent({ projectRoot, keyringPath: join(projectRoot, ".sealed/keys.json") }),
    /site\.resume\.enabled requires site\.encryption\.enabled/,
  );
});

test("resume PDF generation skips without keyring or Chrome when the feature is disabled", async (context) => {
  const projectRoot = await mkdtemp(join(tmpdir(), "sealed-pdf-disabled-"));
  context.after(() => rm(projectRoot, { recursive: true, force: true }));

  await writeProjectFile(
    projectRoot,
    "content/config.yaml",
    `site:
  encryption:
    enabled: true
  resume:
    enabled: false
`,
  );
  await writeProjectFile(projectRoot, RESUME_PDF_METADATA_FILE, '{"stale":true}\n');
  await writeProjectFile(projectRoot, "public/resume-pdf-artifact.json", '{"stale":true}\n');
  await writeProjectFile(projectRoot, "public/sealed-resume-pdf/v1/stale.bin", "stale");
  await writeProjectFile(projectRoot, "out/resume-pdf-artifact.json", '{"stale":true}\n');
  await writeProjectFile(projectRoot, "out/sealed-resume-pdf/v1/stale.bin", "stale");

  const result = await generateResumePdfs({
    projectRoot,
    keyringPath: join(projectRoot, "missing-keys.json"),
    chromePath: "/definitely/missing/chrome",
  });
  assert.equal(result.artifact, null);
  assert.equal(result.skippedReason, "resume-disabled");
  assert.equal(existsSync(join(projectRoot, RESUME_PDF_METADATA_FILE)), false);
  assert.equal(existsSync(join(projectRoot, "public/resume-pdf-artifact.json")), false);
  assert.equal(existsSync(join(projectRoot, "public/sealed-resume-pdf")), false);
  assert.equal(existsSync(join(projectRoot, "out/resume-pdf-artifact.json")), false);
  assert.equal(existsSync(join(projectRoot, "out/sealed-resume-pdf")), false);
});

test("resume preparation encrypts profile, next-resume sections, and inline images without public plaintext", async (context) => {
  const projectRoot = await mkdtemp(join(tmpdir(), "sealed-resume-"));
  context.after(() => rm(projectRoot, { recursive: true, force: true }));
  const keyringRelative = ".sealed/keys.json";
  const keyringPath = join(projectRoot, keyringRelative);
  const image = Buffer.from(TINY_PNG_BASE64, "base64");
  const secretCanary = "SECRET-RESUME-CANARY-74A9";
  const resumeYaml = `encrypted:
  id: resume

profile:
  name: 张三
  latin: Zhang San
  role: DevOps Engineer
  intro: ${secretCanary}
  avatar: assets/resume/images/avatar.png
  avatarAlt: 头像
  focus:
    - Cloud Native
  links:
    - icon: lucide:mail
      label: private@example.test
      href: mailto:private@example.test
certificates:
  - title: Secret Certificate
    subtitle: 认证
    date: "2025.01"
    image: assets/resume/images/certificate.png
    url: https://example.test/credential

footer:
  label: Let's Chat.
  email: private@example.test
  note: Private footer.
`;
  const nextYaml = `metadata:
  name: 张三
  age: 28
  phone: "+86 100 0000 0000"
  email: private@example.test
  photo: assets/resume/images/avatar.png
  github: example-user
  blog: private.example.test

sections:
  - title: 项目经历
    icon: lucide:briefcase
    entries:
      - title: ${secretCanary} project
        subtitle: Maintainer
        date: "2025"
        description: Private detail.
        icon: lucide:rocket
        items:
          - Shipped safely.
          - label: 交付自动化
            children:
              - Nested detail.
              - text: Deeper detail.
        url: https://example.test/project
        image: assets/resume/images/avatar.png
  - title: 专业技能
    icon: lucide:terminal
    items:
      - "<icon simple-icons:go> Kubernetes"

closing:
  text: 感谢阅读。

style:
  pageWidth: 880
  lineHeight:
    body: 1.9
  fontFamily:
    zh: Songti SC
    en: Georgia
  fontSize:
    sectionTitle: 26
    body: 18
`;

  await writeProjectFile(projectRoot, RESUME_CERTIFICATES_SOURCE_FILE, resumeYaml);
  await writeProjectFile(projectRoot, RESUME_SOURCE_FILE, nextYaml);
  await writeProjectFile(projectRoot, "content/assets/resume/images/avatar.png", image);
  await writeProjectFile(projectRoot, "content/assets/resume/images/certificate.png", image);

  const result = await prepareSealedContent({
    projectRoot,
    keyringPath: keyringRelative,
    autoGenerateKeys: true,
    fetch: createIconifyFetch(),
  });
  assert.equal(result.pages.length, 1);
  const page = result.pages[0];
  assert.equal(page.collection, "resume");
  assert.equal(page.source, RESUME_CERTIFICATES_SOURCE_FILE);
  assert.equal(page.route, RESUME_ROUTE);
  assert.equal(page.locale, "zh");
  assert.equal(page.keyId, "resume");

  const artifact = JSON.parse(await readFile(join(projectRoot, RESUME_ARTIFACT_FILE), "utf8"));
  assert.equal(artifact.version, 1);
  assert.equal(artifact.artifactId, page.artifactId);
  assert.equal(artifact.buildId, page.buildId);
  assert.equal(artifact.ciphertextUrl, page.ciphertextUrl);

  const keys = await loadKeyring(keyringPath);
  const payload = await decryptResumePayload(projectRoot, page, keys);
  assert.equal(payload.version, 2);
  assert.equal(payload.data.profile.name, "张三");
  assert.equal(payload.data.profile.intro, secretCanary);
  assert.ok(payload.data.profile.avatar.startsWith("data:image/png;base64,"));
  assert.equal(payload.data.profile.links[0].icon, "lucide:mail");
  assert.equal(payload.data.next.metadata.name, "张三");
  assert.equal(payload.data.next.metadata.age, 28);
  assert.equal(payload.data.next.metadata.phone, "+86 100 0000 0000");
  assert.equal(payload.data.next.metadata.email, "private@example.test");
  assert.equal(payload.data.next.metadata.github, "example-user");
  assert.equal(payload.data.next.metadata.blog, "private.example.test");
  assert.ok(payload.data.next.metadata.photo.startsWith("data:image/png;base64,"));
  assert.ok(payload.data.next.sections[0].entries[0].image.startsWith("data:image/png;base64,"));
  assert.equal(payload.data.next.sections[0].icon, "lucide:briefcase");
  assert.equal(payload.data.next.sections[0].entries[0].icon, "lucide:rocket");
  assert.ok(payload.data.certificates[0].image.startsWith("data:image/png;base64,"));
  assert.equal(payload.data.profile.avatar, payload.data.next.metadata.photo);
  assert.equal(payload.data.next.metadata.photo, payload.data.next.sections[0].entries[0].image);
  assert.deepEqual(payload.data.next.sections[0].entries[0].items, [
    { text: "Shipped safely." },
    {
      label: "交付自动化",
      children: [{ text: "Nested detail." }, { text: "Deeper detail." }],
    },
  ]);
  assert.deepEqual(payload.data.next.sections[1].items, [
    { text: "<icon simple-icons:go> Kubernetes" },
  ]);
  assert.deepEqual(payload.data.next.closing, { text: "感谢阅读。" });
  assert.equal(payload.data.next.style.pageWidth, 880);
  assert.equal(payload.data.next.style.lineHeight.body, 1.9);
  assert.equal(payload.data.next.style.lineHeight.name, 1.15);
  assert.deepEqual(payload.data.next.style.fontFamily, {
    zh: "Songti SC",
    en: "Georgia",
  });
  assert.equal(payload.data.next.style.fontSize.sectionTitle, 26);
  assert.equal(payload.data.next.style.fontSize.body, 18);
  assert.equal(payload.data.next.style.fontSize.name, 36);
  const parsedPayload = parseResumePayloadWithIcons(payload);
  assert.ok(parsedPayload);
  assert.equal(parsedPayload.data.next.sections[0].entries[0].title, `${secretCanary} project`);
  assert.deepEqual(Object.keys(payload.icons), [
    "lucide:briefcase",
    "lucide:mail",
    "lucide:rocket",
    "lucide:terminal",
    "simple-icons:go",
  ]);
  assert.deepEqual(parsedPayload.icons, payload.icons);

  const publishedFiles = [
    ...(await collectFiles(join(projectRoot, "public", "sealed-content"))),
    join(projectRoot, RESUME_ARTIFACT_FILE),
    join(projectRoot, SEALED_MANIFEST_FILE),
  ];
  const forbidden = [
    secretCanary,
    "private@example.test",
    "private.example.test",
    "+86 100 0000 0000",
    ...keys.values(),
  ];
  for (const file of publishedFiles) {
    const text = (await readFile(file)).toString("utf8");
    for (const needle of forbidden) {
      assert.equal(text.includes(needle), false, `${file} leaked ${needle}`);
    }
  }

  assert.deepEqual(
    (await collectFiles(join(projectRoot, "public"))).filter((file) => file.endsWith(".png")),
    [],
  );

  const printed = [];
  const originalLog = console.log;
  console.log = (...args) => printed.push(args.join(" "));
  try {
    await printContentShareLinks({
      projectRoot,
      keyId: "resume",
      route: "/resume",
      siteUrl: "https://example.test",
      keyringPath: keyringRelative,
    });
  } finally {
    console.log = originalLog;
  }
  assert.equal(printed.length, 1);
  const shareUrl = new URL(printed[0]);
  assert.equal(shareUrl.pathname, "/resume/");
  assert.equal(shareUrl.hash, `#key=${keys.get("resume")}`);
});

test("list --current reads ciphertext and keyed share URLs from the static export", async (context) => {
  const projectRoot = await mkdtemp(join(tmpdir(), "sealed-list-current-"));
  context.after(() => rm(projectRoot, { recursive: true, force: true }));
  const keyringRelative = ".sealed/keys.json";
  const resumeKey = createKey();
  const docKey = createKey();
  const resumeArtifactId = "resume-8ee6c0852a328ea4";
  const resumeHash = "a".repeat(64);
  const docHash = "b".repeat(64);
  const docEnCiphertext = `/sealed-content/v1/encrypted-demo-0ec450a2d88cec1e/${"f".repeat(64)}.bin`;
  const pdfOriginalHash = "c".repeat(64);
  const pdfCardHash = "e".repeat(64);
  const pdfA4Hash = "d".repeat(64);
  const resumeCiphertext = `/sealed-content/v1/${resumeArtifactId}/${resumeHash}.bin`;
  const docCiphertext = `/sealed-content/v1/encrypted-demo-c6fc1825f746d6cb/${docHash}.bin`;
  const pdfOriginal = `/sealed-resume-pdf/v1/resume-pdf-original-e90c1da63ba2aede/${pdfOriginalHash}.bin`;
  const pdfCard = `/sealed-resume-pdf/v1/resume-pdf-card-066be45221d5b03e/${pdfCardHash}.bin`;
  const pdfA4 = `/sealed-resume-pdf/v1/resume-pdf-a4-5b1db98762ea4105/${pdfA4Hash}.bin`;

  await writeProjectFile(
    projectRoot,
    keyringRelative,
    JSON.stringify({ version: 1, keys: { resume: resumeKey, "encrypted-demo": docKey } }),
  );
  await writeProjectFile(projectRoot, "out/resume/index.html", `<html>${resumeCiphertext}</html>`);
  await writeProjectFile(
    projectRoot,
    "out/docs/guide/encrypted-demo/index.html",
    `<html>${docCiphertext}</html>`,
  );
  await writeProjectFile(
    projectRoot,
    "out/en/docs/guide/encrypted-demo/index.html",
    `<html>${docEnCiphertext}</html>`,
  );
  await writeProjectFile(
    projectRoot,
    "out/resume-pdf-artifact.json",
    JSON.stringify({
      version: 1,
      resumeArtifactId,
      resumeBuildId: "resume-build",
      documents: [
        {
          kind: "original",
          artifactId: "resume-pdf-original-e90c1da63ba2aede",
          buildId: "pdf-original-build",
          contentType: "application/pdf",
          bytes: 10,
          ciphertextUrl: pdfOriginal,
          ciphertextHash: pdfOriginalHash,
        },
        {
          kind: "card",
          artifactId: "resume-pdf-card-066be45221d5b03e",
          buildId: "pdf-card-build",
          contentType: "application/pdf",
          bytes: 15,
          ciphertextUrl: pdfCard,
          ciphertextHash: pdfCardHash,
        },
        {
          kind: "a4",
          artifactId: "resume-pdf-a4-5b1db98762ea4105",
          buildId: "pdf-a4-build",
          contentType: "application/pdf",
          bytes: 20,
          ciphertextUrl: pdfA4,
          ciphertextHash: pdfA4Hash,
        },
      ],
    }),
  );

  const printed = [];
  const originalLog = console.log;
  console.log = (...args) => printed.push(args.join(" "));
  let result;
  try {
    result = await listSealedAddresses({
      projectRoot,
      current: true,
      color: false,
      siteUrl: "https://example.test",
      keyringPath: keyringRelative,
    });
  } finally {
    console.log = originalLog;
  }

  assert.equal(result.pages.length, 3);
  const output = printed.join("\n");
  assert.match(output, /Current static export: out/);
  assert.equal(output.includes("ciphertext:"), false);
  assert.equal(output.includes(".bin"), false);
  assert.equal(output.includes(pdfOriginal), false);
  assert.match(output, /^ {2}resume$/m);
  assert.match(output, /^ {2}encrypted-demo {2}\(2 routes\)$/m);
  assert.ok(
    output.indexOf("  encrypted-demo") < output.indexOf("    /en/docs/guide/encrypted-demo/"),
  );
  assert.ok(output.includes(`https://example.test/resume/#key=${resumeKey}`));
  assert.ok(output.includes(`https://example.test/docs/guide/encrypted-demo/#key=${docKey}`));
  assert.ok(output.includes(`https://example.test/en/docs/guide/encrypted-demo/#key=${docKey}`));
  assert.equal(output.includes("\x1b["), false);
  assert.equal(existsSync(join(projectRoot, ".sealed", "manifest.json")), false);

  printed.length = 0;
  console.log = (...args) => printed.push(args.join(" "));
  try {
    await listSealedAddresses({
      projectRoot,
      current: true,
      includeKeys: false,
      includeCiphertext: true,
      color: false,
      siteUrl: "https://example.test",
      keyringPath: keyringRelative,
    });
  } finally {
    console.log = originalLog;
  }
  const withoutKeys = printed.join("\n");
  assert.ok(withoutKeys.includes(`https://example.test${resumeCiphertext}`));
  assert.ok(withoutKeys.includes(`https://example.test${docCiphertext}`));
  assert.ok(withoutKeys.includes(`https://example.test${docEnCiphertext}`));
  assert.ok(withoutKeys.includes(`https://example.test${pdfOriginal}`));
  assert.ok(withoutKeys.includes(`https://example.test${pdfCard}`));
  assert.ok(withoutKeys.includes(`https://example.test${pdfA4}`));
  assert.equal(withoutKeys.includes("#key="), false);
  assert.equal(withoutKeys.includes(resumeKey), false);
  assert.equal(withoutKeys.includes(docKey), false);

  printed.length = 0;
  console.log = (...args) => printed.push(args.join(" "));
  try {
    await listSealedAddresses({
      projectRoot,
      current: true,
      includeCiphertext: true,
      color: true,
      siteUrl: "https://example.test",
      keyringPath: keyringRelative,
    });
  } finally {
    console.log = originalLog;
  }
  const colored = printed.join("\n");
  assert.ok(colored.includes("\x1b[36mhttps://example.test/sealed-content"));
  assert.ok(colored.includes("\x1b[1;35mresume"));
  assert.ok(colored.includes("\x1b[1;35mencrypted-demo"));
  assert.ok(colored.includes("\x1b[32mhttps://example.test/resume/"));
  assert.ok(colored.includes("\x1b[1;33m#key="));
});

test("list prepares with current environment variables and prints keyed share URLs", async (context) => {
  const projectRoot = await mkdtemp(join(tmpdir(), "sealed-list-prepare-"));
  context.after(() => rm(projectRoot, { recursive: true, force: true }));
  const keyringRelative = ".sealed/keys.json";
  const resumeKey = createKey();
  const variableName = "SEALED_LIST_TEST_PHONE";
  const previousValue = process.env[variableName];

  await writeProjectFile(
    projectRoot,
    keyringRelative,
    JSON.stringify({ version: 1, keys: { resume: resumeKey } }),
  );
  await writeProjectFile(
    projectRoot,
    "content/certificates.yaml",
    `encrypted:
  id: resume

profile:
  name: Test
  role: Engineer
`,
  );
  await writeProjectFile(
    projectRoot,
    "content/resume.yaml",
    `metadata:
  name: Test
  phone: \${${variableName}}
sections: []
`,
  );

  delete process.env[variableName];
  try {
    await assert.rejects(
      () =>
        listSealedAddresses({
          projectRoot,
          color: false,
          siteUrl: "https://example.test",
          keyringPath: keyringRelative,
        }),
      new RegExp(`Missing environment variable\\(s\\): ${variableName}`),
    );

    process.env[variableName] = "123";
    const printed = [];
    const originalLog = console.log;
    console.log = (...args) => printed.push(args.join(" "));
    let result;
    try {
      result = await listSealedAddresses({
        projectRoot,
        color: false,
        siteUrl: "https://example.test",
        keyringPath: keyringRelative,
      });
    } finally {
      console.log = originalLog;
    }

    assert.equal(result.pages.length, 1);
    const output = printed.join("\n");
    assert.match(output, /Prepared 1 encrypted content page\(s\) with the current environment/);
    assert.equal(output.includes(".bin"), false);
    assert.ok(output.includes(`https://example.test/resume/#key=${resumeKey}`));
    const manifest = JSON.parse(
      await readFile(join(projectRoot, ".sealed", "manifest.json"), "utf8"),
    );
    assert.equal(manifest.pages[0].route, "/resume/");
  } finally {
    if (previousValue === undefined) delete process.env[variableName];
    else process.env[variableName] = previousValue;
  }
});

test("list --dev auto-generates keys, keeps unresolved variables, and prints localhost URLs", async (context) => {
  const projectRoot = await mkdtemp(join(tmpdir(), "sealed-list-dev-"));
  context.after(() => rm(projectRoot, { recursive: true, force: true }));
  const keyringRelative = ".sealed/keys.json";
  const variableName = "SEALED_DEV_LIST_TEST_PHONE";
  const previousVariable = process.env[variableName];
  const previousSiteUrl = process.env.NEXT_PUBLIC_SITE_URL;
  const previousPort = process.env.PORT;
  delete process.env[variableName];
  delete process.env.NEXT_PUBLIC_SITE_URL;
  delete process.env.PORT;

  await writeProjectFile(
    projectRoot,
    "content/certificates.yaml",
    `encrypted:
  id: resume

profile:
  name: Test
  role: Engineer
`,
  );
  await writeProjectFile(
    projectRoot,
    "content/resume.yaml",
    `metadata:
  name: Test
  phone: \${${variableName}}
sections: []
`,
  );

  const printed = [];
  const originalLog = console.log;
  console.log = (...args) => printed.push(args.join(" "));
  let result;
  try {
    result = await listSealedAddresses({
      projectRoot,
      dev: true,
      color: false,
      keyringPath: keyringRelative,
    });
  } finally {
    console.log = originalLog;
    if (previousVariable === undefined) delete process.env[variableName];
    else process.env[variableName] = previousVariable;
    if (previousSiteUrl === undefined) delete process.env.NEXT_PUBLIC_SITE_URL;
    else process.env.NEXT_PUBLIC_SITE_URL = previousSiteUrl;
    if (previousPort === undefined) delete process.env.PORT;
    else process.env.PORT = previousPort;
  }

  assert.equal(result.pages.length, 1);
  const output = printed.join("\n");
  assert.match(
    output,
    /Prepared 1 encrypted content page\(s\) with the current development environment/,
  );
  assert.equal(output.includes(".bin"), false);
  assert.match(output, /http:\/\/localhost:3000\/resume\/#key=[A-Za-z0-9_-]{43}/);
  assert.equal(existsSync(join(projectRoot, keyringRelative)), true);
  assert.equal(existsSync(join(projectRoot, ".sealed", "manifest.json")), true);
});

test("resume env placeholders resolve for dev and are required for production preparation", async (context) => {
  const projectRoot = await mkdtemp(join(tmpdir(), "sealed-resume-env-"));
  context.after(() => rm(projectRoot, { recursive: true, force: true }));
  const keyringRelative = ".sealed/keys.json";
  const variableName = "SEALED_RESUME_TEST_PHONE";
  const previousValue = process.env[variableName];

  await writeProjectFile(
    projectRoot,
    RESUME_CERTIFICATES_SOURCE_FILE,
    `encrypted:
  id: resume

profile:
  name: Test
  role: Engineer
`,
  );
  await writeProjectFile(
    projectRoot,
    RESUME_SOURCE_FILE,
    `metadata:
  name: Test
  phone: \${${variableName}}
sections: []
`,
  );

  delete process.env[variableName];
  try {
    await assert.rejects(
      () =>
        prepareSealedContent({
          projectRoot,
          keyringPath: keyringRelative,
          autoGenerateKeys: false,
        }),
      new RegExp(`Missing environment variable\\(s\\): ${variableName}`),
    );

    const development = await prepareSealedContent({
      projectRoot,
      keyringPath: keyringRelative,
      autoGenerateKeys: true,
    });
    const keys = await loadKeyring(join(projectRoot, keyringRelative));
    const developmentPayload = await decryptResumePayload(projectRoot, development.pages[0], keys);
    assert.equal(developmentPayload.data.next.metadata.phone, `\${${variableName}}`);

    process.env[variableName] = "+86 100 0000 0000";
    const production = await prepareSealedContent({
      projectRoot,
      keyringPath: keyringRelative,
      autoGenerateKeys: false,
    });
    const productionPayload = await decryptResumePayload(projectRoot, production.pages[0], keys);
    assert.equal(productionPayload.data.next.metadata.phone, "+86 100 0000 0000");
  } finally {
    if (previousValue === undefined) delete process.env[variableName];
    else process.env[variableName] = previousValue;
  }
});

test("resume-next supports metadata, entries/items, recursive bullets, icons, and Markdown-lite text", () => {
  const source = `metadata:
  name: Test
  phone: \${PHONE}
  photo: assets/resume/images/photo.png
  github: https://github.com/example-user
  blog: https://example.test/notes

sections:
  - title: 教育背景
    icon: lucide:graduation-cap
    description: "查看 <icon simple-icons:go> [课程](https://example.test/courses)"
    entries:
      - title: 银河大学
        subtitle: 信息科学与工程学院
        date: 2024 年 12 月 - 2025 年 12 月
        icon: lucide:school
        description: "主修 **<icon simple-icons:typescript> 计算机科学与技术**"
        items:
          - "**主修课程：**<icon simple-icons:javascript>程序设计"
          - label: 智能应用开发
            children:
              - 参与应用开发
              - text: 基于 Babel 优化构建流程
      - subtitle: 可选标题的条目
        items:
          - 仅保留副标题
  - title: 个人特点
    icon: lucide:sparkles
    items:
      - 乐于探索
      - label: 开源
        children:
          - 提交 PR

closing:
  text: "感谢 <icon simple-icons:go> **阅读**。"
`;
  const parsed = tryParseResumeNextYaml(source, "content/resume.yaml", {
    env: { PHONE: "+86 123 4567 8900" },
  });

  assert.equal(parsed.ok, true, parsed.ok ? "" : parsed.errors.join("\n"));
  assert.equal(parsed.data.metadata.phone, "+86 123 4567 8900");
  assert.equal(parsed.data.metadata.photo, "assets/resume/images/photo.png");
  assert.equal(parsed.data.metadata.github, "https://github.com/example-user");
  assert.equal(parsed.data.metadata.blog, "https://example.test/notes");

  const [education, skills] = parsed.data.sections;
  assert.equal(education.title, "教育背景");
  assert.equal(education.icon, "lucide:graduation-cap");
  assert.equal(
    education.description,
    "查看 <icon simple-icons:go> [课程](https://example.test/courses)",
  );
  assert.equal(education.entries[0].icon, "lucide:school");
  assert.equal(
    education.entries[0].description,
    "主修 **<icon simple-icons:typescript> 计算机科学与技术**",
  );
  assert.deepEqual(education.entries[0].items, [
    { text: "**主修课程：**<icon simple-icons:javascript>程序设计" },
    {
      label: "智能应用开发",
      children: [{ text: "参与应用开发" }, { text: "基于 Babel 优化构建流程" }],
    },
  ]);
  assert.equal(education.entries[1].title, undefined);
  assert.equal(education.entries[1].subtitle, "可选标题的条目");
  assert.equal(skills.icon, "lucide:sparkles");
  assert.deepEqual(skills.items, [
    { text: "乐于探索" },
    { label: "开源", children: [{ text: "提交 PR" }] },
  ]);
  assert.deepEqual(parsed.data.closing, {
    text: "感谢 <icon simple-icons:go> **阅读**。",
  });
  assert.deepEqual(
    collectResumeIconReferences({
      profile: { name: "", role: "" },
      certificates: [],
      footer: {},
      next: parsed.data,
    }),
    [
      "lucide:graduation-cap",
      "lucide:school",
      "lucide:sparkles",
      "simple-icons:go",
      "simple-icons:javascript",
      "simple-icons:typescript",
    ],
  );
});

test("Iconify SVG resolution validates, sanitizes, deduplicates, and caches icons", async (context) => {
  const projectRoot = await mkdtemp(join(tmpdir(), "sealed-icon-resolve-"));
  context.after(() => rm(projectRoot, { recursive: true, force: true }));
  const cachePath = join(projectRoot, ".sealed", "resume-icon-cache.json");
  const requests = [];
  const fetchMock = async (url) => {
    requests.push(String(url));
    if (String(url).includes("/missing.")) {
      return new Response("not found", { status: 404 });
    }
    return new Response(TEST_ICON_SVG, {
      status: 200,
      headers: { "Content-Type": "image/svg+xml" },
    });
  };

  const assets = await resolveResumeIconifyAssets(
    ["simple-icons:go", "SIMPLE-ICONS:TYPESCRIPT", "simple-icons:go"],
    { cachePath, fetch: fetchMock },
  );
  assert.deepEqual(Object.keys(assets), ["simple-icons:go", "simple-icons:typescript"]);
  assert.deepEqual(assets["simple-icons:go"], {
    body: TEST_ICON_BODY,
    viewBox: "0 0 24 24",
  });
  assert.deepEqual(requests, [
    "https://api.iconify.design/simple-icons/go.svg",
    "https://api.iconify.design/simple-icons/typescript.svg",
  ]);

  const cached = await resolveResumeIconifyAssets(["simple-icons:go"], {
    cachePath,
    fetch: async () => {
      throw new Error("cache should be used");
    },
  });
  assert.deepEqual(cached, { "simple-icons:go": assets["simple-icons:go"] });

  await assert.rejects(
    () => resolveResumeIconifyAssets(["mdi:missing"], { fetch: fetchMock }),
    /Unknown Iconify icon "mdi:missing"/,
  );
  await assert.rejects(
    () =>
      resolveResumeIconifyAssets(["mdi:script"], {
        fetch: async () => new Response('<svg viewBox="0 0 24 24"><script>alert(1)</script></svg>'),
      }),
    /invalid or unsafe SVG/,
  );
  await assert.rejects(
    () =>
      resolveResumeIconifyAssets(["mdi:event"], {
        fetch: async () =>
          new Response('<svg viewBox="0 0 24 24"><path onload="alert(1)" d="M0 0"/></svg>'),
      }),
    /invalid or unsafe SVG/,
  );
  await assert.rejects(
    () =>
      resolveResumeIconifyAssets(["mdi:external"], {
        fetch: async () =>
          new Response(
            '<svg viewBox="0 0 24 24"><use href="https://example.test/icon.svg"/></svg>',
          ),
      }),
    /invalid or unsafe SVG/,
  );
  await assert.rejects(
    () =>
      resolveResumeIconifyAssets(["mdi:unquoted-external"], {
        fetch: async () =>
          new Response('<svg viewBox="0 0 24 24"><use href=https://example.test/icon.svg/></svg>'),
      }),
    /invalid or unsafe SVG/,
  );
  assert.deepEqual(parseIconifySvg('<svg viewBox="0 0 24 24"><use href="#symbol"/></svg>'), {
    body: '<use href="#symbol"/>',
    viewBox: "0 0 24 24",
  });
  assert.equal(parseIconifySvg('<svg viewBox="0 0 24 24"></svg>'), null);
});

test("resume-next style defaults, validates page width and line-height groups", () => {
  const base = `metadata:
  name: Test
sections: []
`;
  const defaults = tryParseResumeNextYaml(base);
  assert.equal(defaults.ok, true, defaults.ok ? "" : defaults.errors.join("\n"));
  assert.deepEqual(defaults.data.style, createDefaultResumeStyle());
  assert.equal(
    defaults.data.style.lineHeight.meta,
    defaults.data.style.lineHeight.entryTitle,
    "merged entry-info defaults start synchronized",
  );

  const custom = tryParseResumeNextYaml(`${base}style:
  pageWidth: 900
  lineHeight:
    name: 1.2
    meta: 1.6
    sectionTitle: 1.4
    entryTitle: 1.5
    body: 1.9
    list: 2
  fontFamily:
    zh: Kaiti SC
    en: Georgia
  fontSize:
    name: 40
    meta: 18
    sectionTitle: 26
    entryTitle: 20
    entrySubtitle: 16
    entryDate: 14
    body: 17
    description: 15
    list: 17
    closing: 15
`);
  assert.equal(custom.ok, true, custom.ok ? "" : custom.errors.join("\n"));
  assert.equal(custom.data.style.pageWidth, 900);
  assert.deepEqual(custom.data.style.lineHeight, {
    name: 1.2,
    meta: 1.6,
    sectionTitle: 1.4,
    entryTitle: 1.5,
    body: 1.9,
    list: 2,
  });
  assert.deepEqual(custom.data.style.fontFamily, { zh: "Kaiti SC", en: "Georgia" });
  assert.deepEqual(custom.data.style.fontSize, {
    name: 40,
    meta: 18,
    sectionTitle: 26,
    entryTitle: 20,
    entrySubtitle: 16,
    entryDate: 14,
    body: 17,
    description: 15,
    list: 17,
    closing: 15,
  });

  const rejected = [
    [`${base}style:\n  pageWidth: 680\n`, /style\.pageWidth must be between 720 and 920/],
    [`${base}style:\n  pageWidth: 840.5\n`, /style\.pageWidth must be an integer/],
    [`${base}style:\n  pageWidth: 840\n  extra: true\n`, /style\.extra is not a supported field/],
    [
      `${base}style:\n  lineHeight:\n    tracking: 1.2\n`,
      /style\.lineHeight\.tracking is not a supported field/,
    ],
    [`${base}style:\n  lineHeight:\n    body: high\n`, /style\.lineHeight\.body must be a number/],
    [
      `${base}style:\n  lineHeight:\n    list: 2.5\n`,
      /style\.lineHeight\.list must be between 0.5 and 2.4/,
    ],
    [
      `${base}style:\n  lineHeight:\n    body: 0.49\n`,
      /style\.lineHeight\.body must be between 0.5 and 2.4/,
    ],
    [`${base}style:\n  lineHeight: []\n`, /style\.lineHeight must be a mapping/],
    [
      `${base}style:\n  fontFamily:\n    zh: "   "\n`,
      /style\.fontFamily\.zh must be a concrete font family name/,
    ],
    [
      `${base}style:\n  fontFamily:\n    zh: "${"A".repeat(121)}"\n`,
      /style\.fontFamily\.zh must be a concrete font family name/,
    ],
    [
      `${base}style:\n  fontFamily:\n    zh: sans-serif\n`,
      /style\.fontFamily\.zh must be a concrete font family name/,
    ],
    [`${base}style:\n  fontFamily:\n    en: 42\n`, /style\.fontFamily\.en must be a string/],
    [
      `${base}style:\n  fontFamily:\n    ja: system-sans\n`,
      /style\.fontFamily\.ja is not a supported field/,
    ],
    [`${base}style:\n  fontFamily: []\n`, /style\.fontFamily must be a mapping/],
    [
      `${base}style:\n  fontSize:\n    heading: 20\n`,
      /style\.fontSize\.heading is not a supported field/,
    ],
    [`${base}style:\n  fontSize:\n    body: big\n`, /style\.fontSize\.body must be a number/],
    [
      `${base}style:\n  fontSize:\n    name: 12\n`,
      /style\.fontSize\.name must be between 24 and 60/,
    ],
    [
      `${base}style:\n  fontSize:\n    list: 25\n`,
      /style\.fontSize\.list must be between 11 and 24/,
    ],
    [`${base}style:\n  fontSize: []\n`, /style\.fontSize must be a mapping/],
    [`${base}style:\n  editorSide: left\n`, /style\.editorSide is not a supported field/],
    [`${base}style: []\n`, /style must be a mapping/],
  ];
  for (const [source, expected] of rejected) {
    const parsed = tryParseResumeNextYaml(source);
    assert.equal(parsed.ok, false);
    assert.ok(
      parsed.errors.some((error) => expected.test(error)),
      parsed.errors.join("\n"),
    );
  }

  const compact = tryParseResumeNextYaml(`${base}style:
  lineHeight:
    name: 0.5
    body: 0.5
`);
  assert.equal(compact.ok, true, compact.ok ? "" : compact.errors.join("\n"));
  assert.equal(compact.data.style.lineHeight.name, 0.5);
  assert.equal(compact.data.style.lineHeight.body, 0.5);

  const fontOnly = tryParseResumeNextYaml(`${base}style:
  fontFamily:
    zh: Kaiti SC
  fontSize:
    body: 18
`);
  assert.equal(fontOnly.ok, true, fontOnly.ok ? "" : fontOnly.errors.join("\n"));
  assert.deepEqual(fontOnly.data.style.fontFamily, { zh: "Kaiti SC", en: "Helvetica Neue" });
  assert.equal(fontOnly.data.style.fontSize.body, 18);
  assert.equal(fontOnly.data.style.fontSize.name, 36);
});

test("resume style sliders snap to default values and remain escapable by keyboard", () => {
  const name = RESUME_STYLE_LIMITS.lineHeight.name;
  assert.equal(snapResumeStyleValue(1.13, name), name.default);
  assert.equal(snapResumeStyleValue(1.17, name), name.default);
  assert.equal(snapResumeStyleValue(1.12, name), 1.12);
  assert.equal(snapResumeStyleValue(0.5, name), 0.5);
  assert.equal(snapResumeStyleValue(1.13, name, { currentValue: 1.12 }), name.default);
  assert.equal(
    snapResumeStyleValue(1.12, name, { currentValue: name.default }),
    name.default,
    "pointer hysteresis keeps the snapped value instead of toggling at the boundary",
  );
  assert.equal(snapResumeStyleValue(1.1, name, { currentValue: name.default }), 1.1);
  assert.equal(snapResumeStyleValue(0.51, name, { currentValue: 0.5, keyboard: true }), 0.51);
  assert.equal(
    snapResumeStyleValue(1.16, name, { currentValue: 1.17, keyboard: true }),
    name.default,
  );
  assert.equal(snapResumeStyleValue(1.17, name, { currentValue: 1.16, keyboard: true }), 1.17);

  const width = RESUME_STYLE_LIMITS.pageWidth;
  assert.equal(snapResumeStyleValue(842, width), width.default);
  assert.equal(snapResumeStyleValue(830, width), 830);

  const nameSize = RESUME_STYLE_LIMITS.fontSize.name;
  assert.equal(snapResumeStyleValue(35, nameSize), nameSize.default);
  assert.equal(snapResumeStyleValue(33, nameSize), 33);
  assert.equal(quantizeResumeStyleValue(36.4, nameSize), 36);

  assert.equal(quantizeResumeStyleValue(1.154, name), 1.15);
  assert.equal(quantizeResumeStyleValue(0.5000001, name), 0.5);
  assert.equal(quantizeResumeStyleValue(841, width), 840);
  assert.equal(quantizeResumeStyleValue(843, width), 844);
  assert.equal(isResumeStyleValueAtDefault(name.default + 1e-9, name), true);
  assert.equal(isResumeStyleValueAtDefault(name.default + 0.01, name), false);
  assert.equal(resumeStyleValuesEqual(1.5, 1.5000001), true);

  assert.equal(
    snapResumeStyleValue(1.12, name, {
      currentValue: name.default + 1e-9,
      snapRadius: 0.02,
      releaseRadius: 0.04,
    }),
    name.default,
    "floating-point default values still keep pointer hysteresis",
  );
  assert.equal(
    snapResumeStyleValue(1.1, name, {
      currentValue: name.default,
      snapRadius: 0.02,
      releaseRadius: 0.04,
    }),
    1.1,
  );
});

test("resume style equality compares normalized values with tolerance", () => {
  const first = createDefaultResumeStyle();
  const second = {
    ...first,
    lineHeight: { ...first.lineHeight, body: first.lineHeight.body + 1e-9 },
    fontSize: { ...first.fontSize, body: first.fontSize.body + 1e-9 },
  };
  assert.equal(resumeStylesEqual(first, second), true);
  second.lineHeight.body += 0.01;
  assert.equal(resumeStylesEqual(first, second), false);

  const differentFont = {
    ...first,
    fontFamily: { ...first.fontFamily, zh: "Songti SC" },
  };
  assert.equal(resumeStylesEqual(first, differentFont), false);

  const differentSize = {
    ...first,
    fontSize: { ...first.fontSize, list: first.fontSize.list + 1 },
  };
  assert.equal(resumeStylesEqual(first, differentSize), false);
});

test("resume style YAML updates one block without reformatting the resume", () => {
  const source = `metadata:
  name: Test

# keep this comment
sections:
  - title: 教育
    items:
      - 内容

closing:
  text: 感谢阅读。
`;
  const style = createDefaultResumeStyle();
  style.pageWidth = 880;
  style.lineHeight.body = 1.9;
  style.fontFamily.zh = "Kaiti SC";
  style.fontFamily.en = "Georgia";
  style.fontSize.name = 40;
  style.fontSize.list = 17;

  const updated = updateResumeStyleYaml(source, style);
  assert.ok(updated.startsWith(source.trimEnd()));
  assert.ok(updated.includes("# keep this comment"));
  assert.equal(updated.match(/^style:/gm)?.length, 1);
  assert.equal(updated.includes("editorSide"), false);
  assert.ok(updated.includes("  fontFamily:"));
  assert.ok(updated.includes("  fontSize:"));
  const parsed = tryParseResumeNextYaml(updated);
  assert.equal(parsed.ok, true, parsed.ok ? "" : parsed.errors.join("\n"));
  assert.deepEqual(parsed.data.style, style);

  const changed = updateResumeStyleYaml(updated, { ...style, pageWidth: 900 });
  assert.equal(changed.match(/^style:/gm)?.length, 1);
  assert.equal(changed.includes("pageWidth: 880"), false);
  const changedParsed = tryParseResumeNextYaml(changed);
  assert.equal(changedParsed.ok, true);
  assert.equal(changedParsed.data.style.pageWidth, 900);

  const variables = buildResumeStyleVariables(style);
  assert.equal(variables["--resume-page-width"], "880px");
  assert.equal(variables["--resume-lh-body"], "1.9");
  assert.equal(variables["--resume-lh-list"], "1.75");
  assert.equal(variables["--resume-font-zh"], quoteCssFontFamily("Kaiti SC"));
  assert.equal(variables["--resume-font-en"], quoteCssFontFamily("Georgia"));
  assert.equal(variables["--resume-font-generic"], "serif");
  assert.equal(variables["--resume-fs-name"], "40px");
  assert.equal(variables["--resume-fs-list"], "17px");
  assert.equal(variables["--resume-fs-body"], "16px");
});

test("resume fonts use concrete family names with fixed system fallbacks", () => {
  assert.ok(RESUME_FONT_PRESETS.zh.includes("PingFang SC"));
  assert.ok(RESUME_FONT_PRESETS.en.includes("Helvetica Neue"));
  for (const key of ["zh", "en"]) {
    for (const family of RESUME_FONT_PRESETS[key]) {
      const option = createResumeFontOption(family, "preset");
      assert.ok(option, `${family} should create a font option`);
      assert.equal(option.id, family);
      assert.equal(option.family, family);
      assert.equal(option.source, "preset");
    }
  }

  assert.equal(classifyResumeFontCategory("PingFang SC"), "sans-serif");
  assert.equal(classifyResumeFontCategory("Songti SC"), "serif");
  assert.equal(classifyResumeFontCategory("Kaiti SC"), "handwriting");
  assert.equal(classifyResumeFontCategory("FangSong"), "serif");
  assert.equal(classifyResumeFontCategory("SimHei"), "sans-serif");
  assert.equal(classifyResumeFontCategory("STXihei"), "sans-serif");
  assert.equal(classifyResumeFontCategory("FandolHei"), "sans-serif");
  assert.equal(classifyResumeFontCategory("LXGW WenKai"), "handwriting");
  assert.equal(classifyResumeFontCategory("PianPian SC"), "handwriting");
  assert.equal(classifyResumeFontCategory("FZYaoTi"), "display");
  assert.equal(classifyResumeFontCategory("FandolFang"), "serif");
  assert.equal(classifyResumeFontCategory("Inconsolata"), "monospace");
  assert.equal(classifyResumeFontCategory("Iosevka"), "monospace");
  assert.equal(classifyResumeFontCategory("Maple Mono NF CN"), "monospace");
  assert.equal(classifyResumeFontCategory("Georgia"), "serif");
  assert.equal(classifyResumeFontCategory("Avenir Next"), "sans-serif");
  assert.equal(classifyResumeFontCategory("Baskerville"), "serif");
  assert.equal(classifyResumeFontCategory("Arial Unicode MS"), "sans-serif");
  assert.equal(classifyResumeFontCategory("Fira Sans"), "sans-serif");
  assert.equal(classifyResumeFontCategory("Monotype Corsiva"), "handwriting");
  assert.equal(classifyResumeFontCategory("SignPainter"), "handwriting");
  assert.equal(classifyResumeFontCategory("Noto Sans Inscriptional Pahlavi"), "sans-serif");
  assert.equal(classifyResumeFontCategory("Hannotate SC"), "handwriting");
  assert.equal(classifyResumeFontCategory("Baoli SC"), "display");
  assert.equal(classifyResumeFontCategory("Bodoni Ornaments"), "display");
  assert.equal(classifyResumeFontCategory("Apple SD Gothic Neo"), "sans-serif");
  assert.equal(classifyResumeFontCategory("AppleMyungjo"), "serif");

  assert.equal(classifyResumeFontScript("PingFang SC"), "zh");
  assert.equal(classifyResumeFontScript("GB18030 Bitmap"), "zh");
  assert.equal(classifyResumeFontScript("LXGW WenKai"), "zh");
  assert.equal(classifyResumeFontScript("Source Han Sans SC"), "zh");
  assert.equal(classifyResumeFontScript("Source Han Sans JP"), "other");
  assert.equal(classifyResumeFontScript("Noto Sans CJK SC"), "zh");
  assert.equal(classifyResumeFontScript("Noto Sans CJK JP"), "other");
  assert.equal(classifyResumeFontScript("Hiragino Sans GB"), "zh");
  assert.equal(classifyResumeFontScript("Hiragino Sans"), "other");
  assert.equal(classifyResumeFontScript("Apple SD Gothic Neo"), "other");
  assert.equal(classifyResumeFontScript("AppleMyungjo"), "other");
  assert.equal(classifyResumeFontScript("Yu Gothic"), "other");
  assert.equal(classifyResumeFontScript("Malgun Gothic"), "other");
  assert.equal(classifyResumeFontScript("Helvetica Neue"), "en");
  assert.equal(classifyResumeFontScript("SignPainter"), "en");
  assert.equal(classifyResumeFontScript("Noto Sans Devanagari"), "other");
  assert.equal(classifyResumeFontScript("KufiStandardGK"), "other");
  assert.equal(classifyResumeFontScript("Wingdings"), "other");

  assert.equal(getResumeFontFallback("PingFang SC"), "sans-serif");
  assert.equal(getResumeFontFallback("Kaiti SC"), "serif");
  assert.equal(getResumeFontFallback("JetBrainsMono NF"), "monospace");
  assert.equal(getResumeFontFallback("Bodoni Ornaments"), "sans-serif");
  assert.equal(buildResumeFontStack("Helvetica Neue"), '"Helvetica Neue", sans-serif');
  assert.equal(buildResumeFontStack("Songti SC"), '"Songti SC", serif');
  assert.equal(buildResumeFontStack("JetBrainsMono NF"), '"JetBrainsMono NF", monospace');
  assert.equal(buildResumeFontStack("sans-serif"), "sans-serif");
  assert.equal(buildResumeFontStack(""), "sans-serif");
  assert.equal(quoteCssFontFamily('Foo "Bar"'), '"Foo \\"Bar\\""');
});

test("resume fonts deduplicate and classify installed families", () => {
  const options = collectResumeFontOptions([
    { family: "JetBrainsMono NF" },
    { family: "Maple Mono NF CN" },
    { family: "maple mono nf cn" },
    { family: ".Hidden System Font" },
    { family: "\u202d.\u202cArial Hebrew Desk Interface" },
    { family: "   " },
    {},
  ]);
  assert.deepEqual(
    options.map((option) => option.family),
    ["JetBrainsMono NF", "Maple Mono NF CN"],
  );
  assert.equal(
    options.every((option) => option.source === "installed"),
    true,
  );
  assert.equal(options[0].category, "monospace");
  assert.equal(options[0].script, "en");
  assert.equal(options[1].script, "zh");
});

test("resume fonts accept arbitrary concrete families without legacy aliases", () => {
  const custom = normalizeResumeStyle({
    fontFamily: { zh: "LXGW WenKai", en: "JetBrainsMono NF" },
  });
  assert.deepEqual(custom.fontFamily, { zh: "LXGW WenKai", en: "JetBrainsMono NF" });

  const invalid = normalizeResumeStyle({
    fontFamily: { zh: "fangsong", en: "system-serif" },
  });
  assert.deepEqual(invalid.fontFamily, { zh: "PingFang SC", en: "Helvetica Neue" });

  const malformed = normalizeResumeStyle({
    fontFamily: { zh: " ", en: "A".repeat(121) },
  });
  assert.deepEqual(malformed.fontFamily, { zh: "PingFang SC", en: "Helvetica Neue" });

  const generic = normalizeResumeStyle({
    fontFamily: { zh: "sans-serif", en: "monospace" },
  });
  assert.deepEqual(generic.fontFamily, { zh: "PingFang SC", en: "Helvetica Neue" });

  assert.equal(isValidResumeFontFamily("Helvetica Neue"), true);
  assert.equal(isValidResumeFontFamily("sans-serif"), false);
  assert.equal(isValidResumeFontFamily("system-ui"), false);
  assert.equal(isValidResumeFontFamily("FangSong"), true);
  assert.equal(parseResumeFontFamily("FangSong"), "FangSong");
  assert.equal(parseResumeFontFamily("fangsong"), null);
  assert.equal(parseResumeFontFamily("system-serif"), null);
  assert.equal(parseResumeFontFamily("sans-serif"), null);
  assert.equal(parseResumeFontFamily("serif"), null);

  const legacy = tryParseResumeNextYaml(`metadata:
  name: 张三
sections: []
style:
  fontFamily:
    zh: fangsong
    en: system-serif
`);
  assert.equal(legacy.ok, false);
  assert.match(
    legacy.ok ? "" : legacy.errors.join("\n"),
    /style\.fontFamily\.zh must be a concrete font family name/,
  );

  const parsed = tryParseResumeNextYaml(`metadata:
  name: 张三
sections: []
style:
  fontFamily:
    zh: "Songti SC"
    en: "JetBrainsMono NF"
`);
  assert.equal(parsed.ok, true, parsed.ok ? "" : parsed.errors.join("\n"));
  assert.deepEqual(parsed.data.style.fontFamily, {
    zh: "Songti SC",
    en: "JetBrainsMono NF",
  });

  const variables = buildResumeStyleVariables({
    ...createDefaultResumeStyle(),
    fontFamily: { zh: "Maple Mono NF CN", en: "JetBrainsMono NF" },
  });
  assert.equal(variables["--resume-font-en"], '"JetBrainsMono NF"');
  assert.equal(variables["--resume-font-zh"], '"Maple Mono NF CN"');
  assert.equal(variables["--resume-font-generic"], "monospace");
});

function buildStatisticsTestPdf() {
  const objects = new Map([
    [1, "<< /Type /Catalog /Pages 2 0 R >>"],
    [2, "<< /Type /Pages /Kids [3 0 R] /Count 1 >>"],
    [
      3,
      "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R /F2 5 0 R /F3 6 0 R >> /XObject << /Im1 14 0 R >> >> /Contents 15 0 R >>",
    ],
    [
      4,
      "<< /Type /Font /Subtype /Type0 /BaseFont /AAAAAA+TestCID /Encoding /Identity-H /DescendantFonts [7 0 R] >>",
    ],
    [
      5,
      "<< /Type /Font /Subtype /Type3 /CharProcs << /g1 10 0 R /g2 11 0 R >> /Encoding << /Type /Encoding /Differences [0 /g1 /g2] >> /FirstChar 0 /LastChar 1 /Widths [1000 1000] /FontDescriptor 12 0 R >>",
    ],
    [
      6,
      "<< /Type /Font /Subtype /TrueType /BaseFont /CCCCCC+Body /FirstChar 32 /LastChar 126 /FontDescriptor 8 0 R >>",
    ],
    [
      7,
      "<< /Type /Font /Subtype /CIDFontType2 /BaseFont /AAAAAA+TestCID /FontDescriptor 9 0 R /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> >>",
    ],
    [8, "<< /Type /FontDescriptor /FontName /CCCCCC+Body /FontFile2 13 0 R >>"],
    [9, "<< /Type /FontDescriptor /FontName /AAAAAA+TestCID /FontFile2 16 0 R >>"],
    [10, createTestPdfStream("", "g".repeat(200))],
    [11, createTestPdfStream("", "h".repeat(300))],
    [12, "<< /Type /FontDescriptor /FontName /BBBBBB+FakeBold >>"],
    [13, createTestPdfStream("", "f".repeat(400))],
    [
      14,
      createTestPdfStream(
        "/Type /XObject /Subtype /Image /Width 1 /Height 1 /ColorSpace /DeviceGray /BitsPerComponent 8",
        "0123456789",
      ),
    ],
    [15, createTestPdfStream("", "0 0 16 16 re S")],
    [16, createTestPdfStream("", "c".repeat(500))],
  ]);
  const chunks = [Buffer.from("%PDF-1.4\n", "latin1")];
  const offsets = new Map();
  let length = chunks[0].length;
  const maxId = Math.max(...objects.keys());
  for (let id = 1; id <= maxId; id += 1) {
    const body = objects.get(id);
    if (!body) continue;
    offsets.set(id, length);
    const chunk = Buffer.from(`${id} 0 obj\n${body}\nendobj\n`, "latin1");
    chunks.push(chunk);
    length += chunk.length;
  }
  const xrefOffset = length;
  const xrefLines = [`xref\n0 ${maxId + 1}\n`, "0000000000 65535 f \n"];
  for (let id = 1; id <= maxId; id += 1) {
    const offset = offsets.get(id) ?? 0;
    xrefLines.push(`${String(offset).padStart(10, "0")} 00000 n \n`);
  }
  xrefLines.push(
    `trailer\n<< /Size ${maxId + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`,
  );
  chunks.push(Buffer.from(xrefLines.join(""), "latin1"));
  return Buffer.concat(chunks);
}

function createTestPdfStream(extraDictionary, data) {
  const dictionary = extraDictionary ? `${extraDictionary} ` : "";
  return `<< ${dictionary}/Length ${Buffer.byteLength(data, "latin1")} >>\nstream\n${data}\nendstream`;
}

function buildSfntBuffer(tags, version = "\u0000\u0001\u0000\u0000", options = {}) {
  const os2Offset = options.os2Weight === undefined ? null : 128;
  const bytes = new Uint8Array(os2Offset === null ? 12 + tags.length * 16 : os2Offset + 6);
  for (let index = 0; index < 4; index += 1) {
    bytes[index] = version.charCodeAt(index);
  }
  const view = new DataView(bytes.buffer);
  view.setUint16(4, tags.length);
  tags.forEach((tag, index) => {
    const offset = 12 + index * 16;
    for (let charIndex = 0; charIndex < 4; charIndex += 1) {
      bytes[offset + charIndex] = tag.charCodeAt(charIndex);
    }
    if (tag === "OS/2" && os2Offset !== null) {
      view.setUint32(offset + 8, os2Offset);
      view.setUint32(offset + 12, 6);
    }
  });
  if (os2Offset !== null) view.setUint16(os2Offset + 4, options.os2Weight);
  return bytes.buffer;
}

test("font signatures detect TrueType, CFF, variable, and bitmap outlines", () => {
  const truetype = parseSfntSignature(buildSfntBuffer(["OS/2", "cmap", "glyf", "loca"]));
  assert.equal(truetype.hasTrueTypeOutlines, true);
  assert.equal(truetype.hasCff, false);
  assert.equal(truetype.hasVariable, false);

  const cff = parseSfntSignature(buildSfntBuffer(["OS/2", "CFF ", "cmap"], "OTTO"));
  assert.equal(cff.hasCff, true);
  assert.equal(cff.hasTrueTypeOutlines, false);

  const variable = parseSfntSignature(buildSfntBuffer(["OS/2", "fvar", "glyf", "loca"]));
  assert.equal(variable.hasVariable, true);
  assert.equal(variable.hasTrueTypeOutlines, true);

  const bitmap = parseSfntSignature(buildSfntBuffer(["EBLC", "EBDT"]));
  assert.equal(bitmap.hasBitmap, true);
  assert.equal(bitmap.hasTrueTypeOutlines, false);

  const mislabeledBold = parseSfntSignature(
    buildSfntBuffer(["OS/2", "glyf"], undefined, { os2Weight: 400 }),
  );
  assert.equal(mislabeledBold.facesParsed, 1);
  assert.equal(mislabeledBold.facesWithWeight, 1);
  assert.deepEqual(mislabeledBold.faceWeights, [400]);
});

test("font inspection predicts Type 3 risks from outline and bold metadata", () => {
  const truetype = {
    hasCff: false,
    hasVariable: false,
    hasTrueTypeOutlines: true,
    hasBitmap: false,
  };
  const cff = { hasCff: true, hasVariable: false, hasTrueTypeOutlines: false, hasBitmap: false };
  const variable = {
    hasCff: false,
    hasVariable: true,
    hasTrueTypeOutlines: true,
    hasBitmap: false,
  };

  const safe = buildResumeFontInspection({
    family: "Georgia",
    faces: [
      { family: "Georgia", style: "Regular" },
      { family: "Georgia", style: "Bold" },
    ],
    signatures: [truetype],
  });
  assert.equal(safe.safeForPdf, true);
  assert.equal(safe.badge, "PDF 友好");
  assert.deepEqual(safe.riskTags, ["TrueType", "含粗体"]);

  const cffWithoutBold = buildResumeFontInspection({
    family: "PingFang SC",
    faces: [{ family: "PingFang SC", style: "Regular" }],
    signatures: [cff],
  });
  assert.equal(cffWithoutBold.safeForPdf, false);
  assert.equal(cffWithoutBold.badge, "Type 3 风险");
  assert.deepEqual(cffWithoutBold.risks, ["cff", "no-bold"]);
  assert.deepEqual(cffWithoutBold.riskTags, ["CFF", "无粗体"]);
  assert.match(cffWithoutBold.summary, /Type 3/);

  const noBold = buildResumeFontInspection({
    family: "Arial Unicode MS",
    faces: [{ family: "Arial Unicode MS", style: "Regular" }],
    signatures: [truetype],
  });
  assert.equal(noBold.safeForPdf, false);
  assert.deepEqual(noBold.risks, ["no-bold"]);

  const variableFont = buildResumeFontInspection({
    family: "Maple Mono",
    faces: [
      { family: "Maple Mono", style: "Regular" },
      { family: "Maple Mono", style: "Bold" },
    ],
    signatures: [variable],
  });
  assert.equal(variableFont.safeForPdf, false);
  assert.deepEqual(variableFont.risks, ["variable"]);

  const cssMapped = buildResumeFontInspection({
    family: "Kaiti SC",
    faces: [{ family: "Kaiti SC", style: "Regular" }],
    signatures: [truetype],
  });
  assert.equal(cssMapped.safeForPdf, true);

  const mappedYuanti = buildResumeFontInspection({
    family: "Yuanti SC",
    faces: [
      { family: "Yuanti SC", style: "Regular" },
      { family: "Yuanti SC", style: "Bold" },
    ],
    signatures: [
      {
        ...truetype,
        facesParsed: 6,
        facesWithWeight: 6,
        faceWeights: [400, 400, 400, 400, 400, 400],
      },
    ],
  });
  assert.equal(mappedYuanti.safeForPdf, true);

  const mislabeledBold = buildResumeFontInspection({
    family: "Example Rounded",
    faces: [
      { family: "Example Rounded", style: "Regular" },
      { family: "Example Rounded", style: "Bold" },
    ],
    signatures: [
      {
        ...truetype,
        facesParsed: 6,
        facesWithWeight: 6,
        faceWeights: [400, 400, 400, 400, 400, 400],
      },
    ],
  });
  assert.equal(mislabeledBold.safeForPdf, false);
  assert.deepEqual(mislabeledBold.risks, ["no-bold"]);
  assert.equal(mislabeledBold.badge, "Type 3 风险");

  const cssMappedMislabeledBold = buildResumeFontInspection({
    family: "Kaiti SC",
    faces: [{ family: "Kaiti SC", style: "Bold" }],
    signatures: [
      {
        ...truetype,
        facesParsed: 6,
        facesWithWeight: 6,
        faceWeights: [400, 400, 400, 400, 400, 400],
      },
    ],
  });
  assert.equal(cssMappedMislabeledBold.safeForPdf, true);

  const unknown = buildResumeFontInspection({
    family: "Mystery Font",
    faces: [{ family: "Mystery Font", style: "Bold" }],
    signatures: [],
  });
  assert.equal(unknown.safeForPdf, false);
  assert.equal(unknown.badge, "无法检测");
  assert.deepEqual(unknown.risks, ["unknown"]);
});

test("PDF risk filtering hides risky and pending installed fonts but keeps uninspected presets", () => {
  const safeInspection = buildResumeFontInspection({
    family: "Georgia",
    faces: [
      { family: "Georgia", style: "Regular" },
      { family: "Georgia", style: "Bold" },
    ],
    signatures: [
      {
        hasCff: false,
        hasVariable: false,
        hasTrueTypeOutlines: true,
        hasBitmap: false,
      },
    ],
  });
  const riskyInspection = buildResumeFontInspection({
    family: "PingFang SC",
    faces: [{ family: "PingFang SC", style: "Regular" }],
    signatures: [
      { hasCff: true, hasVariable: false, hasTrueTypeOutlines: false, hasBitmap: false },
    ],
  });
  const inspections = new Map([
    ["georgia", safeInspection],
    ["pingfang sc", riskyInspection],
  ]);
  const options = [
    { family: "Georgia", source: "installed" },
    { family: "PingFang SC", source: "installed" },
    { family: "Pending Local", source: "installed" },
    { family: "Preset Only", source: "preset" },
    { family: "PingFang SC", source: "preset" },
  ];

  assert.deepEqual(
    filterResumeFontOptionsByPdfSafety(options, inspections).map((option) => [
      option.family,
      option.source,
    ]),
    [
      ["Georgia", "installed"],
      ["Preset Only", "preset"],
    ],
  );
});

test("resume font cache round-trips families and validated PDF inspections", () => {
  const signature = {
    hasCff: false,
    hasVariable: false,
    hasTrueTypeOutlines: true,
    hasBitmap: false,
  };
  const georgia = buildResumeFontInspection({
    family: "Georgia",
    faces: [
      { family: "Georgia", style: "Regular" },
      { family: "Georgia", style: "Bold" },
    ],
    signatures: [signature],
  });
  const arial = buildResumeFontInspection({
    family: "Arial",
    faces: [{ family: "Arial", style: "Regular" }],
    signatures: [signature],
  });
  const raw = stringifyResumeFontCache({
    families: ["Georgia", "georgia", " Arial ", "", "A".repeat(121)],
    inspections: [georgia, arial, { family: "Arial", safeForPdf: true }],
  });
  assert.equal(JSON.parse(raw).version, 2);
  const parsed = parseResumeFontCache(raw);
  assert.ok(parsed);
  assert.deepEqual(parsed.families, ["Georgia", "Arial"]);
  assert.equal(parsed.inspections.length, 2);
  assert.equal(parsed.inspections[0].family, "Georgia");
  assert.equal(parsed.inspections[1].safeForPdf, false);

  assert.equal(parseResumeFontCache("{not json"), null);
  assert.equal(
    parseResumeFontCache(JSON.stringify({ version: 1, families: ["Georgia"], inspections: [] })),
    null,
  );
  assert.equal(
    parseResumeFontCache(
      JSON.stringify({ version: 1, families: ["Georgia"], inspections: [georgia] }),
    ),
    null,
  );
  assert.equal(parseResumeFontInspection({ family: "Georgia", safeForPdf: true }), null);
});

test("PDF statistics count fonts, Type 3 glyph data, images, and embedded font data", () => {
  const stats = analyzePdfBytes(buildStatisticsTestPdf(), { source: "fixture.pdf" });

  assert.equal(stats.source, "fixture.pdf");
  assert.equal(stats.pages, 1);
  assert.equal(stats.fonts.total, 3);
  assert.equal(stats.fonts.fontObjects, 4);
  assert.deepEqual(Object.fromEntries(stats.fonts.byType.map((item) => [item.type, item.count])), {
    "CID TrueType": 1,
    "Type 3": 1,
    TrueType: 1,
  });
  assert.equal(stats.type3.detected, true);
  assert.equal(stats.type3.count, 1);
  assert.deepEqual(
    stats.type3.fonts.map((font) => ({ name: font.name, count: font.count })),
    [{ name: "FakeBold", count: 1 }],
  );
  assert.ok(stats.type3.relatedBytes > 500);
  assert.ok(stats.type3.ratio > 0);
  assert.equal(stats.images.count, 1);
  assert.ok(stats.images.bytes > 10);
  assert.equal(stats.fonts.embedded.count, 2);
  assert.ok(stats.fonts.embedded.bytes > 900);
  const plainOutput = formatPdfStatistics([stats], { color: false });
  assert.match(plainOutput, /Type 3: 1/);
  assert.equal(plainOutput.includes("\x1b["), false);
  assert.equal(formatPdfStatistics([stats], { color: true }).includes("\x1b["), true);
});

test("PDF statistics CLI reports Type 3 without returning a failure status", async (context) => {
  const directory = await mkdtemp(join(tmpdir(), "sealed-pdf-stats-"));
  context.after(() => rm(directory, { recursive: true, force: true }));
  const pdfPath = join(directory, "type3.pdf");
  await writeFile(pdfPath, buildStatisticsTestPdf());
  const cliPath = fileURLToPath(new URL("./cli.js", import.meta.url));

  const result = spawnSync(process.execPath, [cliPath, "pdf-stats", "--json", pdfPath], {
    cwd: process.cwd(),
    encoding: "utf8",
  });

  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stderr, "");
  const output = JSON.parse(result.stdout);
  assert.equal(output.version, 1);
  assert.equal(output.documents[0].type3.count, 1);

  const coloredResult = spawnSync(process.execPath, [cliPath, "pdf-stats", "--color", pdfPath], {
    cwd: process.cwd(),
    encoding: "utf8",
  });
  assert.equal(coloredResult.status, 0, coloredResult.stderr);
  assert.equal(coloredResult.stdout.includes("\x1b["), true);
});

test("PDF statistics decrypt published resume PDFs without writing plaintext files", async (context) => {
  const directory = await mkdtemp(join(tmpdir(), "sealed-pdf-stats-published-"));
  context.after(() => rm(directory, { recursive: true, force: true }));
  const keyringPath = join(directory, "keys.json");
  await createOrUpdateKey(keyringPath, "resume");
  const key = (await loadKeyring(keyringPath)).get("resume");
  const pdf = buildStatisticsTestPdf();
  const resumeArtifact = {
    artifactId: "resume-pdf-stats",
    buildId: "resume-pdf-stats-build",
    keyId: "resume",
  };
  const sealed = await sealResumePdfBuffers({
    pdfs: { original: pdf, card: pdf, a4: pdf },
    key,
    resumeArtifact,
  });
  await publishResumePdfArtifacts({
    projectRoot: directory,
    outDir: null,
    artifact: sealed.artifact,
    files: sealed.files,
    metadataText: sealed.metadataText,
  });
  await writeProjectFile(directory, RESUME_ARTIFACT_FILE, `${JSON.stringify(resumeArtifact)}\n`);

  const documents = await analyzePublishedResumePdfs({
    projectRoot: directory,
    keyringPath,
  });

  assert.deepEqual(
    documents.map((document) => [document.source, document.type3.count]),
    [
      ["original", 1],
      ["card", 1],
      ["a4", 1],
    ],
  );
  const published = await collectFiles(join(directory, RESUME_PDF_PUBLIC_DIRECTORY));
  assert.ok(published.length > 0);
  assert.equal(
    published.some((path) => path.endsWith(".pdf")),
    false,
  );
});

test("Next-Resume metadata maps to header contacts with the site icon keys", () => {
  const parsed = tryParseResumeNextYaml(`metadata:
  name: 张三
  age: 20
  phone: "+86 123 4567 8900"
  email: zhangsan@example.com
  github: ZhangSan
  blog: zhangsan.dev
sections: []
`);

  assert.equal(parsed.ok, true, parsed.ok ? "" : parsed.errors.join("\n"));
  assert.equal(parsed.data.metadata.photo, undefined);
  assert.deepEqual(buildResumeMetadataItems(parsed.data.metadata), [
    { key: "age", icon: "user", label: "20岁" },
    { key: "phone", icon: "phone", label: "+86 123 4567 8900" },
    {
      key: "email",
      icon: "mail",
      label: "zhangsan@example.com",
      href: "mailto:zhangsan@example.com",
    },
    {
      key: "github",
      icon: "github",
      label: "github.com/ZhangSan",
      href: "https://github.com/ZhangSan",
    },
    {
      key: "blog",
      icon: "globe",
      label: "zhangsan.dev",
      href: "https://zhangsan.dev",
    },
  ]);

  const urlVariant = tryParseResumeNextYaml(`metadata:
  name: Test
  github: https://github.com/example-user
  blog: https://example.test/notes
sections: []
`);
  assert.equal(urlVariant.ok, true, urlVariant.ok ? "" : urlVariant.errors.join("\n"));
  assert.deepEqual(buildResumeMetadataItems(urlVariant.data.metadata), [
    {
      key: "github",
      icon: "github",
      label: "github.com/example-user",
      href: "https://github.com/example-user",
    },
    {
      key: "blog",
      icon: "globe",
      label: "https://example.test/notes",
      href: "https://example.test/notes",
    },
  ]);
});

test("certificates.yaml keeps profile, certificates, and footer separate from resume", () => {
  const baseYaml = `encrypted:
  id: resume

profile:
  name: Test
  role: Engineer
certificates: []
footer: {}
`;
  const parsed = tryParseResumeYaml(baseYaml);
  assert.equal(parsed.ok, true, parsed.ok ? "" : parsed.errors.join("\n"));
  assert.equal(parsed.data.profile.name, "Test");
  assert.equal("sections" in parsed.data, false);
  assert.equal("next" in parsed.data, false);

  const legacySections = tryParseResumeYaml(`${baseYaml}\nsections: []\n`);
  assert.equal(legacySections.ok, false);
  assert.ok(legacySections.errors.some((error) => /sections is not a supported field/.test(error)));

  const inlineNext = tryParseResumeYaml(`${baseYaml}
next:
  metadata:
    name: Test
  sections: []
`);
  assert.equal(inlineNext.ok, false);
  assert.ok(inlineNext.errors.some((error) => /content\/resume\.yaml/.test(error)));

  const profileLinks = baseYaml.replace(
    "  role: Engineer",
    `  role: Engineer
  links:
    - icon: lucide:mail
      label: demo@example.com
      href: mailto:demo@example.com`,
  );
  const validLink = tryParseResumeYaml(profileLinks);
  assert.equal(validLink.ok, true, validLink.ok ? "" : validLink.errors.join("\n"));
  assert.equal(validLink.data.profile.links[0].icon, "lucide:mail");

  const legacyLink = tryParseResumeYaml(profileLinks.replace("icon: lucide:mail", "icon: mail"));
  assert.equal(legacyLink.ok, false);
  assert.ok(legacyLink.errors.some((error) => /Iconify icon ID/.test(error)));
});

test("resume rejects legacy syntax, unsafe images, invalid icons, and inline HTML", () => {
  const baseYaml = `metadata:
  name: Test
sections:
  - title: 教育
    entries:
      - title: 大学
        items:
          - 内容
`;
  assert.equal(tryParseResumeNextYaml(baseYaml).ok, true);

  const rejectedCases = [
    [
      baseYaml.replace(
        "metadata:\n  name: Test",
        "encrypted:\n  id: resume\n\nmetadata:\n  name: Test",
      ),
      /encrypted is not a supported field/,
    ],
    [
      baseYaml.replace("sections:", "profile:\n  name: Test\n\nsections:"),
      /profile is not a supported field/,
    ],
    [baseYaml.replace("    entries:", "    experience:"), /experience is not a supported field/],
    [
      baseYaml.replace(
        "      - title: 大学",
        "      - title: 大学\n        highlights:\n          - 旧字段",
      ),
      /highlights is not a supported field/,
    ],
    [baseYaml.replace("          - 内容", "          - - 嵌套列表"), /must be text or a mapping/],
    [
      baseYaml.replace("  - title: 教育", "  - title: 教育\n    description: <b>不安全的 HTML</b>"),
      /cannot contain HTML tags/,
    ],
    [baseYaml.replace("  - title: 教育", "  - title: 教育\n    icon: ti-users"), /Iconify icon ID/],
    [
      baseYaml.replace("  - title: 教育", "  - title: 教育\n    description: <icon mdi:kubernetes"),
      /invalid inline icon/,
    ],
    [
      baseYaml.replace("  - title: 教育", "  - title: 教育\n    description: <icon kubernetes>"),
      /invalid inline icon/,
    ],
    [
      baseYaml.replace(
        "  - title: 教育",
        "  - title: 教育\n    description: <icon mdi:kubernetes></icon>",
      ),
      /cannot contain HTML tags/,
    ],
    [
      baseYaml.replace("  name: Test", "  name: Test <icon mdi:kubernetes>"),
      /cannot contain HTML tags/,
    ],
    [
      baseYaml.replace(
        "    entries:\n      - title: 大学\n        items:\n          - 内容",
        "    entries: []\n    items: []",
      ),
      /cannot use both entries and items/,
    ],
    [
      baseYaml.replace("  name: Test", "  name: Test\n  age: unknown"),
      /metadata\.age must be an integer/,
    ],
    [
      baseYaml.replace("  name: Test", '  name: Test\n  age: "20"'),
      /metadata\.age must be an integer/,
    ],
    [
      baseYaml.replace("  name: Test", "  name: Test\n  photo: https://example.test/a.png"),
      /must use an assets\/resume\/images\/\.\.\. path/,
    ],
    [
      baseYaml.replace("  name: Test", "  name: Test\n  photo: none"),
      /must use an assets\/resume\/images\/\.\.\. path/,
    ],
    [
      baseYaml.replace("  name: Test", "  name: Test\n  photo: assets/resume/images/../escape.png"),
      /must use an assets\/resume\/images\/\.\.\. path/,
    ],
    [
      baseYaml.replace("  name: Test", "  name: Test\n  photo: /assets/resume/images/avatar.png"),
      /must use an assets\/resume\/images\/\.\.\. path/,
    ],
    [
      baseYaml.replace("  name: Test", "  name: Test\n  photo: ./assets/resume/images/avatar.png"),
      /must use an assets\/resume\/images\/\.\.\. path/,
    ],
    [
      baseYaml.replace("  name: Test", "  name: Test\n  github: javascript:alert(1)"),
      /metadata\.github must be a GitHub handle/,
    ],
    [
      baseYaml.replace("        items:\n          - 内容", "        url: javascript:alert(1)"),
      /must use http or https/,
    ],
    [
      baseYaml.replace("          - 内容", "          - label: 分组"),
      /children is required when label is used/,
    ],
    [
      baseYaml.replace(
        "          - 内容",
        "          - label: 分组\n            text: 内容\n            children:\n              - 子项",
      ),
      /cannot use both text and label/,
    ],
    [
      baseYaml.replace(
        "          - 内容",
        "          - text: 内容\n            children:\n              - 子项",
      ),
      /children can only be used with label/,
    ],
    [baseYaml.replace("  name: Test", "  age: 20"), /metadata\.name is required/],
  ];

  for (const [source, expected] of rejectedCases) {
    const parsed = tryParseResumeNextYaml(source);
    assert.equal(parsed.ok, false);
    assert.ok(
      parsed.errors.some((error) => expected.test(error)),
      parsed.errors.join("\n"),
    );
  }
});

test("resume-next environment placeholders resolve and are strict when enabled", () => {
  const source = `metadata:
  name: Test
  phone: \${PHONE}
sections: []
`;
  assert.deepEqual(collectResumeEnvVariableNames(source), ["PHONE"]);

  const strictMissing = tryParseResumeNextYaml(source, undefined, {
    env: {},
    strictEnv: true,
  });
  assert.equal(strictMissing.ok, false);
  assert.ok(
    strictMissing.errors.some((error) => /Missing environment variable\(s\): PHONE/.test(error)),
  );

  const preview = tryParseResumeNextYaml(source, undefined, {
    env: {},
    strictEnv: false,
  });
  assert.equal(preview.ok, true);
  assert.equal(preview.data.metadata.phone, `\${PHONE}`);

  const resolved = tryParseResumeNextYaml(source, undefined, {
    env: { PHONE: "+86 123 4567 8900" },
    strictEnv: true,
  });
  assert.equal(resolved.ok, true);
  assert.equal(resolved.data.metadata.phone, "+86 123 4567 8900");
});

test("resume payloads require data-URL images inside the next-resume section", () => {
  const valid = {
    version: 2,
    data: {
      profile: { name: "Test", role: "Engineer" },
      certificates: [],
      footer: {},
      next: {
        metadata: { name: "Test", photo: "data:image/png;base64,AA==" },
        sections: [],
      },
    },
  };
  assert.ok(parseResumePayloadWithIcons(valid));

  const invalid = structuredClone(valid);
  invalid.data.next.metadata.photo = "https://example.test/a.png";
  assert.equal(parseResumePayloadWithIcons(invalid), null);
});

test("resume preparation rejects images with invalid file signatures", async (context) => {
  const projectRoot = await mkdtemp(join(tmpdir(), "sealed-resume-invalid-"));
  context.after(() => rm(projectRoot, { recursive: true, force: true }));
  await writeProjectFile(
    projectRoot,
    "content/certificates.yaml",
    `encrypted:
  id: resume
profile:
  name: Test
  role: Engineer
  avatar: assets/resume/images/fake.png
`,
  );
  await writeProjectFile(projectRoot, "content/assets/resume/images/fake.png", "not an image");
  await assert.rejects(
    () =>
      prepareSealedContent({
        projectRoot,
        keyringPath: ".sealed/keys.json",
        autoGenerateKeys: true,
      }),
    /signature does not match/,
  );
});

test("YAML comment shortcut comments, uncomments, and keeps the selection aligned", () => {
  const source = "metadata:\n  name: 张三\n  role: DevOps\n";
  const start = source.indexOf("  name");
  const end = source.indexOf("\n", source.indexOf("  role"));
  const commented = toggleYamlComment(source, start, end);
  assert.equal(commented.value, "metadata:\n  # name: 张三\n  # role: DevOps\n");
  assert.equal(commented.selectionStart, start);
  assert.equal(
    commented.value.slice(commented.selectionStart, commented.selectionEnd),
    "  # name: 张三\n  # role: DevOps",
  );

  const restored = toggleYamlComment(
    commented.value,
    commented.selectionStart,
    commented.selectionEnd,
  );
  assert.equal(restored.value, source);
  assert.equal(
    restored.value.slice(restored.selectionStart, restored.selectionEnd),
    "  name: 张三\n  role: DevOps",
  );

  const cursor = toggleYamlComment("  title: 项目\n", 5, 5);
  assert.equal(cursor.value, "  # title: 项目\n");
  assert.equal(cursor.selectionStart, 7);
  assert.equal(cursor.selectionEnd, 7);
});

test("YAML Tab and Shift+Tab indent and outdent selected lines", () => {
  const collapsed = indentYamlSelection("a\nb", 3, 3);
  assert.equal(collapsed.value, "a\nb  ");
  assert.equal(collapsed.selectionStart, 5);
  assert.equal(collapsed.selectionEnd, 5);

  const singleLine = indentYamlSelection("a\nb", 2, 3);
  assert.equal(singleLine.value, "a\n  b");
  assert.equal(singleLine.value.slice(singleLine.selectionStart, singleLine.selectionEnd), "b");

  const multipleLines = indentYamlSelection("a\nb", 0, 3);
  assert.equal(multipleLines.value, "  a\n  b");
  assert.equal(
    multipleLines.value.slice(multipleLines.selectionStart, multipleLines.selectionEnd),
    "a\n  b",
  );

  const beforeNextLine = indentYamlSelection("a\nb", 0, 2);
  assert.equal(beforeNextLine.value, "  a\nb");
  assert.equal(
    beforeNextLine.value.slice(beforeNextLine.selectionStart, beforeNextLine.selectionEnd),
    "a\n",
  );

  const outdented = indentYamlSelection("  a\n    b", 0, 9, true);
  assert.equal(outdented.value, "a\n  b");
  assert.equal(outdented.value.slice(outdented.selectionStart, outdented.selectionEnd), "a\n  b");

  const cursorOutdent = indentYamlSelection("    title", 6, 6, true);
  assert.equal(cursorOutdent.value, "  title");
  assert.equal(cursorOutdent.selectionStart, 4);
  assert.equal(cursorOutdent.selectionEnd, 4);

  const tabOutdent = indentYamlSelection("\titem", 5, 5, true);
  assert.equal(tabOutdent.value, "item");
  assert.equal(tabOutdent.selectionStart, 4);

  const noop = indentYamlSelection("item", 1, 3, true);
  assert.equal(noop.value, "item");
  assert.equal(noop.selectionStart, 1);
  assert.equal(noop.selectionEnd, 3);
});

test("content watcher detects atomic rename replacements", async () => {
  const root = await mkdtemp(join(tmpdir(), "sealed-watch-"));
  const file = join(root, "resume.yaml");
  const temporary = join(root, "resume.yaml.tmp");
  let calls = 0;
  const close = watchContentTree(
    root,
    () => {
      calls += 1;
    },
    40,
  );

  try {
    await writeFile(file, "first", "utf8");
    await new Promise((resolve) => setTimeout(resolve, 90));
    await writeFile(temporary, "second", "utf8");
    await rename(temporary, file);
    for (let attempt = 0; attempt < 50 && calls === 0; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    assert.ok(calls > 0, "atomic rename replacement should trigger the content watcher");
  } finally {
    close();
    await rm(root, { recursive: true, force: true });
  }
});

test("bento certificate layout fills every row for 0-200 certificates", () => {
  for (let count = 0; count <= 200; count += 1) {
    const layout = buildResumeBentoLayout(count);
    assert.equal(layout.length, count);
    assert.equal(
      layout.every((placement, index) => placement.index === index),
      true,
    );

    const occupied = new Set();
    let maxRow = 0;
    for (const placement of layout) {
      assert.ok(placement.colStart >= 1);
      assert.ok(placement.colSpan >= 1);
      assert.ok(placement.rowStart >= 1);
      assert.ok(placement.rowSpan >= 1);
      assert.ok(placement.colStart + placement.colSpan - 1 <= 12);
      maxRow = Math.max(maxRow, placement.rowStart + placement.rowSpan - 1);

      for (let row = placement.rowStart; row < placement.rowStart + placement.rowSpan; row += 1) {
        for (
          let column = placement.colStart;
          column < placement.colStart + placement.colSpan;
          column += 1
        ) {
          const cell = `${row}:${column}`;
          assert.equal(occupied.has(cell), false, `overlap at ${cell} for ${count} certificates`);
          occupied.add(cell);
        }
      }
    }

    for (let row = 1; row <= maxRow; row += 1) {
      for (let column = 1; column <= 12; column += 1) {
        assert.equal(
          occupied.has(`${row}:${column}`),
          true,
          `hole at row ${row}, column ${column} for ${count} certificates`,
        );
      }
    }
  }

  const five = buildResumeBentoLayout(5);
  assert.equal(five[0].colStart, 1);
  assert.equal(five[0].colSpan, 6);
  assert.equal(five[0].rowSpan, 2);
  assert.equal(five[1].colSpan, 3);
  assert.equal(five[4].rowStart, 2);

  const ten = buildResumeBentoLayout(10);
  assert.equal(ten[5].colStart, 7);
  assert.equal(ten[5].colSpan, 6);
  assert.equal(ten[5].rowSpan, 2);

  const oneRemainder = buildResumeBentoLayout(6);
  assert.deepEqual(
    {
      colStart: oneRemainder[5].colStart,
      colSpan: oneRemainder[5].colSpan,
      rowStart: oneRemainder[5].rowStart,
      rowSpan: oneRemainder[5].rowSpan,
      contain: oneRemainder[5].contain,
    },
    { colStart: 1, colSpan: 12, rowStart: 3, rowSpan: 2, contain: true },
  );
});

test("encrypted Markdown conversion supports typed blocks and rejects unsafe MDX", () => {
  const image = `data:image/png;base64,${TINY_PNG_BASE64}`;
  const resolveImage = (url) => {
    if (/^(?:https?:)?\/\//i.test(url)) {
      throw new Error("remote images are not supported");
    }
    return image;
  };
  const payload = convertMarkdownDocument({
    body: `# Heading

:::info[Title]
Content with **bold** and [link](https://example.com).
:::

:::tab[One]{group=demo default}
First
:::

:::tab[Two]{group=demo}
Second
:::

:::details[Open]{defaultOpen}
Inside
:::

| A | B |
| - | - |
| 1 | 2 |

![pixel](./pixel.png)
`,
    sourceLabel: "test.mdx",
    resolveLink: (href) => href,
    resolveImage,
  });

  assert.equal(payload.version, 1);
  assert.deepEqual(
    payload.toc.map((item) => item.title),
    ["Heading"],
  );
  assert.ok(payload.blocks.some((block) => block.type === "callout"));
  const tabs = payload.blocks.find((block) => block.type === "tabs");
  assert.equal(tabs.items.length, 2);
  assert.equal(tabs.defaultValue, "one");
  const accordion = payload.blocks.find((block) => block.type === "accordion");
  assert.equal(accordion.items[0].defaultOpen, true);
  const table = payload.blocks.find((block) => block.type === "table");
  assert.equal(table.rows[0][0][0].value, "1");
  assert.ok(JSON.stringify(payload).includes(image));

  const rejected = [
    ["<Callout>Hello</Callout>", /MDX/],
    ["<div>raw</div>", /Raw HTML|MDX/],
    [":::note\nContent\n:::", /Unsupported directive/],
    ["import X from './x'\n\nBody", /MDX imports/],
    ["![remote](https://example.com/a.png)", /remote images are not supported/],
  ];
  for (const [body, expected] of rejected) {
    assert.throws(
      () =>
        convertMarkdownDocument({
          body,
          sourceLabel: "test.mdx",
          resolveLink: (href) => href,
          resolveImage,
        }),
      expected,
      body,
    );
  }
});

const TINY_PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Z7ZsAAAAASUVORK5CYII=";
const TEST_ICON_BODY = '<path fill="currentColor" d="M0 0h24v24H0z"/>';
const TEST_ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">${TEST_ICON_BODY}</svg>`;

function createIconifyFetch() {
  return async () =>
    new Response(TEST_ICON_SVG, {
      status: 200,
      headers: { "Content-Type": "image/svg+xml" },
    });
}

async function decryptResumePayload(projectRoot, page, keys) {
  const envelope = new Uint8Array(
    await readFile(join(projectRoot, "public", page.ciphertextUrl.slice(1))),
  );
  const plaintext = await decryptPageBytes(envelope, keys.get("resume"), {
    pageId: page.artifactId,
    buildId: page.buildId,
  });
  return JSON.parse(new TextDecoder().decode(plaintext));
}

async function writeProjectFile(projectRoot, relativePath, content) {
  const path = join(projectRoot, relativePath);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, content);
}

function collectHrefs(value, result = []) {
  if (Array.isArray(value)) {
    for (const item of value) collectHrefs(item, result);
    return result;
  }
  if (!value || typeof value !== "object") return result;
  if (typeof value.href === "string") result.push(value.href);
  for (const child of Object.values(value)) collectHrefs(child, result);
  return result;
}

async function collectFiles(directory) {
  const result = [];
  const entries = await readdir(directory, { withFileTypes: true });
  for (const entry of entries) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) result.push(...(await collectFiles(path)));
    else result.push(path);
  }
  return result;
}

function findBytes(haystack, needle) {
  outer: for (let index = 0; index <= haystack.length - needle.length; index += 1) {
    for (let offset = 0; offset < needle.length; offset += 1) {
      if (haystack[index + offset] !== needle[offset]) continue outer;
    }
    return index;
  }
  return -1;
}
