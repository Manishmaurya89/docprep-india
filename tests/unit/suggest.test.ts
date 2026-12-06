import { describe, expect, it } from "vitest";
import { TOOLS } from "@/lib/tools/registry";
import { suggestTools } from "@/lib/tools/suggest";

const accepting = (format: string) =>
  TOOLS.filter((tool) => tool.accepts.includes(format))
    .map((tool) => tool.slug)
    .sort();

describe("tools suggested for files dropped on the home page", () => {
  it("offers every tool that opens a photo, most common jobs first", () => {
    const result = suggestTools(["jpeg"]);
    expect(result).toMatchObject({ kind: "image", count: 1, oneAtATime: false });
    if (!("tools" in result)) throw new Error("expected tools");
    expect(result.tools[0]).toBe("compress-image");
    expect([...result.tools].sort()).toEqual(accepting("JPEG"));
    expect(suggestTools(["png"])).toEqual(result);
    expect(suggestTools(["webp"])).toEqual(result);
  });

  it("offers every tool that opens a PDF", () => {
    const result = suggestTools(["pdf"]);
    if (!("tools" in result)) throw new Error("expected tools");
    expect(result.tools[0]).toBe("compress-pdf");
    expect([...result.tools].sort()).toEqual(accepting("PDF"));
  });

  it("offers the tools that take several files for several files", () => {
    expect(suggestTools(["jpeg", "png", "webp"])).toEqual({ kind: "image", count: 3, tools: ["images-to-pdf", "batch-compress-images"], oneAtATime: true });
    // Two photos are often the two sides of a card, or a photo and a signature.
    expect(suggestTools(["jpeg", "jpeg"])).toEqual({ kind: "image", count: 2, tools: ["id-card-front-back", "join-photo-signature", "images-to-pdf", "batch-compress-images"], oneAtATime: true });
    expect(suggestTools(["pdf", "pdf"])).toEqual({ kind: "pdf", count: 2, tools: ["merge-pdf"], oneAtATime: true });
  });

  it("offers iPhone HEIC photos and other pictures every photo tool, Convert image first", () => {
    const result = suggestTools(["heic"]);
    if (!("tools" in result)) throw new Error("expected tools");
    expect(result.tools[0]).toBe("convert-image");
    // Remove hidden details needs the original file, which these are turned into a copy of.
    expect(result.tools).not.toContain("remove-metadata");
    expect([...result.tools].sort()).toEqual(accepting("HEIC"));
    for (const format of ["avif", "gif", "bmp", "tiff", "svg"] as const) expect(suggestTools([format])).toEqual(result);
    expect(suggestTools(["jpeg", "heic"])).toEqual({ kind: "image", count: 2, tools: ["id-card-front-back", "join-photo-signature", "images-to-pdf", "batch-compress-images"], oneAtATime: true });
  });

  it("explains files it cannot use", () => {
    expect(suggestTools(["jpeg", "unknown"])).toEqual({ problem: "unsupported", index: 1, format: "unknown" });
    expect(suggestTools(["unknown"])).toEqual({ problem: "unsupported", index: 0, format: "unknown" });
    expect(suggestTools(["jpeg", "pdf"])).toEqual({ problem: "mixed" });
    expect(suggestTools([])).toEqual({ problem: "empty" });
  });
});
