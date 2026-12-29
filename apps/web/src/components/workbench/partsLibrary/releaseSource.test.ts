import { describe, expect, it } from "vite-plus/test";

import { releaseSource } from "./releaseSource";

const ID = "50ce79d2-273a-5822-95bb-f57a14b83b1d";
const found = (script: string) => ({
  root: "/work/arm",
  model: { id: ID, name: "servo_bracket", script, kind: "Part", updated: null } as const,
});
const from = (file: string, script: string | null = "parts/servo_bracket.py") =>
  releaseSource("/work/arm", file, {
    byId: () => (script === null ? undefined : found(script)),
    byScript: (_, asked) => (asked === script ? found(script) : undefined),
  });

describe("releaseSource", () => {
  const made = { script: "parts/servo_bracket.py", model: "servo_bracket", title: "Servo bracket" };
  it("takes a part's script, from its view or from the STEP it writes", () => {
    expect(from(ID)).toMatchObject(made);
    expect(from("parts/servo_bracket.step")).toMatchObject(made);
  });

  it("takes a STEP with no script as itself", () => {
    expect(from("parts/imported/motor.STP", null)).toMatchObject({
      script: "parts/imported/motor.STP",
      model: "",
      title: "Motor",
    });
  });

  it.each([
    ["a library part", ID, "parts/library/lib_motor.py"],
    ["a library part's STEP", "parts/library/lib_motor.0123456789ab.step", null],
    ["a drawing", "parts/servo_bracket_drawing.pdf", null],
    ["a STEP outside the project", "/else/motor.step", null],
    ["a view with no known model", ID, null],
  ])("leaves out %s", (_, file, script) => expect(from(file, script)).toBeNull());
});
