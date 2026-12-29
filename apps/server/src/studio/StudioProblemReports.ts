/**
 * Files a problem report as an issue on Stark's tracker, as the person's own GitHub account. GitHub
 * has no way to attach a file to an issue, so the files go in a commit of their own under
 * `refs/issue-files/`, which no clone fetches, and the issue links them by that commit.
 */
import {
  StudioProblemReportError,
  type StudioProblemReportInput,
  type StudioProblemReportResult,
} from "@t3tools/contracts";
import * as GitHubCredentials from "@t3tools/source-control-github/server/GitHubCredentials";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";
import { HttpClient, HttpClientRequest, HttpClientResponse } from "effect/http";

const REPOSITORY = "cmlarsen/stark";
const API_URL = `https://api.github.com/repos/${REPOSITORY}`;
const FILES_URL = `https://raw.githubusercontent.com/${REPOSITORY}`;
/** Queues the issue for the agents that work on Stark. */
const TACKLE_LABEL = "tackle";
/** Named here so the public commit does not carry the person's own name and email. */
const FILE_AUTHOR = { name: "Stark", email: "t3code@users.noreply.github.com" };
/** Long enough for a full set of files on a home connection. */
const REQUEST_TIMEOUT = "60 seconds";

const Sha = Schema.Struct({ sha: Schema.String });
const CreatedRef = Schema.Struct({ ref: Schema.String });
const CreatedIssue = Schema.Struct({ number: Schema.Number, html_url: Schema.String });

const IMAGE_NAME = /\.(png|jpe?g|gif|webp)$/i;

/** Safe in a URL and in the issue's Markdown, and numbered so two files never share one. */
const storedName = (name: string, index: number) =>
  `${index + 1}-${name.replace(/[^A-Za-z0-9._-]+/g, "-").slice(-80)}`;

const refused = (status: number) => {
  switch (status) {
    case 401:
      return new StudioProblemReportError({
        failure: "sign-in",
        message: "Cannot file issue. GitHub sign-in has expired.",
      });
    case 403:
    case 404:
      return new StudioProblemReportError({
        failure: "no-access",
        message: "Cannot file issue. The GitHub account does not have access.",
      });
    default:
      return new StudioProblemReportError({
        failure: "github",
        message: `Cannot file issue. GitHub returned error ${status}.`,
      });
  }
};

const unreachable = () =>
  new StudioProblemReportError({
    failure: "github",
    message: "Cannot file issue. GitHub could not be reached.",
  });

export class StudioProblemReports extends Context.Service<
  StudioProblemReports,
  {
    /**
     * Files the issue. An account that may not write to the repository still files it, without the
     * files; any other failure sending them files nothing.
     */
    readonly file: (
      input: StudioProblemReportInput,
    ) => Effect.Effect<StudioProblemReportResult, StudioProblemReportError>;
  }
>()("t3/studio/StudioProblemReports") {}

const make = Effect.gen(function* () {
  const httpClient = yield* HttpClient.HttpClient;
  const credentials = yield* GitHubCredentials.GitHubCredentials;

  const post = <A, I>(
    token: string,
    path: string,
    body: unknown,
    schema: Schema.Codec<A, I>,
  ): Effect.Effect<A, StudioProblemReportError> =>
    HttpClientRequest.post(`${API_URL}${path}`).pipe(
      HttpClientRequest.accept("application/vnd.github+json"),
      HttpClientRequest.setHeader("user-agent", "Stark"),
      HttpClientRequest.bearerToken(token),
      HttpClientRequest.bodyJsonUnsafe(body),
      httpClient.execute,
      Effect.mapError(unreachable),
      Effect.flatMap((response) =>
        response.status >= 200 && response.status < 300
          ? HttpClientResponse.schemaBodyJson(schema)(response).pipe(Effect.mapError(unreachable))
          : Effect.fail(refused(response.status)),
      ),
      Effect.timeoutOrElse({
        duration: REQUEST_TIMEOUT,
        orElse: () => Effect.fail(unreachable()),
      }),
    );

  /** Puts the files on GitHub and answers the Markdown that shows or links each. */
  const sendFiles = Effect.fn("StudioProblemReports.sendFiles")(function* (
    token: string,
    files: StudioProblemReportInput["files"],
  ) {
    const entries = yield* Effect.forEach(
      files,
      (file, index) =>
        post(token, "/git/blobs", { content: file.data, encoding: "base64" }, Sha).pipe(
          Effect.map(({ sha }) => ({
            path: storedName(file.name, index),
            mode: "100644",
            type: "blob",
            sha,
          })),
        ),
      { concurrency: 3 },
    );
    const tree = yield* post(token, "/git/trees", { tree: entries }, Sha);
    const commit = yield* post(
      token,
      "/git/commits",
      { message: "Issue files", tree: tree.sha, parents: [], author: FILE_AUTHOR },
      Sha,
    );
    yield* post(
      token,
      "/git/refs",
      { ref: `refs/issue-files/${commit.sha}`, sha: commit.sha },
      CreatedRef,
    );
    return entries.map(({ path }) => {
      const link = `[${path}](${FILES_URL}/${commit.sha}/${path})`;
      return IMAGE_NAME.test(path) ? `!${link}` : link;
    });
  });

  return StudioProblemReports.of({
    file: Effect.fn("StudioProblemReports.file")(function* (input) {
      const credential = yield* credentials.get("github.com").pipe(
        Effect.mapError(
          () =>
            new StudioProblemReportError({
              failure: "sign-in",
              message: "Cannot file issue. GitHub sign-in is required.",
            }),
        ),
      );
      const token = Redacted.value(credential.token);
      const attached =
        input.files.length === 0
          ? []
          : yield* sendFiles(token, input.files).pipe(
              Effect.catchIf(
                (error) => error.failure === "no-access",
                () => Effect.succeed<Array<string>>([]),
              ),
            );
      const issue = yield* post(
        token,
        "/issues",
        {
          title: input.title,
          body: [input.body, ...attached].join("\n\n"),
          labels: input.tackle ? [TACKLE_LABEL] : [],
        },
        CreatedIssue,
      );
      return {
        number: issue.number,
        url: issue.html_url,
        filesAttached: attached.length === input.files.length,
      };
    }),
  });
});

export const layer = Layer.effect(StudioProblemReports, make);
