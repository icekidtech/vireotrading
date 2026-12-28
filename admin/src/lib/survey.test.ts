import { describe, expect, it } from "vitest";
import { QUESTIONS as ASKED } from "../../../frontend/src/lib/survey";
import { QUESTIONS } from "./survey";

describe("survey results", () => {
  it("know every question and choice the product asks", () => {
    const shape = (id: string, type: string, title: string, options: string[]) => ({ id, type, title, options });
    expect(QUESTIONS.map((q) => shape(q.id, q.type, q.title, q.type === "scale" ? [] : (q.options ?? []).map(([, label]) => label)))).toEqual(
      ASKED.map((q) => shape(q.id, q.type, q.title, "options" in q ? q.options.map((o) => o.label) : [])),
    );
  });
});
