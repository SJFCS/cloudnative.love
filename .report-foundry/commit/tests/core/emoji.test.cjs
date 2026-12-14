"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");

const policy = require("../../policy.cjs");
const {
  allTypeEmojis,
  emojiValues,
  leadingEmoji,
  typeEmoji,
  typeEmojis,
} = require("../../core/emoji.cjs");

test("normalizes string and array emoji configuration", () => {
  assert.deepEqual(emojiValues("🔧"), ["🔧"]);
  assert.deepEqual(emojiValues(["🔧", "🎉", "🔧", ""]), ["🔧", "🎉"]);
});

test("chore exposes a primary emoji plus its accepted alternate", () => {
  assert.equal(typeEmoji(policy, "chore"), "🔧");
  assert.deepEqual(typeEmojis(policy, "chore"), ["🔧", "🎉"]);
  assert.ok(allTypeEmojis(policy).includes("🎉"));
  assert.equal(leadingEmoji("🎉 bump to v0.1.1", typeEmojis(policy, "chore")), "🎉");
  assert.equal(leadingEmoji("🎉bump to v0.1.1", typeEmojis(policy, "chore")), "");
});
