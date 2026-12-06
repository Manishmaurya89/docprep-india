import { PDFArray, PDFDocument, PDFRawStream, decodePDFRawStream, degrees } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { fieldLabel, fromUserSpace, isWinAnsi, markOrigin, textLineOrigin } from "@/lib/file-processing/pdf/fill-layout";
import { fillPdf, readFormFields } from "@/lib/file-processing/pdf/operations";
import { type PageFrame, toUserSpace } from "@/lib/file-processing/pdf/sign-layout";

/** A one-page A4 form: a name box, an agree tick box and a state list. */
async function makeForm(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 842]);
  const form = doc.getForm();
  const name = form.createTextField("applicant[0].Name[0]");
  name.setMaxLength(40);
  name.addToPage(page, { x: 100, y: 700, width: 200, height: 20 });
  form.createCheckBox("agree").addToPage(page, { x: 100, y: 650, width: 12, height: 12 });
  const state = form.createDropdown("state");
  state.addOptions(["Bihar", "Kerala", "Punjab"]);
  state.addToPage(page, { x: 100, y: 600, width: 120, height: 20 });
  return doc.save();
}

function lastContent(doc: PDFDocument, pageIndex = 0): string {
  const contents = doc.getPage(pageIndex).node.Contents() as PDFArray;
  const last = doc.context.lookup(contents.get(contents.size() - 1)) as PDFRawStream;
  return new TextDecoder().decode(decodePDFRawStream(last).decode());
}

describe("fill layout", () => {
  it("knows which text the standard fonts can write", () => {
    expect(isWinAnsi("Ramesh Kumar, 12/05/1990 – café €")).toBe(true);
    expect(isWinAnsi("Line one\nLine two")).toBe(true);
    expect(isWinAnsi("राम")).toBe(false);
    expect(isWinAnsi("₹ 500")).toBe(false);
  });

  it("turns user space back into shares of the shown page, for every rotation", () => {
    for (const rotation of [0, 90, 180, 270] as const) {
      const frame: PageFrame = { x: 10, y: 20, width: 600, height: 800, rotation };
      for (const [u, v] of [[0.1, 0.2], [0.75, 0.5], [0, 1]] as const) {
        const point = toUserSpace(frame, u, v);
        const back = fromUserSpace(frame, point.x, point.y);
        expect(back.u).toBeCloseTo(u);
        expect(back.v).toBeCloseTo(v);
      }
    }
  });

  it("puts the first baseline one ascent below the top, upright on turned pages", () => {
    const frame: PageFrame = { x: 0, y: 0, width: 600, height: 800, rotation: 0 };
    const first = textLineOrigin(frame, { x: 0.1, y: 0.1, size: 20 }, 0);
    expect(first.x).toBe(60);
    expect(first.y).toBeCloseTo(800 - 80 - 18.6);
    expect(first.rotate).toBe(0);
    expect(textLineOrigin(frame, { x: 0.1, y: 0.1, size: 20 }, 1).y).toBeCloseTo(800 - 80 - 18.6 - 24);
    const turned: PageFrame = { ...frame, rotation: 90 };
    expect(textLineOrigin(turned, { x: 0, y: 0, size: 12 }, 0).rotate).toBe(90);
    expect(markOrigin(frame, { x: 0.5, y: 0.5, size: 14 })).toEqual({ x: 300, y: 400, scale: 14, rotate: 0 });
  });

  it("shortens long field names", () => {
    expect(fieldLabel("form1[0].Page1[0].Applicant_Name[0]")).toBe("Applicant Name");
    expect(fieldLabel("Text1")).toBe("Text1");
  });
});

describe("readFormFields", () => {
  it("lists the fields with their kind, choices and place on the page", async () => {
    const fields = await readFormFields(await makeForm());
    expect(fields.map((field) => [field.name, field.label, field.kind])).toEqual([
      ["applicant[0].Name[0]", "Name", "text"],
      ["agree", "agree", "checkbox"],
      ["state", "state", "dropdown"],
    ]);
    expect(fields[0]!.maxLength).toBe(40);
    expect(fields[2]!.options).toEqual(["Bihar", "Kerala", "Punjab"]);
    const box = fields[0]!.widgets[0]!;
    expect(box.page).toBe(0);
    expect(box.x).toBeCloseTo(100 / 595);
    expect(box.y).toBeCloseTo((842 - 720) / 842);
    expect(box.width).toBeCloseTo(200 / 595);
  });

  it("finds nothing in a PDF without a form", async () => {
    const doc = await PDFDocument.create();
    doc.addPage();
    expect(await readFormFields(await doc.save())).toEqual([]);
  });
});

describe("fillPdf", () => {
  it("fills fields, and can lock them as plain page content", async () => {
    const bytes = await makeForm();
    const filled = await fillPdf(bytes, { fields: { "applicant[0].Name[0]": "Asha Verma", agree: true, state: "Kerala" }, items: [], flatten: false });
    const form = (await PDFDocument.load(filled.bytes)).getForm();
    expect(form.getTextField("applicant[0].Name[0]").getText()).toBe("Asha Verma");
    expect(form.getCheckBox("agree").isChecked()).toBe(true);
    expect(form.getDropdown("state").getSelected()).toEqual(["Kerala"]);

    const locked = await fillPdf(bytes, { fields: { "applicant[0].Name[0]": "Asha Verma" }, items: [], flatten: true });
    expect((await PDFDocument.load(locked.bytes)).getForm().getFields()).toEqual([]);
  });

  it("refuses Hindi in a form field, naming the field", async () => {
    await expect(fillPdf(await makeForm(), { fields: { "applicant[0].Name[0]": "आशा" }, items: [], flatten: false })).rejects.toMatchObject({
      code: "invalid-option",
      message: expect.stringContaining("Name"),
    });
  });

  it("writes text as real text, line by line, and draws ticks", async () => {
    const doc = await PDFDocument.create();
    doc.addPage([400, 600]);
    const out = await fillPdf(await doc.save(), {
      fields: {},
      items: [
        { id: 1, page: 0, kind: "text", x: 0.1, y: 0.1, size: 12, text: "Asha\nDelhi", color: "black" },
        { id: 2, page: 0, kind: "tick", x: 0.5, y: 0.5, size: 14, text: "", color: "blue" },
      ],
      flatten: false,
    });
    const ops = lastContent(await PDFDocument.load(out.bytes));
    expect(ops.match(/ Tj/g)).toHaveLength(2);
    expect(ops).toMatch(/\nS\n/); // the tick is stroked
  });

  it("draws text upright on a turned page", async () => {
    const doc = await PDFDocument.create();
    doc.addPage([400, 600]).setRotation(degrees(90));
    const out = await fillPdf(await doc.save(), { fields: {}, items: [{ id: 1, page: 0, kind: "text", x: 0.1, y: 0.1, size: 12, text: "Hi", color: "black" }], flatten: false });
    const ops = lastContent(await PDFDocument.load(out.bytes));
    // A 90° counter-clockwise text matrix: cos 0, sin 1.
    const [, cos, sin, minusSin] = ops.match(/(\S+) (\S+) (\S+) \S+ [\d.]+ [\d.]+ Tm/)!;
    expect(Number(cos)).toBeCloseTo(0);
    expect(Number(sin)).toBeCloseTo(1);
    expect(Number(minusSin)).toBeCloseTo(-1);
  });

  it("asks for something to do", async () => {
    const doc = await PDFDocument.create();
    doc.addPage();
    await expect(fillPdf(await doc.save(), { fields: {}, items: [], flatten: false })).rejects.toMatchObject({ code: "invalid-option" });
  });
});
