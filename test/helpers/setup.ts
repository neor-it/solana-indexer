import fs from "node:fs";

import { afterEach } from "vitest";
import { sampleIdl } from "./sample-idl.js";
import { applyBaseEnv } from "./test-env.js";

applyBaseEnv();
fs.writeFileSync("/tmp/indexer-test-idl.json", JSON.stringify(sampleIdl));

afterEach(() => {
  applyBaseEnv();
  fs.writeFileSync("/tmp/indexer-test-idl.json", JSON.stringify(sampleIdl));
});
