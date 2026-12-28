import { assert, it } from "@effect/vitest";
import type { StudioProblemReportInput } from "@t3tools/contracts";
import * as GitHubCredentials from "@t3tools/source-control-github/server/GitHubCredentials";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Redacted from "effect/Redacted";
import { HttpClient, HttpClientResponse } from "effect/http";

import * as StudioProblemReports from "./StudioProblemReports.ts";

interface Recorded {
  readonly path: string;
  readonly authorization: string | undefined;
  readonly body: Record<string, unknown>;
}

const API = "https://api.github.com/repos/cmlarsen/stark";
const RAW = "https://raw.githubusercontent.com/cmlarsen/stark/c0ffee";
const ISSUE = { number: 7, html_url: "https://github.com/cmlarsen/stark/issues/7" };
const ANSWERS: Record<string, unknown> = {
  "/git/blobs": { sha: "blob" },
  "/git/trees": { sha: "tree" },
  "/git/commits": { sha: "c0ffee" },
  "/git/refs": { ref: "refs/issue-files/c0ffee" },
  "/issues": ISSUE,
};
const input: StudioProblemReportInput = {
  title: "The slicer stops",
  body: "At 40%",
  tackle: true,
  files: [
    { name: "Screen shot (1).png", data: "cG5n" },
    { name: "base.step", data: "c3RlcA==" },
  ],
};

/** Files `report` with GitHub refusing the paths in `refusals`. */
const run = (
  report: StudioProblemReportInput,
  options: { readonly refusals?: Record<string, number>; readonly signedIn?: boolean } = {},
) => {
  const requests: Array<Recorded> = [];
  const http = Layer.succeed(
    HttpClient.HttpClient,
    HttpClient.make((request) =>
      Effect.sync(() => {
        const path = request.url.slice(API.length);
        const text =
          request.body._tag === "Uint8Array" ? new TextDecoder().decode(request.body.body) : "{}";
        requests.push({
          path,
          authorization: request.headers.authorization,
          body: JSON.parse(text) as Record<string, unknown>,
        });
        const status = options.refusals?.[path] ?? 201;
        return HttpClientResponse.fromWeb(
          request,
          new Response(JSON.stringify(status === 201 ? ANSWERS[path] : {}), { status }),
        );
      }),
    ),
  );
  const credentials = Layer.mock(GitHubCredentials.GitHubCredentials)({
    get: (host) =>
      options.signedIn === false
        ? Effect.fail(new GitHubCredentials.GitHubNotSignedInError({ host }))
        : Effect.succeed({
            host,
            token: Redacted.make("gho_person"),
            source: "settings" as const,
            fingerprint: "",
          }),
  });
  return StudioProblemReports.StudioProblemReports.pipe(
    Effect.flatMap((reports) => reports.file(report)),
    Effect.result,
    Effect.map((result) => ({ result, requests })),
    Effect.provide(
      StudioProblemReports.layer.pipe(Layer.provide(http), Layer.provide(credentials)),
    ),
  );
};

it.describe("StudioProblemReports", () => {
  it.effect("files the issue with its image shown, its model linked and the tackle label", () =>
    Effect.gen(function* () {
      const { result, requests } = yield* run(input);
      assert.deepStrictEqual(result._tag === "Success" ? result.success : null, {
        number: 7,
        url: ISSUE.html_url,
        filesAttached: true,
      });
      assert.deepStrictEqual(
        requests.map(({ path }) => path),
        ["/git/blobs", "/git/blobs", "/git/trees", "/git/commits", "/git/refs", "/issues"],
      );
      assert.isTrue(requests.every((entry) => entry.authorization === "Bearer gho_person"));
      assert.deepStrictEqual(requests[0]?.body, { content: "cG5n", encoding: "base64" });
      // The commit is public: without an author GitHub writes the person's own.
      assert.deepNestedInclude(requests[3]?.body, { "author.name": "Stark" });
      assert.deepStrictEqual(requests[4]?.body, {
        ref: "refs/issue-files/c0ffee",
        sha: "c0ffee",
      });
      assert.deepStrictEqual(requests[5]?.body, {
        title: "The slicer stops",
        body: `At 40%\n\n![1-Screen-shot-1-.png](${RAW}/1-Screen-shot-1-.png)\n\n[2-base.step](${RAW}/2-base.step)`,
        labels: ["tackle"],
      });
    }),
  );

  it.effect("files the issue alone with no files and no label", () =>
    Effect.gen(function* () {
      const { requests } = yield* run({ ...input, files: [], tackle: false });
      assert.deepStrictEqual(
        requests.map(({ path, body }) => [path, body]),
        [["/issues", { title: "The slicer stops", body: "At 40%", labels: [] }]],
      );
    }),
  );

  it.effect("files without the files for an account that cannot write, and says so", () =>
    Effect.gen(function* () {
      const { result, requests } = yield* run(input, { refusals: { "/git/blobs": 404 } });
      assert.isTrue(result._tag === "Success" && !result.success.filesAttached);
      assert.strictEqual(requests.at(-1)?.body.body, "At 40%");
    }),
  );

  it.effect("files nothing when the files fail for another reason", () =>
    Effect.gen(function* () {
      const { result, requests } = yield* run(input, { refusals: { "/git/trees": 502 } });
      assert.strictEqual(result._tag === "Failure" ? result.failure.failure : null, "github");
      assert.isFalse(requests.some(({ path }) => path === "/issues"));
    }),
  );

  it.effect("asks for a sign-in with no credential, or one GitHub refuses", () =>
    Effect.gen(function* () {
      const none = yield* run(input, { signedIn: false });
      assert.strictEqual(
        none.result._tag === "Failure" ? none.result.failure.failure : null,
        "sign-in",
      );
      assert.lengthOf(none.requests, 0);
      const expired = yield* run(input, { refusals: { "/git/blobs": 401 } });
      assert.strictEqual(
        expired.result._tag === "Failure" ? expired.result.failure.failure : null,
        "sign-in",
      );
    }),
  );
});
