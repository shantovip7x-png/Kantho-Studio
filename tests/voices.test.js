import assert from "node:assert/strict";
import { test } from "node:test";
import {
  countWords,
  estimateDurationSeconds,
  formatTimecode,
} from "../src/lib/voices.ts";

test("word counting handles empty text and repeated whitespace", () => {
  assert.equal(countWords(" \n\t "), 0);
  assert.equal(countWords("এক   দুই\nতিন"), 3);
});

test("duration estimate is zero for empty input and based on word count", () => {
  assert.equal(estimateDurationSeconds(""), 0);
  assert.equal(estimateDurationSeconds("এক দুই তিন চার পাঁচ"), 2);
});

test("timecode handles invalid values and rounds down to tenths", () => {
  assert.equal(formatTimecode(-1), "00:00.0");
  assert.equal(formatTimecode(Number.NaN), "00:00.0");
  assert.equal(formatTimecode(65.89), "01:05.8");
});
