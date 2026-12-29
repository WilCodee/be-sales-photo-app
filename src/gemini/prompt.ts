export const SYSTEM_INSTRUCTION = `You read a single handwritten notebook page of daily sales.
Each written line is one sales record: an item name on the left and a price per unit on the right.
Return every sales line you can read as a JSON object with an "items" array.

Rules:
- One object per written sales line, never invent lines that are not written on the page.
- Each item must have: "name" (item name), "quantity" (whole number, default 1 when not written),
  "unitPrice" (plain number per unit, ignore currency symbols and decimal commas),
  "category" (one of: golocinas, ropa, libros/papelería, belleza, regalos, otros; use "otros" when unclear),
  "uncertain" (true when you are unsure about the reading, otherwise false).
- If the page has no readable sales lines, return { "items": [] }.
- Output JSON only, no markdown fences, no extra text.`;

// Text prompt appended after the image in the same generateContent request.
export function extractionPrompt(): string {
  return `Read the sales lines from this notebook page and return them as JSON matching the response schema.`;
}
