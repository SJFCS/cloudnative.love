import assert from "node:assert/strict";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { prepareSealedContent, SEALED_MANIFEST_FILE, STAGED_CONTENT_DIR } from "./content.js";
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
import { printContentShareLinks } from "./site.js";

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
