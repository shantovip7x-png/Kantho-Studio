import assert from "node:assert/strict";
import { test } from "node:test";
import { resolvePort, validateGeminiConfig } from "../server.ts";

test("Gemini API key is required for startup", () => {
  assert.throws(
    () => validateGeminiConfig({} ),
    /GEMINI_API_KEY is required/
  );
  assert.throws(
    () => validateGeminiConfig({ GEMINI_API_KEY: "   " }),
    /GEMINI_API_KEY is required/
  );
  assert.equal(
    validateGeminiConfig({ GEMINI_API_KEY: "  test-key  " }),
    "test-key"
  );
});

test("PORT accepts only a valid TCP port", () => {
  assert.equal(resolvePort({}), 3000);
  assert.equal(resolvePort({ PORT: "8080" }), 8080);

  for (const value of ["abc", "0", "65536", "-1", "3.5"]) {
    assert.throws(
      () => resolvePort({ PORT: value }),
      /PORT must be an integer/
    );
  }
});
